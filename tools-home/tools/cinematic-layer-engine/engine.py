#!/usr/bin/env python3
"""Agent-operated, reusable source -> analysis -> recipe -> MP4 -> QA CLI."""
import argparse
import hashlib
import json
import os
import shutil
import urllib.request
from pathlib import Path
from cine.common import sha256, write_json
from cine.analyze import analyze
from cine.scene import prepare_scene
from cine.render import recipe, render, comparison

HERE = Path(__file__).resolve().parent


def download_models(directory):
    directory.mkdir(parents=True, exist_ok=True)
    registry = json.loads((HERE / "models.json").read_text())
    for model in registry["models"]:
        path = directory / model["name"]
        if path.exists():
            if path.stat().st_size != model["bytes"] or sha256(path) != model["sha256"]:
                raise ValueError(f"Model identity mismatch: {path}")
            print("MODEL_CACHE_HIT", model["name"], flush=True)
            continue
        tmp = path.with_suffix(path.suffix+".pending")
        with urllib.request.urlopen(model["url"], timeout=90) as src, tmp.open("wb") as dst:
            shutil.copyfileobj(src, dst, 8*1024*1024)
        if tmp.stat().st_size != model["bytes"] or sha256(tmp) != model["sha256"]:
            raise ValueError(f"Downloaded model identity mismatch: {model['name']}")
        tmp.replace(path)
        print("MODEL_READY", model["name"], flush=True)


def ingest(source, family):
    source = source.resolve()
    dest = family / "originals" / source.name
    dest.parent.mkdir(parents=True, exist_ok=True)
    source_hash = sha256(source)
    metadata = family / "original.json"
    doc = dict(schema="GS-Cinematic-Original-1", name=dest.name,
        sha256=source_hash, bytes=source.stat().st_size, immutable=True)
    if metadata.exists() and json.loads(metadata.read_text()) != doc:
        raise ValueError("Original registry mismatch")
    if dest.exists():
        if sha256(dest) != source_hash:
            raise ValueError("Immutable original filename already has different bytes")
    else:
        tmp = dest.with_suffix(dest.suffix+".pending")
        shutil.copy2(source, tmp)
        tmp.replace(dest)
    os.chmod(dest, 0o444)
    if not metadata.exists():
        write_json(metadata, doc)
    return dest


def pipeline(args):
    download_models(args.models)
    source = ingest(args.source, args.family)
    cache = analyze(source, args.cache, args.models, threads=args.threads)
    scene = prepare_scene(source, cache, args.models, threads=args.threads)
    (cache / "current_scene.txt").write_text(str(scene.resolve()))
    return source, cache


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("action", choices=["models", "analyze", "render", "demo", "replay", "qa"])
    parser.add_argument("--source", type=Path)
    parser.add_argument("--family", type=Path)
    parser.add_argument("--models", type=Path, default=HERE/"models")
    parser.add_argument("--cache", type=Path, default=HERE/"cache")
    parser.add_argument("--threads", type=int, default=4)
    parser.add_argument("--preset", default="combined", help="Editable presets joined with +; later parameters win")
    parser.add_argument("--override", type=Path)
    parser.add_argument("--recipe", type=Path, help="Exact recipe JSON for replay")
    parser.add_argument("--output", type=Path)
    parser.add_argument("--recipe-number", type=int, default=301)
    parser.add_argument("--start-frame", type=int, default=0)
    parser.add_argument("--frames", type=int)
    parser.add_argument("--revision", default="R1")
    args = parser.parse_args()
    if args.action == "models":
        download_models(args.models)
        return
    if args.source is None:
        parser.error("--source is required")
    if args.action == "qa":
        from cine.qa import validate
        result = validate(args.source, args.output, args.start_frame, args.frames)
        print(json.dumps(result, indent=2))
        if not result["pass"]:
            raise SystemExit(1)
        return
    if args.family is None:
        parser.error("--family is required")
    old = None
    if args.action == "replay":
        if args.recipe is None:
            parser.error("--recipe is required for replay")
        old = json.loads(args.recipe.read_text())
        runtime = {p.name: sha256(p) for p in sorted((HERE/"cine").glob("*.py")) if p.name != "qa.py"}
        digest = hashlib.sha256(json.dumps(runtime, sort_keys=True).encode()).hexdigest()
        if runtime != old.get("runtime_files") or digest != old.get("runtime_sha256"):
            raise ValueError("Exact replay renderer differs. Retrieve the pinned engine revision in the family's REBUILD.json before replay.")
    source, cache = pipeline(args)
    if args.action == "analyze":
        print(cache)
        return
    if args.recipe_number <= 1:
        parser.error("Recipe01 is protected; use a new numbered recipe above1")
    overrides = json.loads(args.override.read_text()) if args.override else {}
    if args.action == "demo":
        results, paths = [], []
        variants = [("A_control", "control"), ("B_push", "push"), ("C_parallax", "conviction"), ("D_combined", "combined")]
        for offset, (title, preset) in enumerate(variants):
            num = args.recipe_number+offset
            output = args.family / "renders" / args.revision / f"{num}_{source.stem}_{title}.mp4"
            cfg = recipe(HERE/"presets.json", preset, overrides if preset not in ["control", "push"] else {})
            result = render(source, cache, output, cfg, num, args.start_frame, args.frames)
            from cine.qa import validate
            qa = validate(source, output, args.start_frame, args.frames)
            write_json(output.with_suffix(".qa.json"), qa)
            if not qa["pass"]:
                raise RuntimeError(f"Technical validation failed: {output}")
            results.append(result)
            paths.append(output)
        preview = args.family / "renders" / args.revision / f"{args.recipe_number+4}_{source.stem}_comparison.mp4"
        result = comparison(paths, preview)
        write_json(preview.with_suffix(".preview.json"), result)
        qa = validate(source, preview, args.start_frame, args.frames)
        write_json(preview.with_suffix(".qa.json"), qa)
        if not qa["pass"]:
            raise RuntimeError("Comparison technical validation failed")
        write_json(args.family / "renders" / args.revision / "manifest.json", dict(outputs=results, comparison=result, artistic_review="REQUIRED"))
    else:
        if args.output is None:
            parser.error("--output is required")
        cfg = recipe(HERE/"presets.json", args.preset, overrides)
        if args.action == "replay":
            if old["original_sha256"] != sha256(source):
                raise ValueError("Replay source mismatch")
            cfg = old["settings"]
            args.start_frame, args.frames = old["start_frame"], old["frames"]
        result = render(source, cache, args.output, cfg, args.recipe_number, args.start_frame, args.frames)
        from cine.qa import validate
        qa = validate(source, args.output, args.start_frame, args.frames)
        if old is not None:
            qa["exact_replay_bytes"] = result["output_sha256"] == old["output_sha256"]
            qa["pass"] = qa["pass"] and qa["exact_replay_bytes"]
        write_json(args.output.with_suffix(".qa.json"), qa)
        if not qa["pass"]:
            raise RuntimeError("Single-output technical validation failed")


if __name__ == "__main__":
    main()
