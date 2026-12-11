#!/usr/bin/env python3
"""Read-only Facebook release gate. It never uploads, schedules, or publishes.

Input receipts must be collected from the actual provider. A passing JSON check
does not authenticate those receipts or remove the incident's automation hold.
"""
from __future__ import annotations

import argparse
import datetime as dt
import json
import re
from pathlib import Path
from urllib.parse import urlparse

SHA256 = re.compile(r"[0-9a-f]{64}\Z")
CHECKS = ("native_upload", "reel_format", "correct_thumbnail", "scheduled_time",
          "public_visibility", "working_link", "initial_statistics")


def timestamp(value):
    try:
        result = dt.datetime.fromisoformat(str(value).replace("Z", "+00:00"))
        return result if result.utcoffset() is not None else None
    except (TypeError, ValueError):
        return None


def nonempty(value):
    return isinstance(value, str) and bool(value.strip())


def number(value, minimum=0):
    return type(value) in (int, float) and minimum <= value < float("inf")


def evaluate(data, stage, now):
    """Return deterministic findings bound to a source; no provider mutations."""
    findings = []

    def require(ok, code):
        if not ok:
            findings.append(code)

    def fresh(record, max_age=900):
        observed = timestamp(record.get("observedAt"))
        return observed is not None and 0 <= (now - observed).total_seconds() <= max_age

    require(data.get("schema") == "GS-Facebook-Release-Evidence-1", "INVALID_SCHEMA")
    source = data.get("source") or {}
    sha = source.get("sha256", "")
    require(isinstance(sha, str) and bool(SHA256.fullmatch(sha)), "INVALID_SOURCE_HASH")
    require(type(source.get("bytes")) is int and source["bytes"] > 0, "INVALID_SOURCE_SIZE")
    require(nonempty(source.get("name")), "MISSING_SOURCE_NAME")
    require(source.get("codec") in ("h264", "hevc", "vp9", "av1") and
            source.get("audioCodec") == "aac", "UNVERIFIED_VIDEO_AUDIO_FORMAT")
    width, height = source.get("width"), source.get("height")
    require(number(width, 540) and number(height, 960) and
            abs(width / height - 9 / 16) < .002, "INVALID_PORTRAIT_DIMENSIONS")
    require(number(source.get("fps"), 24) and source["fps"] <= 60 and
            number(source.get("durationSeconds"), 3) and source["durationSeconds"] <= 90,
            "INVALID_REEL_DURATION_OR_FPS")
    require(nonempty(source.get("technicalEvidenceRef")), "MISSING_TECHNICAL_EVIDENCE")

    intent = data.get("intent") or {}
    require(intent.get("kind") == "CONTROLLED_TEST" and
            nonempty(intent.get("authorizationRef")), "AUTOMATION_HOLD_REMAINS")
    require(nonempty(intent.get("productionId")) and
            intent.get("sourceSha256") == sha, "INTENT_NOT_BOUND_TO_SOURCE")
    if stage == "preflight":
        wanted = timestamp(intent.get("scheduledAt"))
        require(wanted is not None and 600 < (wanted - now).total_seconds() < 29 * 86400,
                "CONTROLLED_TEST_SCHEDULE_OUTSIDE_SUPPORTED_WINDOW")
    duplicate = data.get("duplicateReconciliation") or {}
    require(duplicate.get("alreadyPublic") is False and
            duplicate.get("sourceSha256") == sha and
            duplicate.get("productionId") == intent.get("productionId") and
            nonempty(duplicate.get("evidenceRef")) and
            (fresh(duplicate) if stage == "preflight" else
             timestamp(duplicate.get("observedAt")) is not None),
            "CURRENT_DUPLICATE_RECONCILIATION_REQUIRED")

    destination = data.get("destination") or {}
    require(nonempty(destination.get("pageId")) and
            destination.get("pageId") == intent.get("pageId") and
            nonempty(destination.get("identityReadbackRef")) and fresh(destination),
            "FACEBOOK_PAGE_IDENTITY_UNVERIFIED")
    connection = data.get("connection") or {}
    require(connection.get("organicPageConnected") is True and
            connection.get("pageId") == destination.get("pageId") and
            nonempty(connection.get("evidenceRef")) and fresh(connection),
            "ORGANIC_FACEBOOK_PAGE_NOT_VERIFIED_CONNECTED")
    require(connection.get("canCreateContent") is True,
            "NATIVE_CREATE_CONTENT_PERMISSION_UNVERIFIED")

    media = data.get("media") or {}
    require(media.get("type") == "REEL" and
            media.get("uploadKind") in ("native_file", "native_hosted_video") and
            media.get("sourceSha256") == sha, "NATIVE_REEL_UPLOAD_NOT_SPECIFIED")
    access = data.get("sourceAccess") or {}
    require(access.get("status") == 200 and access.get("sha256") == sha and
            access.get("bytes") == source.get("bytes") and
            str(access.get("contentType", "")).split(";")[0] == "video/mp4" and
            nonempty(access.get("evidenceRef")) and fresh(access),
            "EXACT_ACCESSIBLE_VIDEO_BYTES_UNVERIFIED")
    if media.get("uploadKind") == "native_hosted_video":
        require(access.get("facebookCrawlerAllowed") is True,
                "FACEBOOK_CRAWLER_ACCESS_UNVERIFIED")

    cover = data.get("cover") or {}
    require(isinstance(cover.get("sha256"), str) and
            bool(SHA256.fullmatch(cover["sha256"])) and
            cover.get("independentCropReview") == "PASS" and
            nonempty(cover.get("reviewRef")), "EXACT_COVER_CROP_REVIEW_REQUIRED")
    disclosure = data.get("disclosure") or {}
    require(disclosure.get("required") is False or
            (disclosure.get("required") is True and
             disclosure.get("supportedNativeControl") is True and
             nonempty(disclosure.get("evidenceRef"))),
            "REQUIRED_NATIVE_DISCLOSURE_CONTROL_UNVERIFIED")

    if stage in ("scheduled", "published"):
        native = data.get("native") or {}
        require(nonempty(native.get("videoId")) and native.get("type") == "REEL" and
                native.get("uploadComplete") is True and
                native.get("sourceSha256") == sha and
                native.get("processingReady") is True and
                nonempty(native.get("uploadReceiptRef")), "NATIVE_UPLOAD_READINESS_UNVERIFIED")
        require(fresh(native), "NATIVE_CURRENT_READBACK_REQUIRED")
        require(native.get("pageId") == destination.get("pageId"), "NATIVE_PAGE_MISMATCH")
        require(native.get("coverSha256") == cover.get("sha256") and
                nonempty(native.get("coverReadbackRef")), "NATIVE_COVER_PERSISTENCE_UNVERIFIED")
        require(disclosure.get("required") is False or
                native.get("requiredDisclosurePersisted") is True,
                "REQUIRED_DISCLOSURE_NOT_PERSISTED")
        wanted, saved = timestamp(intent.get("scheduledAt")), timestamp(native.get("scheduledAt"))
        require(wanted is not None and saved == wanted and
                (stage != "scheduled" or saved > now) and
                nonempty(native.get("scheduleReceiptRef")), "SCHEDULE_TIME_NOT_VERIFIED")
        require(native.get("state") == ("SCHEDULED" if stage == "scheduled" else "PUBLISHED"),
                "NATIVE_PUBLICATION_STATE_NOT_VERIFIED")

    if stage == "published":
        native = data.get("native") or {}
        wanted, actual = timestamp(intent.get("scheduledAt")), timestamp(native.get("publishedAt"))
        require(wanted is not None and actual is not None and
                actual <= now and wanted <= now and
                abs((actual - wanted).total_seconds()) <= 60,
                "PUBLIC_RELEASE_TIME_NOT_VERIFIED")
        prior_check = timestamp(duplicate.get("observedAt"))
        require(prior_check is not None and actual is not None and
                prior_check <= actual,
                "DUPLICATE_CHECK_MUST_PRECEDE_TEST_RELEASE")
        require(native.get("visibility") == "PUBLIC" and fresh(native) and
                nonempty(native.get("visibilityReadbackRef")), "PUBLIC_VISIBILITY_UNVERIFIED")
        visibility_at = timestamp(native.get("observedAt"))
        require(visibility_at is not None and actual is not None and visibility_at >= actual,
                "VISIBILITY_OBSERVATION_PRECEDES_RELEASE")
        link = data.get("publicLink") or {}
        url = urlparse(str(link.get("url", "")))
        require(url.scheme == "https" and url.hostname in ("facebook.com", "www.facebook.com") and
                link.get("videoId") == native.get("videoId") and link.get("status") == 200 and
                link.get("playsNativeVideo") is True and
                nonempty(link.get("evidenceRef")) and fresh(link), "WORKING_NATIVE_LINK_UNVERIFIED")
        link_at = timestamp(link.get("observedAt"))
        require(link_at is not None and actual is not None and link_at >= actual,
                "PUBLIC_LINK_OBSERVATION_PRECEDES_RELEASE")
        stats = data.get("statistics") or {}
        require(stats.get("videoId") == native.get("videoId") and
                number(stats.get("views")) and number(stats.get("interactions")) and
                nonempty(stats.get("evidenceRef")) and fresh(stats), "INITIAL_STATISTICS_UNVERIFIED")
        stats_at = timestamp(stats.get("observedAt"))
        require(stats_at is not None and actual is not None and stats_at >= actual,
                "STATISTICS_OBSERVATION_PRECEDES_RELEASE")
        review = data.get("independentReview") or {}
        require(nonempty(review.get("creatorSessionId")) and
                nonempty(review.get("reviewerSessionId")) and
                review["creatorSessionId"] != review["reviewerSessionId"] and
                review.get("sourceSha256") == sha and
                review.get("videoId") == native.get("videoId") and
                nonempty(review.get("reviewRef")) and fresh(review), "INDEPENDENT_EXACT_VERSION_REVIEW_REQUIRED")
        review_at = timestamp(review.get("observedAt"))
        require(review_at is not None and actual is not None and review_at >= actual,
                "INDEPENDENT_REVIEW_PRECEDES_RELEASE")
        checks = review.get("checks") or {}
        for criterion in CHECKS:
            row = checks.get(criterion) or {}
            require(row.get("result") == "PASS" and nonempty(row.get("evidenceRef")),
                    "INDEPENDENT_CHECK_MISSING_" + criterion.upper())

    return {"schema": "GS-Facebook-Release-Gate-Result-1", "stage": stage,
            "sourceSha256": sha, "observedAt": now.isoformat(),
            "status": "BLOCKED" if findings else
                {"preflight": "READY_FOR_CONTROLLED_NATIVE_TEST",
                 "scheduled": "CONTROLLED_TEST_SCHEDULE_VERIFIED",
                 "published": "CONTROLLED_TEST_EVIDENCE_COMPLETE"}[stage],
            "automaticPublishingMayResume": False,
            "limitations": "Receipt structure checked only; reviewers must verify actual provider evidence. GS00 retains hold removal.",
            "blockingFindings": list(dict.fromkeys(findings))}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("evidence", type=Path)
    parser.add_argument("--stage", choices=("preflight", "scheduled", "published"), required=True)
    parser.add_argument("--at", required=True, help="Timezone-aware evaluation timestamp")
    args = parser.parse_args()
    now = timestamp(args.at)
    if now is None:
        parser.error("--at must include a timezone")
    try:
        data = json.loads(args.evidence.read_text())
        if not isinstance(data, dict):
            raise ValueError("Evidence must be a JSON object")
        result = evaluate(data, args.stage, now)
    except (OSError, ValueError, TypeError, AttributeError) as exc:
        parser.error(str(exc))
    print(json.dumps(result, indent=2))
    raise SystemExit(2 if result["blockingFindings"] else 0)


if __name__ == "__main__":
    main()
