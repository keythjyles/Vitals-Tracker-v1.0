#!/usr/bin/env python3
"""GS local compressed quarantine. Prepare, persist durably, then commit.

The caller supplies reviewed GS classification/dependency/preservation evidence.
This module independently checks bytes and filesystem identity. It never purges
archives, overwrites a restore destination, or treats a synthetic test as savings.
"""
from __future__ import annotations

import argparse
import contextlib
import ctypes
import datetime as dt
import fcntl
import hashlib
import json
import os
from pathlib import Path
import re
import secrets
import stat
import zipfile

ALLOWED_ROOT = Path('/workspace/scratch')
PLAN_SCHEMA = 'GS-Local-Quarantine-Plan-1'
STAGE_SCHEMA = 'GS-Local-Quarantine-Stage-1'
DURABLE_SCHEMA = 'GS-Quarantine-Durable-Receipt-1'
DAY = 86400
TEMP_KINDS = {'intermediate-render', 'test-mix', 'temporary-composite',
              'inspection-image', 'contact-sheet', 'superseded-preview',
              'failed-export', 'disposable-test'}
PROTECTED_FLAGS = ('protected', 'active', 'activeProduction', 'isSource',
                   'isFinal', 'isReusable', 'backupRequired', 'intentionalBackup',
                   'platformVariant', 'legal', 'medical', 'personal', 'family',
                   'financial', 'unrelated', 'household', 'isConversation',
                   'original', 'final', 'published', 'reusable')
PROTECTED_RECORD_TYPES = {'medical', 'medical-record', 'legal', 'legal-record',
                          'personal', 'personal-document', 'family', 'family-photo',
                          'financial', 'financial-record', 'household',
                          'conversation', 'conversation-history'}
RETAINED_ROLES = {'original-footage', 'avatar', 'voice-asset', 'original-music',
                  'reusable-graphic', 'production-tool', 'source-code', 'book',
                  'script', 'intellectual-property', 'published-video',
                  'final-thumbnail', 'final-narration', 'production-specification',
                  'distribution-metadata', 'publication-receipt', 'clean-broll',
                  'clean-aroll', 'cinematic-sequence', 'animation-layer',
                  'sound-effect', 'reusable-source'}
PROTECTED_NAME = re.compile(r'(?:pca\w*|ssn|tax[_ -]?return|medical[_ -]?record|'
                            r'legal[_ -]?record|family[_ -]?photo|GS_Canonical_Mail_Private_(?:Review_Index|Generation)_|GS Canonical Mail Private Review Generations|mail-audit(?:-browser-r3(?:-packet-[A-Za-z0-9_-]+)?)?\.json)', re.I)
HASH = re.compile(r'^[a-f0-9]{64}$')
TRANSACTION = re.compile(r'^[A-Za-z0-9_-]{16,100}$')


class SafetyError(RuntimeError):
    """A missing guard or uncertain outcome. Never an instruction to retry blindly."""


def _now():
    return dt.datetime.now(dt.timezone.utc)


def _iso(value):
    return value.astimezone(dt.timezone.utc).isoformat()


def _time(value, label):
    try:
        parsed = dt.datetime.fromisoformat(str(value).replace('Z', '+00:00'))
        if parsed.tzinfo is None:
            raise ValueError()
        return parsed.astimezone(dt.timezone.utc)
    except (ValueError, TypeError):
        raise SafetyError('Missing or invalid ' + label) from None


def _evidence(value):
    return ((isinstance(value, str) and bool(value.strip())) or
            (isinstance(value, dict) and any(_evidence(value.get(k))
             for k in ('ref', 'receiptRef', 'source', 'location'))))


