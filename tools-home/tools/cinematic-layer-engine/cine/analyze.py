"""Existing RVM recurrent matting + Depth Anything V2; CPU ONNX runtime.

Cache identity includes source, both models and analysis settings. A completed
cache is immutable. Interrupted runs can recover from the last recurrent state.
"""
import json
import time
from pathlib import Path
import cv2
import numpy as np
import onnxruntime as ort
from .common import sha256, write_json, probe, directory_lock


def session(path, threads):
    opts = ort.SessionOptions()
    opts.intra_op_num_threads = threads
    opts.inter_op_num_threads = 1
    return ort.InferenceSession(str(path), opts, providers=["CPUExecutionProvider"])


def estimate_depth(model, bgr, size=392):
    h, w = bgr.shape[:2]
    scale = size / min(h, w)
    nw = max(14, round(w * scale / 14) * 14)
    nh = max(14, round(h * scale / 14) * 14)
    rgb = cv2.cvtColor(cv2.resize(bgr, (nw, nh), interpolation=cv2.INTER_CUBIC), cv2.COLOR_BGR2RGB)
    x = rgb.astype(np.float32) / 255
    x = (x - np.array([.485, .456, .406], np.float32)) / np.array([.229, .224, .225], np.float32)
    y = model.run(None, {"pixel_values": x.transpose(2, 0, 1)[None]})[0][0]
    return cv2.resize(y, (w // 2, h // 2), interpolation=cv2.INTER_CUBIC)


@directory_lock
def analyze(source, root, models, threads=4, ratio=.25, depth_stride=25,
            depth_size=392, max_frames=None):
    source, root, models = Path(source), Path(root), Path(models)
    cv2.setNumThreads(2)
    source_hash = sha256(source)
    model_hashes = {n: sha256(models / n) for n in [
        "rvm_mobilenetv3_fp32.onnx", "depth_anything_v2_small_int8.onnx"]}
    settings = dict(schema="GS-Cinematic-Analysis-1", version=1,
                    downsample_ratio=ratio, depth_stride=depth_stride,
                    depth_size=depth_size, max_frames=max_frames,
                    models=model_hashes, source_sha256=source_hash)
    import hashlib
    identity = hashlib.sha256(json.dumps(settings, sort_keys=True).encode()).hexdigest()
    cache = root / (source_hash[:16] + "_" + identity[:12])
    cache.mkdir(parents=True, exist_ok=True)
    manifest_path = cache / "analysis.json"
    if manifest_path.exists():
        old = json.loads(manifest_path.read_text())
        required = ["plate_reconstructed.png", "plate_coverage.png", "environment_depth.npy", "reconstruction.json"]
        if old.get("complete") and all((cache / p).is_file() for p in required):
            print("CACHE_HIT", cache, flush=True)
            return cache
    for sub in ["alpha", "depth", "diagnostics"]:
        (cache / sub).mkdir(exist_ok=True)
    rvm = session(models / "rvm_mobilenetv3_fp32.onnx", threads)
    depth = session(models / "depth_anything_v2_small_int8.onnx", threads)
    cap = cv2.VideoCapture(str(source))
    fps = cap.get(cv2.CAP_PROP_FPS)
    n = int(cap.get(cv2.CAP_PROP_FRAME_COUNT))
    if max_frames is not None:
        n = min(n, max_frames)
    w, h = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH)), int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT))
    rec = [np.zeros((1, 1, 1, 1), np.float32) for _ in range(4)]
    start_frame = 0
    checkpoint = cache / "recurrent_state.npz"
    if checkpoint.exists():
        old = np.load(checkpoint)
        start_frame = int(old["next_frame"])
        rec = [old[f"r{i}"] for i in range(4)]
        cap.set(cv2.CAP_PROP_POS_FRAMES, start_frame)
    started = time.monotonic()
    write_json(manifest_path, {**settings, "cache_identity": identity,
        "source": str(source.resolve()), "fps": fps, "width": w,
        "height": h, "frames": n, "complete": False})
    for i in range(start_frame, n):
        ok, bgr = cap.read()
        if not ok:
            raise RuntimeError(f"Decode stopped at frame {i}, expected {n}")
        x = cv2.cvtColor(bgr, cv2.COLOR_BGR2RGB).transpose(2, 0, 1)[None].astype(np.float32) / 255
        _, alpha, *rec = rvm.run(None, {"src": x,
            **{f"r{j+1}i": v for j, v in enumerate(rec)},
            "downsample_ratio": np.array([ratio], np.float32)})
        a = np.clip(alpha[0, 0], 0, 1)
        cv2.imwrite(str(cache / "alpha" / f"{i:06d}.png"), np.rint(a * 65535).astype(np.uint16))
        if i % depth_stride == 0 or i == n - 1:
            d = estimate_depth(depth, bgr, depth_size)
            np.save(cache / "depth" / f"{i:06d}.npy", d.astype(np.float32))
        if i % 25 == 0 or i == n - 1:
            np.savez_compressed(checkpoint, next_frame=i+1, **{f"r{j}": v for j, v in enumerate(rec)})
            print(f"ANALYZE {i+1}/{n} elapsed={time.monotonic()-started:.1f}s", flush=True)
        if i in [0, 100, 375, n-1]:
            matte = bgr.astype(np.float32) * a[:, :, None] + np.array([65, 28, 65]) * (1-a[:, :, None])
            cv2.imwrite(str(cache / "diagnostics" / f"matte_{i:06d}.jpg"), matte.astype(np.uint8))
    cap.release()
    manifest = json.loads(manifest_path.read_text())
    manifest.update(complete=False, elapsed_seconds=time.monotonic()-started,
                    recurrent_states_preserved=True,
                    actor_geometry="rigid image layer; no per-pixel depth warp")
    write_json(manifest_path, manifest)
    build_plate(source, cache)
    manifest["complete"] = True
    write_json(manifest_path, manifest)
    return cache


