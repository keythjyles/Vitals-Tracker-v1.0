import hashlib
import json
import subprocess
import fcntl
from functools import wraps
from pathlib import Path


def sha256(path):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for block in iter(lambda: f.read(8 * 1024 * 1024), b""):
            h.update(block)
    return h.hexdigest()


def write_json(path, data):
    p = Path(path)
    p.parent.mkdir(parents=True, exist_ok=True)
    tmp = p.with_suffix(p.suffix + ".pending")
    tmp.write_text(json.dumps(data, indent=2) + "\n")
    tmp.replace(p)


def probe(path):
    return json.loads(subprocess.check_output([
        "ffprobe", "-v", "error", "-show_streams", "-show_format",
        "-of", "json", str(path)]))


def run(args):
    subprocess.run([str(x) for x in args], check=True)


def directory_lock(function):
    @wraps(function)
    def locked(source, directory, *args, **kwargs):
        root = Path(directory)
        root.mkdir(parents=True, exist_ok=True)
        with (root / ".analysis.lock").open("a") as handle:
            try:
                fcntl.flock(handle, fcntl.LOCK_EX | fcntl.LOCK_NB)
            except BlockingIOError:
                raise RuntimeError("This cache is already being analyzed; resume its existing execution")
            return function(source, directory, *args, **kwargs)
    return locked


def output_lock(function):
    @wraps(function)
    def locked(source, cache, output, *args, **kwargs):
        target = Path(output)
        target.parent.mkdir(parents=True, exist_ok=True)
        with target.with_suffix(".render.lock").open("a") as handle:
            try:
                fcntl.flock(handle, fcntl.LOCK_EX | fcntl.LOCK_NB)
            except BlockingIOError:
                raise RuntimeError("The exact output already has an active render")
            return function(source, cache, output, *args, **kwargs)
    return locked
