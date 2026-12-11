"""Build source-bound Command requests from a rendered five-unit bundle.

This prepares files only. Submit through the existing connected GitHub protocol;
no network, publication, spending or reviewer impersonation happens here.
"""
import argparse
import hashlib
import json
import math
import re
import subprocess
from fractions import Fraction
from pathlib import Path


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


SESSION_ID = re.compile(r"GS-A(?:[0-9]+|C)-[0-9]{8}T[0-9]{9}Z-[A-Z0-9]{8}\Z")
EVENT_ID = re.compile(r"[A-Za-z0-9_-]{16,100}\Z")
STAGES = {'research', 'script', 'assets', 'method', 'narration_visuals', 'assembly_mix', 'graphics', 'packaging'}


def checked_number(value, label):
    if isinstance(value, bool) or not isinstance(value, (int, float)) or not math.isfinite(value) or value < 0:
        raise ValueError('Invalid measured ' + label)
    return value


def readback_records(delivery_path, delivery):
    names = delivery.get('rawReadbackVerification', ['drive_raw_verification.json'])
    if not isinstance(names, list):
        raise ValueError('Expected independent raw-readback receipt references')
    records = []
    for name in names:
        path = delivery_path.parent / name
        if path.parent.resolve() != delivery_path.parent.resolve():
            raise ValueError('Raw-readback receipt must be beside the delivery receipt')
        if path.is_file():
            records.extend(json.loads(path.read_text()))
    return records