def build_plate(source, cache):
    """Temporal background mosaic, then OpenCV Telea for never-visible pixels.

    This reconstructs the environment only. It never synthesizes subject pixels.
    Coverage is saved, allowing a renderer to measure exposed unknown regions.
    """
    meta = json.loads((cache / "analysis.json").read_text())
    w, h = meta["width"] // 2, meta["height"] // 2
    cap = cv2.VideoCapture(str(source))
    total = np.zeros((h, w, 3), np.float64)
    weight = np.zeros((h, w), np.float64)
    depth_total, depth_weight = np.zeros((h, w), np.float64), np.zeros((h, w), np.float64)
    kernel = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (13, 13))
    for i in range(meta["frames"]):
        ok, f = cap.read()
        if not ok:
            raise RuntimeError("Background decode incomplete")
        if i % 10 and i != meta["frames"]-1:
            continue
        a = cv2.imread(str(cache / "alpha" / f"{i:06d}.png"), -1).astype(np.float32) / 65535
        a = cv2.resize(a, (w, h), interpolation=cv2.INTER_AREA)
        safe = cv2.dilate((a > .01).astype(np.uint8), kernel) == 0
        small = cv2.resize(f, (w, h), interpolation=cv2.INTER_AREA)
        total += small * safe[:, :, None]
        weight += safe
    cap.release()
    for dp in sorted((cache / "depth").glob("*.npy")):
        i = int(dp.stem)
        d = np.load(dp)
        a = cv2.imread(str(cache / "alpha" / f"{i:06d}.png"), -1).astype(np.float32) / 65535
        a = cv2.resize(a, (w, h), interpolation=cv2.INTER_AREA)
        safe = a < .01
        depth_total += d * safe
        depth_weight += safe
    known = weight > 0
    plate = np.rint(total / np.maximum(weight[:, :, None], 1)).astype(np.uint8)
    unknown = (~known).astype(np.uint8) * 255
    cv2.imwrite(str(cache / "plate_observed.png"), plate)
    cv2.imwrite(str(cache / "plate_coverage.png"), known.astype(np.uint8)*255)
    # Telea is an established deterministic reconstruction baseline. Full hidden
    # scene content is unknowable; review only claims the actually revealed strip.
    plate = cv2.inpaint(plate, unknown, 5, cv2.INPAINT_TELEA)
    cv2.imwrite(str(cache / "plate_reconstructed.png"), plate)
    avgdepth = (depth_total / np.maximum(depth_weight, 1)).astype(np.float32)
    visible = depth_weight > 0
    if not visible.any():
        raise RuntimeError("No usable environmental depth")
    lo, hi = np.percentile(avgdepth[visible], [2, 98])
    dn = np.clip((avgdepth-lo) / max(float(hi-lo), .0001), 0, 1).astype(np.float32)
    dn = cv2.inpaint(dn, (~visible).astype(np.uint8), 5, cv2.INPAINT_NS)
    dn = np.clip(dn, 0, 1)
    np.save(cache / "environment_depth.npy", dn)
    cv2.imwrite(str(cache / "diagnostics/depth_environment.jpg"), cv2.applyColorMap(np.uint8(dn*255), cv2.COLORMAP_TURBO))
    write_json(cache / "reconstruction.json", dict(method="temporal observed-background mosaic + OpenCV Telea",
        observed_fraction=float(known.mean()), generated_actor_pixels=0,
        static_camera_assumption=True, limits="Never-observed environment is an estimated fill; not recovered scene truth."))
