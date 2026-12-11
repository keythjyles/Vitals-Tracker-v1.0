#!/usr/bin/env python3
"""Lossless whole-family transfer/recovery for the existing Derivative Engine.

Never deletes a source, never overwrites a restored family, and verifies every
archive member against a complete SHA-256 inventory before making it visible.
"""
import argparse
import ctypes
import errno
import hashlib
import json
from pathlib import Path, PurePosixPath
import shutil
import os
import tempfile
import zipfile


def identity(path):
    h = hashlib.sha256()
    with Path(path).open('rb') as src:
        for chunk in iter(lambda: src.read(1024 * 1024), b''):
            h.update(chunk)
    return {'sha256': h.hexdigest(), 'bytes': Path(path).stat().st_size}


def inventory(family):
    family = Path(family)
    if not family.is_dir() or not (family / 'lineage.json').is_file():
        raise ValueError('A complete production family with lineage.json is required')
    paths = sorted(family.rglob('*'))
    if any(p.is_symlink() for p in paths):
        raise ValueError('Symlink members cannot establish a complete family')
    return {p.relative_to(family).as_posix(): identity(p) for p in paths if p.is_file()}


def directories(family):
    family = Path(family)
    return sorted(p.relative_to(family).as_posix() for p in family.rglob('*') if p.is_dir())


def archive_family(family, output):
    family = Path(family).resolve()
    output = Path(output).resolve()
    if output == family or family in output.parents:
        raise ValueError('Archive output must be outside the source family')
    members = inventory(family)
    if output.exists():
        raise FileExistsError(output)
    folder_members = directories(family)
    manifest = {'schema': 'GS-Production-Family-Archive-1', 'family': family.name,
                'directories': folder_members,
                'members': members, 'source_removed': False}
    output.parent.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(output, 'x', compression=zipfile.ZIP_STORED, allowZip64=True) as z:
        for name in folder_members:
            z.writestr(name + '/', b'')
        for name in members:
            z.write(family / name, name)
        z.writestr('__gs_family_archive__.json', json.dumps(manifest, indent=2) + '\n')
    try:
        verify_archive(output)
        if inventory(family) != members or directories(family) != folder_members:
            raise ValueError('Source family changed while archiving')
    except Exception:
        output.unlink(missing_ok=True)
        raise
    return {**manifest, 'archive': str(output), **identity(output), 'verified': True}


def verify_archive(archive):
    with zipfile.ZipFile(archive) as z:
        names = z.namelist()
        if len(names) != len(set(names)) or '__gs_family_archive__.json' not in names:
            raise ValueError('Duplicate or missing archive inventory')
        manifest = json.loads(z.read('__gs_family_archive__.json'))
        members = manifest.get('members', {})
        folders = manifest.get('directories', [])
        if len(folders) != len(set(folders)):
            raise ValueError('Duplicate archive directory inventory')
        if manifest.get('schema') != 'GS-Production-Family-Archive-1' or set(names) != set(members) | {x + '/' for x in folders} | {'__gs_family_archive__.json'} or 'lineage.json' not in members:
            raise ValueError('Incomplete or unexpected family archive members')
        for name in folders:
            p = PurePosixPath(name)
            if p.is_absolute() or '..' in p.parts or '\\' in name or not name or name in members:
                raise ValueError('Unsafe family archive directory')
            if z.getinfo(name + '/').file_size != 0:
                raise ValueError('Unexpected archive directory payload')
        for name, expected in members.items():
            p = PurePosixPath(name)
            if p.is_absolute() or '..' in p.parts or '\\' in name or not name:
                raise ValueError('Unsafe family archive path')
            h = hashlib.sha256()
            size = 0
            with z.open(name) as src:
                for chunk in iter(lambda: src.read(1024 * 1024), b''):
                    h.update(chunk)
                    size += len(chunk)
            if {'sha256': h.hexdigest(), 'bytes': size} != expected:
                raise ValueError('Family archive member identity mismatch: ' + name)
        return manifest


def restore_family(archive, destination):
    destination = Path(destination).resolve()
    if destination.exists():
        raise FileExistsError(destination)
    manifest = verify_archive(archive)
    destination.parent.mkdir(parents=True, exist_ok=True)
    stage = Path(tempfile.mkdtemp(prefix='.gs-family-restore-', dir=destination.parent))
    try:
        with zipfile.ZipFile(archive) as z:
            for name in manifest.get('directories', []):
                (stage / name).mkdir(parents=True, exist_ok=True)
            for name in manifest['members']:
                p = stage / name
                p.parent.mkdir(parents=True, exist_ok=True)
                with z.open(name) as src, p.open('xb') as out:
                    shutil.copyfileobj(src, out, 1024 * 1024)
        if inventory(stage) != manifest['members'] or directories(stage) != manifest.get('directories', directories(stage)):
            raise ValueError('Restored family identity mismatch')
        # Linux renameat2 reserves the final name atomically: even an empty
        # destination created by another process is never replaced.
        libc = ctypes.CDLL(None, use_errno=True)
        rename = getattr(libc, 'renameat2', None)
        if rename is None:
            raise OSError('Atomic restore without overwrite is unavailable')
        if rename(-100, os.fsencode(stage), -100, os.fsencode(destination), 1):
            error = ctypes.get_errno()
            if error == errno.EEXIST:
                raise FileExistsError(destination)
            raise OSError(error, os.strerror(error))
    finally:
        if stage.exists():
            shutil.rmtree(stage)
    return {'schema': 'GS-Production-Family-Restore-1', 'destination': str(destination),
            'members': manifest['members'], 'verified': True, 'source_removed': False}


if __name__ == '__main__':
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('operation', choices=['archive', 'verify', 'restore'])
    p.add_argument('source', type=Path)
    p.add_argument('destination', type=Path, nargs='?')
    a = p.parse_args()
    result = verify_archive(a.source) if a.operation == 'verify' else archive_family(a.source, a.destination) if a.operation == 'archive' else restore_family(a.source, a.destination)
    print(json.dumps(result, indent=2))
