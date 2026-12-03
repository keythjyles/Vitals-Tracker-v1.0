"""Bundle the reviewed planner into a self-contained in-chat fragment.

Optional private seed data belongs in scratch; it is never a public source file.
"""
import argparse
import base64
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent

def bundle_module(path, seen=None):
    seen = set() if seen is None else seen
    path = path.resolve()
    if path in seen:
        raise ValueError('Circular import in composition planner')
    seen = seen | {path}
    source = path.read_text()
    def dependency(match):
        target = (path.parent / match.group(2)).resolve()
        if target.parent != ROOT:
            raise ValueError('Only planner-local modules are allowed')
        encoded = base64.b64encode(bundle_module(target, seen).encode()).decode()
        return match.group(1) + "'data:text/javascript;base64," + encoded + "'"
    return re.sub(r"(from\s+)['\"](\./[^'\"]+\.js)['\"]", dependency, source)

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('output', type=Path)
    parser.add_argument('--seed', type=Path)
    args = parser.parse_args()
    seed = json.loads(args.seed.read_text()) if args.seed else {}
    seed_text = json.dumps(seed, separators=(',', ':'), ensure_ascii=False).replace('<', '\\u003c')
    module = bundle_module(ROOT / 'app.js').replace('</script', '<\\/script')
    fragment = '<style>\n' + (ROOT/'planner.css').read_text() + '\n</style>\n'
    fragment += '<div id="gs-composition-planner"></div>\n'
    fragment += '<script type="application/json" id="gs-composition-seed">' + seed_text + '</script>\n'
    fragment += '<script type="module">\n' + module + '\n</script>\n'
    if len(fragment.encode()) >= 1_000_000:
        raise ValueError('Inline planner exceeds the in-chat size limit')
    args.output.write_text(fragment)
    print(json.dumps({'output': str(args.output), 'bytes': args.output.stat().st_size}))

if __name__ == '__main__':
    main()
