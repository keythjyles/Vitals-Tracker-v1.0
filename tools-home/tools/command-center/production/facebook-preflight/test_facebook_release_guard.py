"""Regression checks; synthetic success fixtures are never provider proof."""
import copy
import datetime as dt
import json
import pathlib
import unittest
from facebook_release_guard import CHECKS, evaluate

NOW = dt.datetime.fromisoformat("2026-12-11T16:40:00+00:00")
STAMP = NOW.isoformat()
SHA = "a7b8bee74737918d66222d9e1c721fc05061c5edaefa951796d472c22a09651f"


def fixture(stage="published"):
    # All references below are intentionally synthetic fixture names.
    return {
        "schema": "GS-Facebook-Release-Evidence-1",
        "source": {"sha256": SHA, "bytes": 192186987, "name": "C-test-only.mp4",
                   "width": 1080, "height": 1920, "codec": "h264", "audioCodec": "aac",
                   "fps": 25, "durationSeconds": 63.04, "technicalEvidenceRef": "fixture:probe"},
        "intent": {"kind": "CONTROLLED_TEST", "authorizationRef": "fixture:authorization",
                   "productionId": "fixture:unit", "sourceSha256": SHA, "pageId": "123",
                   "scheduledAt": "2026-12-11T17:00:00+00:00" if stage != "published" else "2026-12-11T16:35:00+00:00"},
        "duplicateReconciliation": {"alreadyPublic": False, "sourceSha256": SHA, "productionId": "fixture:unit",
                                    "evidenceRef": "fixture:duplicate-read", "observedAt": STAMP if stage != "published" else "2026-12-11T16:30:00+00:00"},
        "destination": {"pageId": "123", "identityReadbackRef": "fixture:identity", "observedAt": STAMP},
        "connection": {"organicPageConnected": True, "canCreateContent": True,
                       "pageId": "123", "evidenceRef": "fixture:connection", "observedAt": STAMP},
        "media": {"type": "REEL", "uploadKind": "native_hosted_video", "sourceSha256": SHA},
        "sourceAccess": {"status": 200, "sha256": SHA, "bytes": 192186987,
                         "contentType": "video/mp4", "facebookCrawlerAllowed": True,
                         "evidenceRef": "fixture:get", "observedAt": STAMP},
        "cover": {"sha256": "e" * 64, "independentCropReview": "PASS", "reviewRef": "fixture:crop"},
        "disclosure": {"required": True, "supportedNativeControl": True, "evidenceRef": "fixture:control"},
        "native": {"videoId": "456", "pageId": "123", "type": "REEL", "uploadComplete": True,
                   "processingReady": True, "sourceSha256": SHA, "uploadReceiptRef": "fixture:upload",
                   "coverSha256": "e" * 64, "coverReadbackRef": "fixture:cover", "requiredDisclosurePersisted": True,
                   "scheduledAt": "2026-12-11T17:00:00+00:00" if stage != "published" else "2026-12-11T16:35:00+00:00", "scheduleReceiptRef": "fixture:schedule",
                   "publishedAt": "2026-12-11T16:35:03+00:00", "state": "PUBLISHED", "visibility": "PUBLIC",
                   "visibilityReadbackRef": "fixture:visibility", "observedAt": STAMP},
        "publicLink": {"url": "https://www.facebook.com/reel/456", "videoId": "456", "status": 200,
                       "playsNativeVideo": True, "evidenceRef": "fixture:playback", "observedAt": STAMP},
        "statistics": {"videoId": "456", "views": 0, "interactions": 0, "evidenceRef": "fixture:stats", "observedAt": STAMP},
        "independentReview": {"creatorSessionId": "fixture:creator", "reviewerSessionId": "fixture:reviewer",
                              "sourceSha256": SHA, "videoId": "456", "reviewRef": "fixture:review", "observedAt": STAMP,
                              "checks": {k: {"result": "PASS", "evidenceRef": "fixture:" + k} for k in CHECKS}},
    }