def verify_delivered(row, local, records):
    size = local.stat().st_size
    drive = row['drive']
    meta = drive['metadata']
    if row['bytes'] != size or meta['id'] != drive['id'] or int(meta['size']) != size or meta.get('sha256_checksum') != row['sha256']:
        raise ValueError('Provider metadata does not verify this exact delivered file')
    if drive['id'] not in drive['url'] or drive['parentId'] not in meta.get('parent_ids', []):
        raise ValueError('Provider identity or destination mismatch')
    matches = [r for r in records if r.get('name') == row['file_name'] and r.get('matches') is True and r.get('readbackSha256') == row['sha256'] and r.get('bytes') == size]
    if not matches:
        raise ValueError('Missing independent raw-download verification for ' + row['file_name'])
    for record in matches:
        path = Path(record['readbackPath'])
        if path.is_file() and path.stat().st_size == size and digest(path) == row['sha256']:
            return
    raise ValueError('Exact independently downloaded bytes are unavailable or mismatched')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--bundle', required=True, type=Path)
    parser.add_argument('--batch', required=True, type=Path)
    parser.add_argument('--delivery', required=True, type=Path)
    parser.add_argument('--session-id', required=True)
    parser.add_argument('--reviewer-id', required=True)
    parser.add_argument('--out', required=True, type=Path)
    parser.add_argument('--units', default='1,2,3,4,5', help='Comma separated 1-based unit indices')
    args = parser.parse_args()
    manifest = json.loads((args.bundle / 'batch-manifest.json').read_text())
    batch = json.loads(args.batch.read_text())
    delivery = json.loads(args.delivery.read_text())
    sources = json.loads((args.bundle / 'source-manifest.json').read_text())['assets']
    if len(manifest['units']) != 5 or len(batch['units']) != 5 or len({u['unitId'] for u in manifest['units']}) != 5 or len({u['id'] for u in batch['units']}) != 5:
        raise ValueError('Exactly five distinct units are required')
    if not SESSION_ID.fullmatch(args.session_id) or not SESSION_ID.fullmatch(args.reviewer_id) or args.session_id == args.reviewer_id:
        raise ValueError('Distinct registered-format creator and reviewer identities are required')
    readbacks = readback_records(args.delivery, delivery)
    catalog = json.loads((Path(__file__).parent.parent / 'methods' / 'catalog.json').read_text())
    method_context = {'libraryVersion': catalog['version'], 'catalogSha256': hashlib.sha256(json.dumps(catalog, ensure_ascii=False, separators=(',', ':')).encode()).hexdigest()}
    prepared = []
    args.out.mkdir(parents=True, exist_ok=True)
    summary = []
    indices = {int(x) for x in args.units.split(',')}
    if not indices or not indices.issubset({1, 2, 3, 4, 5}):
        raise ValueError('Unit indices must be within 1..5')
    for index, (rendered, unit) in enumerate(zip(manifest['units'], batch['units']), 1):
        if index not in indices:
            continue
        directory = args.bundle / rendered['unitId']
        stages = json.loads((directory / 'stage-evidence.json').read_text())
        recipe = json.loads((directory / 'recipe.json').read_text())
        package = json.loads((directory / 'package.json').read_text())
        technical = json.loads((directory / 'technical-verification.json').read_text())
        if stages['unitId'] != rendered['unitId'] or recipe['unitId'] != rendered['unitId'] or stages['version'] != recipe['version'] or rendered['version'] != recipe['version'] or stages['exactFinalSha256'] != rendered['sha256']:
            raise ValueError('Stage, recipe and rendered manifest identity mismatch')
        if set(stages['stages']) != STAGES:
            raise ValueError('Exactly eight actual production stages are required')
        version = recipe['version'].lower()
        prefix = 'gs-five-' + batch['id'].split('-')[2][:8] + '-u' + str(index) + '-' + version
        events = [{
            'id': prefix + '-reviewer-bind', 'type': 'production_reviewer',
            'reviewerId': args.reviewer_id,
            'reason': 'Bind the actual independently registered batch reviewer; preserve existing numbered ownership.'
        }]
        for name, evidence in stages['stages'].items():
            if evidence['status'] != 'COMPLETE':
                raise ValueError('Unfinished stage: ' + name)
            events.append({'id': prefix + '-' + name, 'type': 'production_checkpoint',
                           'stage': name, 'text': rendered['unitId'] + ' ' + recipe['version'] + ': ' + name + ' completed by the scoped production team; actual evidence below.',
                           'evidence': evidence['evidence']})
        matching = [f for f in delivery['files'] if f['unitId'] == rendered['unitId']]
        media = next((f for f in matching if f['role'] == 'media' and f['sha256'] == digest(directory / 'final.mp4')), None)
        cover = next((f for f in matching if f['role'] == 'cover' and f['sha256'] == digest(directory / 'cover.jpg')), None)
        if not media or not cover:
            summary.append({'unitId': unit['id'], 'artifact': 'WAITING_FOR_MATCHING_VERIFIED_DELIVERY'})
        else:
            if rendered['sha256'] != media['sha256']:
                raise ValueError('Rendered manifest does not bind the actual final bytes')
            verify_delivered(media, directory / 'final.mp4', readbacks)
            verify_delivered(cover, directory / 'cover.jpg', readbacks)
            if technical['exactSha256'] != media['sha256'] or technical['technicalPass'] is not True or technical['fullDecode'] is not True:
                raise ValueError('Technical result does not bind this exact file')
            selected = [s for s in sources if s['sha256'] in [recipe['source']['sha256'], recipe['audio']['sha256']]]
            if len(selected) != 2:
                raise ValueError('Missing exact picture or original-score provenance')
            for source in selected:
                path = args.bundle / source['relativePath']
                if path.stat().st_size != source['bytes'] or digest(path) != source['sha256']:
                    raise ValueError('Original source bytes do not match retained provenance')
            music = next(s for s in selected if s['sha256'] == recipe['audio']['sha256'])
            if recipe['audio']['automaticDucking'] is not False:
                raise ValueError('Automatic ducking must remain off')
            if stages['stages']['packaging']['evidence']['sha256'] != digest(directory / 'package.json'):
                raise ValueError('Packaging evidence does not bind current metadata')
            streams = technical['probe']['streams']
            video = next(v for v in streams if v['codec_type'] == 'video')
            audio = next(v for v in streams if v['codec_type'] == 'audio')
            fps = float(Fraction(video['r_frame_rate']))
            duration = int(video['nb_read_frames']) / fps
            if abs(duration - rendered['durationSeconds']) > .001 or int(technical['probe']['format']['size']) != media['bytes']:
                raise ValueError('Technical duration/size does not match the rendered manifest')
            cover_probe = json.loads(subprocess.run(['ffprobe', '-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height', '-of', 'json', str(directory / 'cover.jpg')], check=True, capture_output=True, text=True).stdout)['streams'][0]
            packages = {}
            for platform, p in package['platforms'].items():
                packages[platform] = {k: p[k] for k in ['title', 'description', 'hashtags', 'cta']}
                packages[platform]['presentation'] = json.dumps(p['presentation'], ensure_ascii=False, separators=(',', ':'))
                if p.get('pinnedComment'):
                    packages[platform]['pinnedComment'] = p['pinnedComment']
            artifact = {
                'media': {'sha256': media['sha256'], 'url': media['drive']['url'], 'bytes': media['bytes'],
                          'width': video['width'], 'height': video['height'], 'fps': fps, 'duration': duration,
                          'videoCodec': video['codec_name'], 'audioCodec': audio['codec_name'], 'pixelFormat': video['pix_fmt'], 'fullDecode': True},
                'cover': {'sha256': cover['sha256'], 'url': cover['drive']['url'], 'width': cover_probe['width'], 'height': cover_probe['height']},
                'packages': packages,
                'recipe': {'automaticDucking': False,
                           'music': {'kind': 'original', 'sourceId': music['relativePath'], **recipe['audio']},
                           'picture': recipe['source'], 'graphics': recipe['graphics'],
                           'creatorAgent': '/root/batch_media', 'version': recipe['version']},
                'sources': [{'id': s['relativePath'], 'sha256': s['sha256'], 'libraryFileId': s['libraryFileId']} for s in selected],
                'delivery': {'verified': True, 'receiptRef': media['drive']['url'] + ' | exact metadata and independent raw-download SHA256/bytes verified; ' + args.delivery.name}
            }
            method_file = directory / 'methods-evidence.json'
            if not method_file.is_file():
                raise ValueError('Missing exact method evidence; preserve the bundle and add reviewed methods-evidence.json for ' + rendered['unitId'])
            artifact['methods'] = json.loads(method_file.read_text())
            narration_required = stages['stages']['narration_visuals']['evidence'].get('narrationRequired')
            if narration_required is False:
                artifact['recipe']['narration'] = None
            elif 'narration' in recipe:
                artifact['recipe']['narration'] = recipe['narration']
            measured = rendered['costs']
            if checked_number(measured.get('generationUsd'), 'generationUsd') != 0:
                raise ValueError('This preparation path authorizes no new generation spend')
            seconds = [checked_number(v, k) for k, v in measured.items() if k.endswith('Seconds') and v is not None]
            for key in ['generationCredits', 'workUsage']:
                if measured.get(key) is not None:
                    checked_number(measured[key], key)
            costs = {'generationUsd': 0, 'generationCredits': measured.get('generationCredits'), 'workUsage': measured.get('workUsage'),
                     'productionSeconds': sum(seconds) if seconds else None,
                     'sourceRef': 'Measured local render/correction wall time; excludes unmeasured research, review, subscription and prior source costs.'}
            events.append({'id': prefix + '-artifact', 'type': 'production_artifact', 'artifact': artifact, 'costs': costs})
            summary.append({'unitId': unit['id'], 'artifact': media['sha256']})
        for event in events:
            event.update({'batchId': batch['id'], 'unitId': unit['id'], 'methodContext': method_context})
            request = {'schema': 'GS-Command-Request-1', 'automationId': 'chat',
                       'sessionId': args.session_id, 'event': event}
            encoded = json.dumps(request, ensure_ascii=False, indent=2) + '\n'
            if len(encoded.encode()) > 32768:
                raise ValueError('Request exceeds existing transport limit')
            if not EVENT_ID.fullmatch(event['id']):
                raise ValueError('Invalid immutable event ID')
            target = args.out / (event['id'] + '.json')
            if target.exists() and json.loads(target.read_text()) != request:
                raise ValueError('An immutable event ID has different contents: ' + event['id'])
            prepared.append((target, encoded))
    for target, encoded in prepared:
        target.write_text(encoded)
    print(json.dumps({'status': 'PREPARED_ONLY', 'independentCreativeReadiness': 'NOT_ESTABLISHED', 'requests': len(prepared), 'units': summary}))


if __name__ == '__main__':
    main()

