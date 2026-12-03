"""Bundle the reviewed planner into a self-contained in-chat fragment.

Optional private seed data belongs in scratch; it is never a public source file.
"""
import argparse
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent

def bundle_runtime():
    # The small dependency graph is fixed. A classic script avoids module and
    # data-URI import support becoming prerequisites for the first visible UI.
    parts = []
    for filename in ('blueprint.js', 'media.js', 'app.js'):
        source = (ROOT / filename).read_text()
        imports = re.findall(r"^import .*?;\s*", source, re.M)
        if any(not re.search(r"from ['\"]\./(?:blueprint|media)\.js['\"];", line) for line in imports):
            raise ValueError('Unexpected planner dependency')
        source = re.sub(r'^import .*?;\s*', '', source, flags=re.M)
        source = re.sub(r'^export\s+', '', source, flags=re.M)
        parts.append(source)
    return '(() => { try {\n' + '\n'.join(parts) + '\n} catch (error) { const box = document.querySelector("#gs-composition-planner [data-boot-status]"); if (box) box.textContent = "The interactive controls could not start. The video remains playable."; console.error("Composition planner could not start", error); } })();'

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('output', type=Path)
    parser.add_argument('--seed', type=Path)
    args = parser.parse_args()
    seed = json.loads(args.seed.read_text()) if args.seed else {}
    seed_text = json.dumps(seed, separators=(',', ':'), ensure_ascii=False).replace('<', '\\u003c')
    module = bundle_runtime().replace('</script', '<\\/script')
    fragment = '<style>\n' + (ROOT/'planner.css').read_text() + '\n</style>\n'
    fallback = (ROOT / 'fallback.html').read_text()
    video_asset = next((a for a in seed.get('project', {}).get('assets', []) if a.get('type') == 'video'), None)
    preview = seed.get('media', {}).get(video_asset.get('id')) if video_asset else ''
    if preview and re.fullmatch(r'data:video/[A-Za-z0-9.+-]+;base64,[A-Za-z0-9+/=]+', preview):
        fallback = fallback.replace('__VIDEO_SOURCE__', preview)
    else:
        fallback = fallback.replace(' src="__VIDEO_SOURCE__"', '')
    fragment += fallback + '\n'
    fragment += '<script type="application/json" id="gs-composition-seed">' + seed_text + '</script>\n'
    fragment += '<script>\n' + module + '\n</script>\n'
    if len(fragment.encode()) >= 1_000_000:
        raise ValueError('Inline planner exceeds the in-chat size limit')
    args.output.write_text(fragment)
    print(json.dumps({'output': str(args.output), 'bytes': args.output.stat().st_size}))

if __name__ == '__main__':
    main()