class GateRegression(unittest.TestCase):
    def failures(self, data, stage="published"):
        return evaluate(data, stage, NOW)["blockingFindings"]

    def test_all_historical_metricool_failures_fail_connection_gate(self):
        snapshot = json.loads((pathlib.Path(__file__).parent / "testdata/facebook_historical_failures_20261211.json").read_text())
        rows = [p for p in snapshot["data"] if any(x["network"] == "facebook" and x["status"] == "ERROR" for x in p["providers"])]
        self.assertEqual(8, len(rows))
        for row in rows:
            with self.subTest(post=row["id"]):
                data = fixture("preflight")
                data["connection"]["organicPageConnected"] = False
                data["media"]["type"] = row["facebookData"]["type"]
                self.assertIn("ORGANIC_FACEBOOK_PAGE_NOT_VERIFIED_CONNECTED", self.failures(data, "preflight"))

    def test_supported_cdn_native_upload_not_confused_with_link_post(self):
        self.assertEqual([], self.failures(fixture("preflight"), "preflight"))

    def test_private_draft_cannot_establish_scheduled_or_published(self):
        data = fixture(); data["native"]["state"] = "DRAFT"; data["native"]["visibility"] = "ONLY_ME"
        self.assertIn("NATIVE_PUBLICATION_STATE_NOT_VERIFIED", self.failures(data, "scheduled"))
        self.assertIn("PUBLIC_VISIBILITY_UNVERIFIED", self.failures(data))

    def test_synthetic_complete_evidence_still_does_not_resume_automation(self):
        result = evaluate(fixture(), "published", NOW)
        self.assertEqual([], result["blockingFindings"])
        self.assertFalse(result["automaticPublishingMayResume"])

    def test_scheduled_evidence_has_a_future_native_time(self):
        data = fixture("scheduled"); data["native"]["state"] = "SCHEDULED"
        self.assertEqual([], self.failures(data, "scheduled"))

    def test_actual_failed_native_label_readback_is_blocking(self):
        data = fixture(); data["native"]["requiredDisclosurePersisted"] = False
        self.assertIn("REQUIRED_DISCLOSURE_NOT_PERSISTED", self.failures(data))

    def test_missing_custom_cover_or_changed_native_cover_is_blocking(self):
        data = fixture(); data["cover"] = {}
        self.assertIn("EXACT_COVER_CROP_REVIEW_REQUIRED", self.failures(data))
        data = fixture(); data["native"]["coverSha256"] = "f" * 64
        self.assertIn("NATIVE_COVER_PERSISTENCE_UNVERIFIED", self.failures(data))

    def test_unreconciled_public_result_blocks_retry(self):
        data = fixture(); data["duplicateReconciliation"]["alreadyPublic"] = None
        self.assertIn("CURRENT_DUPLICATE_RECONCILIATION_REQUIRED", self.failures(data))

    def test_duplicate_check_bound_to_source_and_before_release(self):
        data = fixture(); data["duplicateReconciliation"]["sourceSha256"] = "f" * 64
        self.assertIn("CURRENT_DUPLICATE_RECONCILIATION_REQUIRED", self.failures(data))
        data = fixture(); data["duplicateReconciliation"]["observedAt"] = STAMP
        self.assertIn("DUPLICATE_CHECK_MUST_PRECEDE_TEST_RELEASE", self.failures(data))

    def test_wrong_page_and_old_reads_are_not_accepted(self):
        data = fixture(); data["native"]["pageId"] = "999"
        self.assertIn("NATIVE_PAGE_MISMATCH", self.failures(data))
        data = fixture(); data["native"]["observedAt"] = "2026-12-10T16:40:00+00:00"
        self.assertIn("NATIVE_CURRENT_READBACK_REQUIRED", self.failures(data, "scheduled"))

    def test_published_word_alone_is_insufficient(self):
        data = {"schema": "GS-Facebook-Release-Evidence-1", "native": {"state": "PUBLISHED"}}
        self.assertGreater(len(self.failures(data)), 15)

    def test_same_creator_and_reviewer_cannot_pass(self):
        data = fixture(); data["independentReview"]["reviewerSessionId"] = "fixture:creator"
        self.assertIn("INDEPENDENT_EXACT_VERSION_REVIEW_REQUIRED", self.failures(data))

    def test_every_owner_acceptance_criterion_required(self):
        for criterion in CHECKS:
            data = fixture(); del data["independentReview"]["checks"][criterion]
            self.assertIn("INDEPENDENT_CHECK_MISSING_" + criterion.upper(), self.failures(data))

    def test_wrong_time_and_out_of_window_schedule_rejected(self):
        data = fixture(); data["native"]["publishedAt"] = "2026-12-11T20:00:00+00:00"
        self.assertIn("PUBLIC_RELEASE_TIME_NOT_VERIFIED", self.failures(data))
        data = fixture(); data["intent"]["scheduledAt"] = "2026-12-11T16:41:00+00:00"
        self.assertIn("CONTROLLED_TEST_SCHEDULE_OUTSIDE_SUPPORTED_WINDOW", self.failures(data, "preflight"))

    def test_future_publication_cannot_be_counted_as_observed(self):
        data = fixture("preflight"); data["native"]["publishedAt"] = "2026-12-11T17:00:03+00:00"
        self.assertIn("PUBLIC_RELEASE_TIME_NOT_VERIFIED", self.failures(data))

    def test_every_public_observation_must_follow_actual_release(self):
        cases = {"native": "VISIBILITY_OBSERVATION_PRECEDES_RELEASE",
                 "publicLink": "PUBLIC_LINK_OBSERVATION_PRECEDES_RELEASE",
                 "statistics": "STATISTICS_OBSERVATION_PRECEDES_RELEASE",
                 "independentReview": "INDEPENDENT_REVIEW_PRECEDES_RELEASE"}
        for section, expected in cases.items():
            with self.subTest(section=section):
                data = fixture(); data[section]["observedAt"] = "2026-12-11T16:34:00+00:00"
                self.assertIn(expected, self.failures(data))


if __name__ == "__main__":
    unittest.main()