def _protected_metadata(asset):
    camel_site = asset.get('siteMetadata') or {}
    snake_site = asset.get('site_metadata') or {}
    if not isinstance(camel_site, dict) or not isinstance(snake_site, dict):
        return 'Unknown native Site metadata must be retained'
    artifact = str(asset.get('libraryArtifactType') or asset.get('library_artifact_type') or
                   asset.get('artifactType') or '').lower()
    if (artifact in {'deep_research_report', 'site'} or
            camel_site.get('projectId') or snake_site.get('project_id') or
            all(asset.get(k) for k in ('backing_conversation_id', 'widget_session_id', 'widget_state')) or
            all(asset.get(k) for k in ('backingConversationId', 'widgetSessionId', 'widgetState'))):
        return 'Protected native report, Site or backed projection'
    if str(asset.get('recordType') or asset.get('protectedType') or '').lower() in PROTECTED_RECORD_TYPES:
        return 'Protected medical, legal, personal, family, financial or conversation record'
    if 'conversation' in str(asset.get('mimeType') or '').lower():
        return 'Protected conversation artifact'
    if asset.get('assetRole') in RETAINED_ROLES:
        return 'Permanent, final or reusable asset role'
    value = str(asset.get('path') or '')
    if re.search(r'(?:^|[\\/])(?:VA Claims|Medical Records|Legal Records|Financial Records|Family Photos|Personal Documents)(?:[\\/]|$)', value, re.I) or re.search(
            r'(?:^|[\\/])(?:Mom_and_James|Family_Portrait|KeythChat_Family_Contacts)(?:[_.\\/]|$)', value, re.I):
        return 'Protected record location'
    return None


def _canonical(value):
    return json.dumps(value, ensure_ascii=False, sort_keys=True,
                      separators=(',', ':')).encode('utf-8')


def _path(value, must_exist=True):
    if not isinstance(value, str) or not value or not os.path.isabs(value):
        raise SafetyError('An absolute path is required')
    path = Path(value)
    if str(path) != value or '..' in path.parts:
        raise SafetyError('Path must be canonical')
    root = ALLOWED_ROOT.resolve(strict=True)
    try:
        path.relative_to(root)
    except ValueError:
        raise SafetyError('Path is outside the allowed GS scratch root') from None
    # Do not permit symlinks in any existing component, including parent folders.
    current = Path(path.anchor)
    for part in path.parts[1:]:
        current /= part
        if current.is_symlink():
            raise SafetyError('Symlink paths are not eligible')
    if must_exist and not path.exists():
        raise SafetyError('Required file is absent: ' + str(path))
    return path


def _file_stat(path):
    value = path.lstat()
    if not stat.S_ISREG(value.st_mode) or value.st_nlink != 1:
        raise SafetyError('Only a regular file with one hard link is eligible')
    return {'device': value.st_dev, 'inode': value.st_ino,
            'sizeBytes': value.st_size, 'mtimeNs': value.st_mtime_ns,
            'allocatedBytes': value.st_blocks * 512,
            'mode': stat.S_IMODE(value.st_mode), 'nlink': value.st_nlink}


def _identity(value):
    return tuple(value[k] for k in ('device', 'inode', 'sizeBytes', 'mtimeNs', 'nlink'))


def _digest(path, expected_stat=None):
    path = _path(str(path))
    before = _file_stat(path)
    if expected_stat is not None and _identity(before) != _identity(expected_stat):
        raise SafetyError('File identity changed before verification')
    flags = os.O_RDONLY | getattr(os, 'O_NOFOLLOW', 0)
    descriptor = os.open(path, flags)
    value = hashlib.sha256()
    with os.fdopen(descriptor, 'rb') as stream:
        opened = os.fstat(stream.fileno())
        if (opened.st_dev, opened.st_ino) != (before['device'], before['inode']):
            raise SafetyError('File changed while opening')
        for chunk in iter(lambda: stream.read(1024 * 1024), b''):
            value.update(chunk)
        after_open = os.fstat(stream.fileno())
        if (opened.st_size, opened.st_mtime_ns, opened.st_ino, opened.st_nlink) != (
                after_open.st_size, after_open.st_mtime_ns, after_open.st_ino, after_open.st_nlink):
            raise SafetyError('File changed during verification')
    after = _file_stat(path)
    if _identity(before) != _identity(after):
        raise SafetyError('File changed during verification')
    return {'path': str(path), 'sha256': value.hexdigest(),
            'sizeBytes': before['sizeBytes'], 'stat': before}


def _read_json(path):
    path = _path(str(path))
    _file_stat(path)
    try:
        return json.loads(path.read_text(encoding='utf-8'))
    except (ValueError, UnicodeError):
        raise SafetyError('Invalid JSON evidence') from None


def _fsync_dir(path):
    fd = os.open(path, os.O_RDONLY | getattr(os, 'O_DIRECTORY', 0))
    try:
        os.fsync(fd)
    finally:
        os.close(fd)


