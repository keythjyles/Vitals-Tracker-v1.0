"""Focused transaction safety checks. Fixtures never count as production savings."""
from __future__ import annotations
import copy
import datetime as dt
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import tempfile
import unittest
from unittest import mock

spec = importlib.util.spec_from_file_location('local_quarantine', Path(__file__).with_name('local_quarantine.py'))
quarantine = importlib.util.module_from_spec(spec)
spec.loader.exec_module(quarantine)


class LocalQuarantineTests(unittest.TestCase):
    def setUp(self):
        self.temporary = tempfile.TemporaryDirectory()
        self.root = Path(self.temporary.name)
        self.root_patch = mock.patch.object(quarantine, 'ALLOWED_ROOT', self.root)
        self.root_patch.start()
        self.now = dt.datetime.now(dt.timezone.utc)
        self.original = self.root / 'GS_QA_obsolete_mix.wav'
        self.data = b'RIFF' + bytes(600_000) + b'preserved exact old QA content'
        self.original.write_bytes(self.data)
        stamp = (self.now - dt.timedelta(days=20)).timestamp()
        os.utime(self.original, (stamp, stamp))
        self.recipe = self.root / 'GS_QA_recipe.json'
        self.recipe.write_text('{"purpose":"temporary QA mixed render","source":"retained source"}')
        self.plan_path = self.root / 'plan.json'
        self.plan = {
            'schema': quarantine.PLAN_SCHEMA, 'transactionId': 'gs-local-qa-fixture-0001',
            'authorizationRef': 'Owner authorized routine reversible cleanup within exact scope',
            'asset': {'assetId': 'scratch:qa-fixture', 'path': str(self.original), 'scope': 'GS',
                'gsScopeVerified': True, 'scopeEvidence': 'GS tool QA recipe', 'category': 'D',
                'protected': False, 'classificationVerified': True,
                'classificationEvidence': 'Actual recipe marks this derived output temporary',
                'temporaryKind': 'test-mix', 'classifiedAt': self.iso(-18),
                'dependencies': [], 'dependenciesVerified': True,
                'dependencyVerifiedAt': self.iso(), 'expected': self.identity(self.original)},
            'project': {'id': 'GS-COMPLETED-TOOL-QA', 'scope': 'GS', 'status': 'COMPLETE',
                'completionVerified': True, 'completedAt': self.iso(-15),
                'completionReceiptRef': 'Exact deployed release receipt', 'publicationRequired': False,
                'finalPreservationVerified': True, 'finalPreservationReceipt': 'Verified release source and archive',
                'sourcePreservationVerified': True, 'sourcePreservationReceipt': 'Verified original source receipt'},
            'recipe': {'path': str(self.recipe), **self.identity(self.recipe)},
            'retention': {'intermediateDays': 7, 'failedHours': 48, 'quarantineDays': 30}}
        self.save_plan()

    def tearDown(self):
        self.root_patch.stop()
        self.temporary.cleanup()

    def iso(self, days=0):
        return (self.now + dt.timedelta(days=days)).isoformat()

    def identity(self, path):
        data = path.read_bytes()
        return {'sha256': hashlib.sha256(data).hexdigest(), 'sizeBytes': len(data)}

    def save_plan(self):
        self.plan_path.write_text(json.dumps(self.plan))

    def prepare(self):
        self.save_plan()
        result = quarantine.prepare(self.plan_path, self.root / 'quarantine')
        self.stage_path = Path(result['stagePath'])
        self.stage = json.loads(self.stage_path.read_text())
        return result

    def durable(self):
        self.durable_path = self.root / 'actual-durable-save-receipt.json'
        receipt = {'schema': quarantine.DURABLE_SCHEMA, 'transactionId': self.stage['transactionId'],
            'saved': True, 'verified': True, 'verifiedAt': self.iso(),
            'archiveSha256': self.stage['archive']['sha256'],
            'archiveSizeBytes': self.stage['archive']['sizeBytes'], 'libraryFileId': 'libfile_fixture_verified',
            'providerReceipt': {'library_file_id': 'libfile_fixture_verified',
                                'size_bytes': self.stage['archive']['sizeBytes']}}
        self.durable_path.write_text(json.dumps(receipt))
        return self.durable_path

    def test_two_phase_commit_restore_exact_round_trip_and_no_overwrite(self):
        prepared = self.prepare()
        self.assertTrue(self.original.exists())
        self.assertFalse(prepared['originalRemoved'])
        result = quarantine.commit(self.stage_path, self.durable())
        self.assertFalse(self.original.exists())
        self.assertTrue(self.recipe.exists())
        self.assertEqual(result['state'], 'COMMITTED')
        self.assertGreater(result['storageReclaimedBytes'], 0)
        folder = self.stage_path.parent
        allocated = folder.stat().st_blocks * 512 + sum(x.stat().st_blocks * 512 for x in folder.iterdir() if x.is_file())
        self.assertEqual(result['transactionAllocatedBytes'], allocated)
        again = quarantine.commit(self.stage_path, self.durable_path)
        self.assertTrue(again['idempotent'])
        restored = quarantine.restore(self.stage_path)
        self.assertEqual(restored['state'], 'RESTORED')
        self.assertEqual(self.original.read_bytes(), self.data)
        self.assertTrue(Path(prepared['archivePath']).exists())
        with self.assertRaisesRegex(quarantine.SafetyError, 'already exists'):
            quarantine.restore(self.stage_path)
        self.assertEqual(self.original.read_bytes(), self.data)
        with self.assertRaisesRegex(quarantine.SafetyError, 'restored transaction'):
            quarantine.commit(self.stage_path, self.durable_path)

    def test_missing_durable_receipt_never_removes_original(self):
        self.prepare()
        with self.assertRaises(quarantine.SafetyError):
            quarantine.commit(self.stage_path, self.root / 'missing-receipt.json')
        self.assertEqual(self.original.read_bytes(), self.data)

    def test_wrong_archive_identity_in_receipt_refuses_commit(self):
        self.prepare()
        path = self.durable()
        receipt = json.loads(path.read_text())
        receipt['archiveSha256'] = 'a' * 64
        path.write_text(json.dumps(receipt))
        with self.assertRaisesRegex(quarantine.SafetyError, 'durable archive receipt'):
            quarantine.commit(self.stage_path, path)
        self.assertTrue(self.original.exists())

    def test_original_content_changed_before_commit_is_held(self):
        self.prepare()
        self.durable()
        self.original.write_bytes(b'X' * len(self.data))
        with self.assertRaisesRegex(quarantine.SafetyError, 'identity changed'):
            quarantine.commit(self.stage_path, self.durable_path)
        self.assertEqual(self.original.read_bytes(), b'X' * len(self.data))

    def test_original_replaced_with_identical_bytes_new_inode_is_held(self):
        self.prepare()
        self.durable()
        replacement = self.root / 'replacement.wav'
        replacement.write_bytes(self.data)
        os.replace(replacement, self.original)
        with self.assertRaisesRegex(quarantine.SafetyError, 'identity changed'):
            quarantine.commit(self.stage_path, self.durable_path)
        self.assertTrue(self.original.exists())

    def test_retained_source_recipe_changed_before_commit_is_held(self):
        self.prepare()
        self.durable()
        self.recipe.write_text('{"purpose":"new active project"}')
        with self.assertRaisesRegex(quarantine.SafetyError, 'identity changed'):
            quarantine.commit(self.stage_path, self.durable_path)
        self.assertTrue(self.original.exists())

    def test_protected_unknown_scope_and_active_assets_are_refused(self):
        for field, value in [('protected', True), ('protected', None), ('active', True),
                             ('backupRequired', True), ('scope', 'PERSONAL'), ('gsScopeVerified', False),
                             ('category', 'E')]:
            with self.subTest(field=field, value=value):
                plan = copy.deepcopy(self.plan)
                plan['asset'][field] = value
                self.plan_path.write_text(json.dumps(plan))
                with self.assertRaises(quarantine.SafetyError):
                    quarantine.prepare(self.plan_path, self.root / 'quarantine')
                self.assertTrue(self.original.exists())

    def test_protected_native_reports_sites_and_records_cannot_be_labeled_disposable(self):
        cases = [{'recordType': 'medical-record'}, {'protectedType': 'family-photo'},
                 {'libraryArtifactType': 'deep_research_report'}, {'library_artifact_type': 'site'},
                 {'artifactType': 'deep_research_report'}, {'siteMetadata': {'projectId': 'site1'}},
                 {'site_metadata': {'project_id': 'site1'}},
                 {'siteMetadata': ['unknown projection']},
                 {'backing_conversation_id': 'chat1', 'widget_session_id': 'widget1', 'widget_state': {'kind': 'report'}},
                 {'backingConversationId': 'chat1', 'widgetSessionId': 'widget1', 'widgetState': {'kind': 'report'}},
                 {'assetRole': 'source-code'}]
        for update in cases:
            with self.subTest(update=update):
                plan = copy.deepcopy(self.plan)
                plan['asset'].update(update)
                self.plan_path.write_text(json.dumps(plan))
                with self.assertRaises(quarantine.SafetyError):
                    quarantine.prepare(self.plan_path, self.root / 'quarantine')
                self.assertTrue(self.original.exists())

    def test_scheduled_or_missing_publication_status_is_not_a_published_receipt(self):
        for status in ('SCHEDULED', 'PENDING', None):
            with self.subTest(status=status):
                plan = copy.deepcopy(self.plan)
                plan['project']['publicationRequired'] = True
                plan['project']['publicationReceipts'] = [{'verified': True, 'receiptRef': 'Provider schedule receipt', 'status': status}]
                self.plan_path.write_text(json.dumps(plan))
                with self.assertRaisesRegex(quarantine.SafetyError, 'Publication receipts are unverified'):
                    quarantine.prepare(self.plan_path, self.root / 'quarantine')
                self.assertTrue(self.original.exists())

    def test_initial_disposable_check_must_follow_completion_and_not_exceed_latest_check(self):
        for first in (self.iso(-20), self.iso(1)):
            with self.subTest(first=first):
                plan = copy.deepcopy(self.plan)
                plan['asset']['temporaryKind'] = 'disposable-test'
                plan['asset']['dependencyFirstVerifiedAt'] = first
                self.plan_path.write_text(json.dumps(plan))
                with self.assertRaisesRegex(quarantine.SafetyError, 'Initial dependency verification'):
                    quarantine.prepare(self.plan_path, self.root / 'quarantine')
                self.assertTrue(self.original.exists())

    def test_current_dependency_check_must_follow_completion(self):
        self.plan['project']['completedAt'] = (self.now - dt.timedelta(hours=1)).isoformat()
        self.plan['asset']['dependencyVerifiedAt'] = (self.now - dt.timedelta(hours=2)).isoformat()
        self.save_plan()
        with self.assertRaisesRegex(quarantine.SafetyError, 'predates project completion'):
            quarantine.prepare(self.plan_path, self.root / 'quarantine')
        self.assertTrue(self.original.exists())

    def test_retention_and_stale_dependencies_are_not_bypassed(self):
        for update in [('completedAt', self.iso(-2)), ('dependencyVerifiedAt', self.iso(-2))]:
            plan = copy.deepcopy(self.plan)
            plan['project' if update[0] == 'completedAt' else 'asset'][update[0]] = update[1]
            self.plan_path.write_text(json.dumps(plan))
            with self.assertRaises(quarantine.SafetyError):
                quarantine.prepare(self.plan_path, self.root / 'quarantine')
        self.assertTrue(self.original.exists())

    def test_symlink_and_multiple_hard_links_are_refused(self):
        linked = self.root / 'linked.wav'
        linked.symlink_to(self.original)
        self.plan['asset']['path'] = str(linked)
        self.save_plan()
        with self.assertRaisesRegex(quarantine.SafetyError, 'Symlink'):
            quarantine.prepare(self.plan_path, self.root / 'quarantine')
        linked.unlink()
        os.link(self.original, linked)
        self.plan['asset']['path'] = str(self.original)
        self.save_plan()
        with self.assertRaisesRegex(quarantine.SafetyError, 'one hard link'):
            quarantine.prepare(self.plan_path, self.root / 'quarantine')

    def test_archive_corruption_prevents_original_removal(self):
        self.prepare()
        self.durable()
        archive = Path(self.stage['archive']['path'])
        archive.write_bytes(archive.read_bytes()[:-10])
        with self.assertRaises(quarantine.SafetyError):
            quarantine.commit(self.stage_path, self.durable_path)
        self.assertTrue(self.original.exists())

    def test_recovery_expiry_shorter_than_30_days_is_refused(self):
        self.prepare()
        self.durable()
        stage = json.loads(self.stage_path.read_text())
        stage['recoveryUntil'] = self.iso(29)
        self.stage_path.write_text(json.dumps(stage))
        with self.assertRaisesRegex(quarantine.SafetyError, 'manifest metadata changed|less than 30 days'):
            quarantine.commit(self.stage_path, self.durable_path)
        self.assertTrue(self.original.exists())

    def test_modified_allocation_or_original_identity_in_stage_is_refused(self):
        self.prepare()
        self.durable()
        stage = json.loads(self.stage_path.read_text())
        stage['original']['stat']['allocatedBytes'] = 10**12
        self.stage_path.write_text(json.dumps(stage))
        with self.assertRaisesRegex(quarantine.SafetyError, 'manifest metadata changed'):
            quarantine.commit(self.stage_path, self.durable_path)
        self.assertTrue(self.original.exists())

    def test_lost_removal_response_reconciles_without_repeating_unlink(self):
        self.prepare()
        self.durable()
        real_unlink = os.unlink
        holding = self.stage['holdingPath']
        calls = []
        def lost_response(path, *args, **kwargs):
            if str(path) == holding:
                calls.append(str(path))
                real_unlink(path, *args, **kwargs)
                raise OSError('Synthetic lost response after actual removal')
            return real_unlink(path, *args, **kwargs)
        with mock.patch.object(quarantine.os, 'unlink', side_effect=lost_response):
            with self.assertRaisesRegex(quarantine.SafetyError, 'uncertain'):
                quarantine.commit(self.stage_path, self.durable_path)
            self.assertFalse(self.original.exists())
            result = quarantine.reconcile(self.stage_path)
            self.assertEqual(result['state'], 'COMMITTED')
            self.assertTrue(result['reconciled'])
        self.assertEqual(calls, [holding])
        self.assertEqual(quarantine.restore(self.stage_path)['state'], 'RESTORED')
        self.assertEqual(self.original.read_bytes(), self.data)

    def test_failure_between_committed_marker_and_first_receipt_recovers_without_unlink(self):
        self.prepare()
        self.durable()
        real_write = quarantine._write_json
        writes = []
        def fail_first_receipt(path, value):
            if str(path) == self.stage['receiptPath'] and not writes:
                writes.append(str(path))
                raise OSError('Synthetic crash before first receipt write')
            return real_write(path, value)
        with mock.patch.object(quarantine, '_write_json', side_effect=fail_first_receipt):
            with self.assertRaisesRegex(OSError, 'before first receipt'):
                quarantine.commit(self.stage_path, self.durable_path)
        self.assertFalse(self.original.exists())
        self.assertFalse(Path(self.stage['receiptPath']).exists())
        self.assertEqual(json.loads(self.stage_path.read_text())['state'], 'COMMITTED')
        with mock.patch.object(quarantine.os, 'unlink', side_effect=AssertionError('A removal must never be repeated')):
            result = quarantine.reconcile(self.stage_path)
        self.assertEqual(result['state'], 'COMMITTED')
        self.assertTrue(result['reconciled'])
        self.assertTrue(Path(self.stage['receiptPath']).exists())
        quarantine.restore(self.stage_path)
        self.assertEqual(self.original.read_bytes(), self.data)


if __name__ == '__main__':
    unittest.main()