def _write_json(path, value):
    path = _path(str(path), must_exist=False)
    temporary = path.with_name(path.name + '.tmp-' + secrets.token_hex(6))
    descriptor = os.open(temporary, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    try:
        with os.fdopen(descriptor, 'wb') as stream:
            stream.write(_canonical(value) + b'\n')
            stream.flush()
            os.fsync(stream.fileno())
        os.replace(temporary, path)
        _fsync_dir(path.parent)
    finally:
        if temporary.exists():
            temporary.unlink()


def _journal(stage, action, **data):
    path = _path(stage['journalPath'], must_exist=False)
    descriptor = os.open(path, os.O_WRONLY | os.O_APPEND | os.O_CREAT |
                         getattr(os, 'O_NOFOLLOW', 0), 0o600)
    with os.fdopen(descriptor, 'ab') as stream:
        stream.write(_canonical({'at': _iso(_now()), 'transactionId': stage['transactionId'],
                                 'action': action, **data}) + b'\n')
        stream.flush()
        os.fsync(stream.fileno())
    _fsync_dir(path.parent)


@contextlib.contextmanager
def _lock(stage_path):
    path = Path(str(stage_path) + '.lock')
    fd = os.open(path, os.O_RDWR | os.O_CREAT | getattr(os, 'O_NOFOLLOW', 0), 0o600)
    try:
        try:
            fcntl.flock(fd, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            raise SafetyError('Transaction is currently locked; reconcile after that operation ends') from None
        os.ftruncate(fd, 0)
        os.write(fd, str(os.getpid()).encode('ascii'))
        os.fsync(fd)
        yield
    finally:
        fcntl.flock(fd, fcntl.LOCK_UN)
        os.close(fd)
    # Retain the lock inode. Unlinking it could let another process lock a new
    # inode while an existing waiter still holds the old one. flock is released
    # automatically on a process crash, so reconciliation is never stale-locked.


def _validate_plan(plan, now=None):
    now = now or _now()
    if plan.get('schema') != PLAN_SCHEMA or not TRANSACTION.fullmatch(plan.get('transactionId', '')):
        raise SafetyError('Invalid quarantine plan identity')
    if not _evidence(plan.get('authorizationRef')):
        raise SafetyError('Owner cleanup authority is missing')
    asset, project = plan.get('asset', {}), plan.get('project', {})
    if (asset.get('scope') != 'GS' or asset.get('gsScopeVerified') is not True or
            not _evidence(asset.get('scopeEvidence')) or project.get('scope') != 'GS'):
        raise SafetyError('Verified GS scope is required')
    if asset.get('category') != 'D' or asset.get('classificationVerified') is not True or not _evidence(asset.get('classificationEvidence')):
        raise SafetyError('Only verified category D temporary assets are eligible')
    if asset.get('protected') is not False or any(asset.get(k) not in (None, False) for k in PROTECTED_FLAGS):
        raise SafetyError('Protected, active, source, final, reusable or backup asset')
    metadata_protection = _protected_metadata(asset)
    if metadata_protection:
        raise SafetyError(metadata_protection)
    if asset.get('temporaryKind') not in TEMP_KINDS:
        raise SafetyError('Unknown temporary asset kind')
    original = _path(asset.get('path'))
    if PROTECTED_NAME.search(original.name) or original.suffix.lower() in {'.pdf', '.doc', '.docx', '.eml', '.epub', '.xlsx', '.csv'}:
        raise SafetyError('Protected document or record type')
    if asset.get('dependenciesVerified') is not True or asset.get('dependencies') != []:
        raise SafetyError('Explicit cleared dependencies are required')
    dependency_at = _time(asset.get('dependencyVerifiedAt'), 'dependency verification time')
    if not 0 <= (now - dependency_at).total_seconds() <= DAY:
        raise SafetyError('Dependency verification is stale or future dated')
    if (project.get('status') not in {'DONE', 'COMPLETE', 'COMPLETED'} or
            project.get('completionVerified') is not True or
            not _evidence(project.get('completionReceiptRef'))):
        raise SafetyError('Verified completed project is required')
    completed = _time(project.get('completedAt'), 'project completion time')
    classified = _time(asset.get('classifiedAt'), 'classification time')
    if completed > now or classified > now:
        raise SafetyError('Future classification or completion time')
    if dependency_at < completed:
        raise SafetyError('Dependency verification predates project completion')
    for prefix in ('final', 'source'):
        if project.get(prefix + 'PreservationVerified') is not True or not _evidence(project.get(prefix + 'PreservationReceipt')):
            raise SafetyError('Verified final and source preservation is required')
    if project.get('publicationRequired') is True:
        receipts = project.get('publicationReceipts')
        if not isinstance(receipts, list) or not receipts or not all(
                isinstance(r, dict) and r.get('verified') is True and
                str(r.get('status') or '').upper() == 'PUBLISHED' and
                _evidence(r.get('receiptRef')) for r in receipts):
            raise SafetyError('Publication receipts are unverified')
    elif project.get('publicationRequired') is not False:
        raise SafetyError('Publication applicability is unknown')
    retention = plan.get('retention', {})
    recovery = retention.get('quarantineDays', 30)
    if not isinstance(recovery, int) or isinstance(recovery, bool) or recovery < 30:
        raise SafetyError('At least 30 days of recovery are required')
    if asset['temporaryKind'] in {'failed-export', 'disposable-test'}:
        first_check = _time(asset.get('dependencyFirstVerifiedAt'), 'first dependency verification time')
        if first_check > dependency_at or first_check < completed:
            raise SafetyError('Initial dependency verification is outside verified completion/check bounds')
        hours = retention.get('failedHours', 48)
        if not isinstance(hours, (int, float)) or isinstance(hours, bool) or hours < 48:
            raise SafetyError('Failed-export retention cannot be less than 48 hours')
        eligible = max(classified, first_check) + dt.timedelta(hours=hours)
    else:
        days = retention.get('intermediateDays', 7)
        if not isinstance(days, (int, float)) or isinstance(days, bool) or days < 7:
            raise SafetyError('Intermediate retention cannot be less than 7 days')
        eligible = completed + dt.timedelta(days=days)
    if now < eligible:
        raise SafetyError('The temporary asset retention period has not expired')
    expected = asset.get('expected', {})
    if (not HASH.fullmatch(expected.get('sha256', '')) or
            not isinstance(expected.get('sizeBytes'), int) or expected['sizeBytes'] < 0):
        raise SafetyError('Exact original hash and size are required')
    recipe = plan.get('recipe', {})
    recipe_path = _path(recipe.get('path'))
    if recipe_path == original or recipe_path.suffix.lower() != '.json':
        raise SafetyError('A separate retained JSON recipe is required')
    if not HASH.fullmatch(recipe.get('sha256', '')) or not isinstance(recipe.get('sizeBytes'), int):
        raise SafetyError('Exact retained recipe hash and size are required')
    return original


def _match_file(record, expected, expected_stat=None):
    actual = _digest(record, expected_stat)
    if (actual['sha256'], actual['sizeBytes']) != (expected['sha256'], expected['sizeBytes']):
        raise SafetyError('File content does not match the reviewed plan')
    return actual


def _verify_archive(stage):
    path = _path(stage['archive']['path'])
    actual = _match_file(path, stage['archive'])
    with zipfile.ZipFile(path, 'r') as archive:
        names = [stage['originalEntry'], stage['recipeEntry'], 'manifest.json']
        if sorted(archive.namelist()) != sorted(names):
            raise SafetyError('Quarantine archive entries are not exact')
        for name, item in ((stage['originalEntry'], stage['original']),
                           (stage['recipeEntry'], stage['recipe'])):
            digest, size = hashlib.sha256(), 0
            with archive.open(name) as stream:
                for chunk in iter(lambda: stream.read(1024 * 1024), b''):
                    size += len(chunk)
                    digest.update(chunk)
            if (digest.hexdigest(), size) != (item['sha256'], item['sizeBytes']):
                raise SafetyError('Restored archive bytes do not match the original')
        manifest_bytes = archive.read('manifest.json')
        if hashlib.sha256(manifest_bytes).hexdigest() != stage['manifestSha256']:
            raise SafetyError('Archive manifest changed')
        manifest = json.loads(manifest_bytes)
        for key in ('transactionId', 'preparedAt', 'recoveryUntil', 'plan', 'original', 'recipe'):
            if manifest.get(key) != stage.get(key):
                raise SafetyError('Immutable archive manifest metadata changed')
    return actual


def _load_stage(stage_path):
    path = _path(str(stage_path))
    stage = _read_json(path)
    if (stage.get('schema') != STAGE_SCHEMA or not TRANSACTION.fullmatch(stage.get('transactionId', '')) or
            path.name != 'stage.json' or path.parent.name != stage['transactionId']):
        raise SafetyError('Invalid stage identity')
    for key, name in (('journalPath', 'journal.jsonl'), ('receiptPath', 'receipt.json')):
        if stage.get(key) != str(path.parent / name):
            raise SafetyError('Transaction paths changed')
    if stage['archive']['path'] != str(path.parent / 'archive.zip') or stage['stagePath'] != str(path):
        raise SafetyError('Archive or stage path changed')
    if stage['original']['path'] != stage['plan']['asset']['path']:
        raise SafetyError('Original path changed')
    expected_holding = Path(stage['original']['path']).parent / ('.gs-quarantine-' + stage['transactionId'] + '.pending')
    if stage.get('holdingPath') != str(expected_holding) or stage['recipe']['path'] != stage['plan']['recipe']['path']:
        raise SafetyError('Capture or recipe path changed')
    if (stage.get('originalEntry') != 'original/' + Path(stage['original']['path']).name or
            stage.get('recipeEntry') != 'recipe/' + Path(stage['recipe']['path']).name):
        raise SafetyError('Archive entry identity changed')
    return path, stage


def prepare(plan_path, quarantine_dir):
    """Create a private archive and stage; leave the original in place."""
    plan = _read_json(plan_path)
    original_path = _validate_plan(plan)
    quarantine = _path(str(quarantine_dir), must_exist=False)
    quarantine.mkdir(mode=0o700, parents=True, exist_ok=True)
    transaction_dir = quarantine / plan['transactionId']
    if transaction_dir.exists():
        raise SafetyError('Transaction already exists; inspect its stage before retrying')
    transaction_dir.mkdir(mode=0o700)
    _fsync_dir(quarantine)
    original = _match_file(original_path, plan['asset']['expected'])
    recipe = _match_file(plan['recipe']['path'], plan['recipe'])
    now = _now()
    # A 24-hour commit window plus one-day buffer guarantees >=30 days after commit.
    recovery_until = now + dt.timedelta(days=plan.get('retention', {}).get('quarantineDays', 30) + 1)
    stage = {'schema': STAGE_SCHEMA, 'transactionId': plan['transactionId'], 'state': 'PREPARING',
             'preparedAt': _iso(now), 'recoveryUntil': _iso(recovery_until), 'plan': plan,
             'original': original, 'recipe': recipe,
             'originalEntry': 'original/' + original_path.name,
             'recipeEntry': 'recipe/' + Path(recipe['path']).name,
             'stagePath': str(transaction_dir / 'stage.json'),
             'journalPath': str(transaction_dir / 'journal.jsonl'),
             'receiptPath': str(transaction_dir / 'receipt.json'),
             'holdingPath': str(original_path.parent / ('.gs-quarantine-' + plan['transactionId'] + '.pending'))}
    manifest = _canonical({'schema': 'GS-Quarantine-Archive-Manifest-1', 'transactionId': plan['transactionId'],
                           'preparedAt': stage['preparedAt'], 'recoveryUntil': stage['recoveryUntil'],
                           'plan': plan, 'original': original, 'recipe': recipe})
    stage['manifestSha256'] = hashlib.sha256(manifest).hexdigest()
    archive_path = transaction_dir / 'archive.zip'
    _journal(stage, 'PREPARE_INTENT', original=original)
    descriptor = os.open(archive_path, os.O_RDWR | os.O_CREAT | os.O_EXCL, 0o600)
    with os.fdopen(descriptor, 'w+b') as file:
        with zipfile.ZipFile(file, 'w', compression=zipfile.ZIP_DEFLATED, compresslevel=6) as archive:
            archive.writestr('manifest.json', manifest)
            for entry, item in ((stage['originalEntry'], original), (stage['recipeEntry'], recipe)):
                checked = _match_file(item['path'], item, item['stat'])
                with open(checked['path'], 'rb') as source, archive.open(entry, 'w', force_zip64=True) as target:
                    for chunk in iter(lambda: source.read(1024 * 1024), b''):
                        target.write(chunk)
                _match_file(item['path'], item, item['stat'])
        file.flush()
        os.fsync(file.fileno())
    _fsync_dir(transaction_dir)
    stage['archive'] = _digest(archive_path)
    _verify_archive(stage)
    stage['state'] = 'PREPARED'
    _journal(stage, 'PREPARED', archiveSha256=stage['archive']['sha256'], archiveSizeBytes=stage['archive']['sizeBytes'])
    _write_json(Path(stage['stagePath']), stage)
    return {'stagePath': stage['stagePath'], 'archivePath': stage['archive']['path'],
            'archiveSha256': stage['archive']['sha256'], 'archiveSizeBytes': stage['archive']['sizeBytes'],
            'recoveryUntil': stage['recoveryUntil'], 'originalRemoved': False}


def _durable_receipt(path, stage):
    receipt = _read_json(path)
    library_id = receipt.get('libraryFileId', '')
    provider = receipt.get('providerReceipt', {})
    if (receipt.get('schema') != DURABLE_SCHEMA or receipt.get('transactionId') != stage['transactionId'] or
            receipt.get('saved') is not True or receipt.get('verified') is not True or
            not re.fullmatch(r'libfile[_-][A-Za-z0-9_-]+', library_id) or
            receipt.get('archiveSha256') != stage['archive']['sha256'] or
            receipt.get('archiveSizeBytes') != stage['archive']['sizeBytes'] or
            provider.get('library_file_id') != library_id or
            provider.get('size_bytes') != stage['archive']['sizeBytes']):
        raise SafetyError('Matching verified durable archive receipt is required')
    verified_at = _time(receipt.get('verifiedAt'), 'durable save verification time')
    if not 0 <= (_now() - verified_at).total_seconds() <= DAY:
        raise SafetyError('Durable archive verification is stale or future dated')
    return receipt


def _rename_no_replace(source, target):
    # Linux provides an atomic capture without overwriting another path. Refuse an
    # unsupported system rather than falling back to a check-then-overwrite race.
    libc = ctypes.CDLL(None, use_errno=True)
    function = getattr(libc, 'renameat2', None)
    if function is None:
        raise SafetyError('Atomic no-overwrite rename is unavailable on this system')
    result = function(-100, ctypes.c_char_p(os.fsencode(source)), -100,
                      ctypes.c_char_p(os.fsencode(target)), 1)
    if result:
        code = ctypes.get_errno()
        raise SafetyError('Atomic capture refused: ' + os.strerror(code))
    _fsync_dir(Path(source).parent)
    if Path(target).parent != Path(source).parent:
        _fsync_dir(Path(target).parent)


def _finish(stage, reconciled=False):
    stage['state'] = 'COMMITTED'
    stage['committedAt'] = stage.get('committedAt') or _iso(_now())
    _journal(stage, 'COMMITTED', reconciled=reconciled)
    _write_json(Path(stage['stagePath']), stage)
    receipt = {'schema': 'GS-Local-Quarantine-Receipt-1', 'transactionId': stage['transactionId'],
               'action': 'COMPRESSED_QUARANTINE', 'state': 'COMMITTED', 'committedAt': stage['committedAt'],
               'originalPath': stage['original']['path'], 'originalSha256': stage['original']['sha256'],
               'originalSizeBytes': stage['original']['sizeBytes'], 'originalAllocatedBytes': stage['original']['stat']['allocatedBytes'],
               'archivePath': stage['archive']['path'], 'archiveSha256': stage['archive']['sha256'],
               'archiveSizeBytes': stage['archive']['sizeBytes'], 'libraryFileId': stage['durableReceipt']['libraryFileId'],
               'recoveryUntil': stage['recoveryUntil'], 'originalRemoved': True, 'reconciled': reconciled,
               'storageReclaimedBytes': 0, 'transactionAllocatedBytes': 0,
               'measurementMethod': 'Original st_blocks*512 minus allocated blocks of transaction directory and its regular files, including archive, manifest/stage, journal and receipt. Shared machine quota delta is not used.'}
    result_path = Path(stage['receiptPath'])
    # Stable allocation accounting includes the receipt itself and converges after
    # writing its counters. No global free-space change is attributed to this task.
    for _ in range(4):
        _write_json(result_path, receipt)
        folder = result_path.parent
        allocated = folder.stat().st_blocks * 512 + sum(
            item.lstat().st_blocks * 512 for item in folder.iterdir()
            if item.is_file() and not item.is_symlink())
        saved = max(0, stage['original']['stat']['allocatedBytes'] - allocated)
        if (receipt['transactionAllocatedBytes'], receipt['storageReclaimedBytes']) == (allocated, saved):
            return receipt
        receipt['transactionAllocatedBytes'], receipt['storageReclaimedBytes'] = allocated, saved
    raise SafetyError('Cleanup completed but final allocation accounting needs reconciliation')


def _completed_receipt(stage):
    """Recover the narrow crash window after the final marker but before receipt."""
    original, held = Path(stage['original']['path']), Path(stage['holdingPath'])
    if original.exists() or original.is_symlink() or held.exists() or held.is_symlink():
        raise SafetyError('Committed transaction has unexpected local files; reconcile')
    _verify_archive(stage)
    if not isinstance(stage.get('durableReceipt'), dict):
        raise SafetyError('Durable preservation evidence is missing')
    if not Path(stage['receiptPath']).exists():
        return _finish(stage, reconciled=True)
    receipt = _read_json(stage['receiptPath'])
    if (receipt.get('state') != 'COMMITTED' or receipt.get('transactionId') != stage['transactionId'] or
            receipt.get('archiveSha256') != stage['archive']['sha256'] or
            receipt.get('originalSha256') != stage['original']['sha256']):
        raise SafetyError('Completed receipt identity is inconsistent')
    return receipt


def commit(stage_path, durable_receipt_path):
    """Remove only the reviewed expired D original after durable preservation."""
    path, stage = _load_stage(stage_path)
    with _lock(path):
        _verify_archive(stage)
        if stage['state'] == 'COMMITTED':
            return {**_completed_receipt(stage), 'idempotent': True}
        if stage['state'] != 'PREPARED':
            raise SafetyError('Uncertain or restored transaction; reconcile before any retry')
        _validate_plan(stage['plan'])
        now = _now()
        if (now - _time(stage['preparedAt'], 'prepared time')).total_seconds() > DAY:
            raise SafetyError('Prepared stage is stale; current checks are required')
        if (_time(stage['recoveryUntil'], 'recovery expiry') - now).total_seconds() < 30 * DAY:
            raise SafetyError('Recovery expiry is less than 30 days from commit')
        durable = _durable_receipt(durable_receipt_path, stage)
        _match_file(stage['original']['path'], stage['original'], stage['original']['stat'])
        _match_file(stage['recipe']['path'], stage['recipe'], stage['recipe']['stat'])
        if Path(stage['holdingPath']).exists() or Path(stage['holdingPath']).is_symlink():
            raise SafetyError('Pending capture already exists; reconcile first')
        stage['durableReceipt'] = durable
        stage['state'] = 'COMMITTING'
        _journal(stage, 'UNLINK_INTENT', original=stage['original'], archive=stage['archive'],
                 libraryFileId=durable['libraryFileId'], recoveryUntil=stage['recoveryUntil'])
        _write_json(path, stage)
        # Capture first, then check the exact inode/hash captured. A concurrent
        # replacement can never be unlinked merely because it reused the path.
        _rename_no_replace(stage['original']['path'], stage['holdingPath'])
        try:
            _match_file(stage['holdingPath'], stage['original'], stage['original']['stat'])
            _match_file(stage['recipe']['path'], stage['recipe'], stage['recipe']['stat'])
        except Exception:
            if not Path(stage['original']['path']).exists():
                _rename_no_replace(stage['holdingPath'], stage['original']['path'])
            raise SafetyError('Original changed during capture; no captured file was deleted') from None
        stage['state'] = 'REMOVING'
        _write_json(path, stage)
        try:
            os.unlink(stage['holdingPath'])
            _fsync_dir(Path(stage['original']['path']).parent)
        except Exception:
            raise SafetyError('Removal outcome is uncertain; reconcile before any retry') from None
        _verify_archive(stage)
        return _finish(stage)


def reconcile(stage_path):
    """Reconcile interrupted work without retrying a file removal."""
    path, stage = _load_stage(stage_path)
    with _lock(path):
        _verify_archive(stage)
        original, held = Path(stage['original']['path']), Path(stage['holdingPath'])
        if original.is_symlink() or held.is_symlink():
            raise SafetyError('Unexpected symlink; manual investigation is required')
        if stage['state'] in {'COMMITTING', 'REMOVING'}:
            if not original.exists() and not held.exists():
                if 'durableReceipt' not in stage:
                    raise SafetyError('Durable preservation evidence is missing')
                return _finish(stage, reconciled=True)
            if original.exists() and not held.exists():
                _match_file(original, stage['original'], stage['original']['stat'])
                stage['state'] = 'PREPARED'
                _journal(stage, 'RECONCILED_NOT_APPLIED')
                _write_json(path, stage)
                return {'state': 'PREPARED', 'originalRemoved': False, 'retryRequiresCurrentChecks': True}
            if held.exists() and not original.exists():
                _match_file(held, stage['original'], stage['original']['stat'])
                return {'state': 'HELD_FOR_RESTORE', 'originalRemoved': False,
                        'nextAction': 'Restore the captured original; do not repeat commit'}
            raise SafetyError('Conflicting local files; no automatic removal is allowed')
        if stage['state'] == 'COMMITTED':
            return _completed_receipt(stage)
        return {'state': stage['state'], 'originalRemoved': False}


def restore(stage_path):
    """Restore exact bytes only when the original path is absent. Never overwrite."""
    path, stage = _load_stage(stage_path)
    with _lock(path):
        _verify_archive(stage)
        original = _path(stage['original']['path'], must_exist=False)
        if original.exists() or original.is_symlink():
            raise SafetyError('Restore destination already exists; it will not be overwritten')
        _journal(stage, 'RESTORE_INTENT', originalPath=str(original))
        held = _path(stage['holdingPath'], must_exist=False)
        if held.exists():
            _match_file(held, stage['original'], stage['original']['stat'])
            _rename_no_replace(held, original)
        else:
            temporary = original.parent / ('.gs-restore-' + stage['transactionId'] + '.pending')
            descriptor = os.open(temporary, os.O_WRONLY | os.O_CREAT | os.O_EXCL |
                                 getattr(os, 'O_NOFOLLOW', 0), 0o600)
            with os.fdopen(descriptor, 'wb') as target, zipfile.ZipFile(stage['archive']['path']) as archive:
                with archive.open(stage['originalEntry']) as source:
                    for chunk in iter(lambda: source.read(1024 * 1024), b''):
                        target.write(chunk)
                target.flush()
                os.fsync(target.fileno())
            _match_file(temporary, stage['original'])
            _rename_no_replace(temporary, original)
        os.chmod(original, stage['original']['stat']['mode'])
        stamp = stage['original']['stat']['mtimeNs']
        os.utime(original, ns=(stamp, stamp))
        verified = _match_file(original, stage['original'])
        _fsync_dir(original.parent)
        stage['state'], stage['restoredAt'] = 'RESTORED', _iso(_now())
        _journal(stage, 'RESTORED', sha256=verified['sha256'])
        _write_json(path, stage)
        return {'state': 'RESTORED', 'originalPath': str(original), 'sha256': verified['sha256'],
                'sizeBytes': verified['sizeBytes'], 'archivePreserved': True}


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    subs = parser.add_subparsers(dest='operation', required=True)
    operation = subs.add_parser('prepare')
    operation.add_argument('plan')
    operation.add_argument('quarantine_dir')
    operation = subs.add_parser('commit')
    operation.add_argument('stage')
    operation.add_argument('durable_receipt')
    for name in ('restore', 'reconcile'):
        subs.add_parser(name).add_argument('stage')
    args = parser.parse_args(argv)
    try:
        if args.operation == 'prepare':
            result = prepare(args.plan, args.quarantine_dir)
        elif args.operation == 'commit':
            result = commit(args.stage, args.durable_receipt)
        elif args.operation == 'restore':
            result = restore(args.stage)
        else:
            result = reconcile(args.stage)
        print(json.dumps(result, ensure_ascii=False))
        return 0
    except (SafetyError, OSError, zipfile.BadZipFile, KeyError) as error:
        print(json.dumps({'state': 'HELD', 'error': str(error), 'cleanupClaimed': False}))
        return 2


if __name__ == '__main__':
    raise SystemExit(main())
