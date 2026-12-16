"""SAM 2 coherent environment objects, reusable layered scene reconstruction.

AMG prompts come from observed non-actor pixels. No hand drawn scene masks.
Actor alpha remains the recurrent RVM result. SAM 2 does not redraw the actor.
"""
import hashlib
import json
import time
from pathlib import Path
import cv2
import numpy as np
from .analyze import session
from .common import sha256, write_json, directory_lock


def fill_holes(binary):
    pad = np.pad(binary.astype(np.uint8), 1)
    flood = pad.copy()
    cv2.floodFill(flood, None, (0, 0), 1)
    return np.maximum(pad, 1-flood)[1:-1, 1:-1]


def lama_fill(model, bgr, mask):
    h, w = bgr.shape[:2]
    rgb = cv2.cvtColor(cv2.resize(bgr, (512, 512), interpolation=cv2.INTER_AREA), cv2.COLOR_BGR2RGB)
    x = rgb.astype(np.float32).transpose(2, 0, 1)[None] / 255
    m = (cv2.resize(mask.astype(np.uint8), (512, 512), interpolation=cv2.INTER_NEAREST) > 0).astype(np.float32)[None, None]
    out = model.run(None, {"image": x, "mask": m})[0][0].transpose(1, 2, 0)
    out = cv2.cvtColor(cv2.resize(out, (w, h), interpolation=cv2.INTER_CUBIC), cv2.COLOR_RGB2BGR)
    # Learned reconstruction is confined to requested ENVIRONMENT regions.
    return np.clip(np.where(mask[:, :, None] > 0, out, bgr), 0, 255).astype(np.uint8)


def camera_check(source, cache):
    """Existing OpenCV LK/RANSAC, using only source-bound background points."""
    meta = json.loads((cache / "analysis.json").read_text())
    cap = cv2.VideoCapture(str(source))
    _, first = cap.read()
    gray = cv2.cvtColor(first, cv2.COLOR_BGR2GRAY)
    alpha = cv2.imread(str(cache / "alpha/000000.png"), -1) / 65535
    safe = cv2.erode((alpha < .01).astype(np.uint8)*255, np.ones((11, 11), np.uint8))
    pts = cv2.goodFeaturesToTrack(gray, maxCorners=300, qualityLevel=.02, minDistance=15, mask=safe)
    observations = []
    if pts is not None:
        for i in sorted({meta["frames"]//2, meta["frames"]-1}):
            cap.set(cv2.CAP_PROP_POS_FRAMES, i)
            ok, frame = cap.read()
            if not ok:
                continue
            g = cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY)
            new, status, error = cv2.calcOpticalFlowPyrLK(gray, g, pts, None,
                winSize=(31, 31), maxLevel=4)
            current_a = cv2.imread(str(cache / "alpha" / f"{i:06d}.png"), -1) / 65535
            keep = (status[:, 0] == 1) & (error[:, 0] < 18)
            xy = np.rint(new[:, 0]).astype(int)
            keep &= (xy[:, 0] >= 0) & (xy[:, 0] < gray.shape[1]) & (xy[:, 1] >= 0) & (xy[:, 1] < gray.shape[0])
            valid = np.where(keep)[0]
            valid = [j for j in valid if current_a[xy[j, 1], xy[j, 0]] < .01]
            if len(valid) < 12:
                observations.append(dict(frame=i, status="UNOBSERVED", matches=len(valid)))
                continue
            matrix, inliers = cv2.estimateAffinePartial2D(pts[valid], new[valid], method=cv2.RANSAC, ransacReprojThreshold=1.5)
            if matrix is None:
                continue
            displacement = float(np.linalg.norm(matrix[:, 2]))
            scale = float(np.linalg.norm(matrix[:, 0]))
            observations.append(dict(frame=i, status="MEASURED", translation_px=displacement,
                scale=scale, inliers=int(inliers.sum()), matches=len(valid)))
    cap.release()
    measured = [o for o in observations if o["status"] == "MEASURED"]
    moving = any(o["inliers"] >= 12 and (o["translation_px"] > meta["width"]*.06 or abs(o["scale"]-1) > .06) for o in measured)
    return dict(status="MOVING_CAMERA_UNSUPPORTED" if moving else ("STATIC_CAMERA_PASS" if measured else "UNOBSERVED"),
        method="OpenCV sparse LK + RANSAC on observed non-actor background", observations=observations)


def register_background(source, cache, out, stride=10):
    """Small existing camera moves are registered; acting frames stay untouched."""
    meta = json.loads((cache / "analysis.json").read_text())
    cap = cv2.VideoCapture(str(source))
    _, first = cap.read()
    gray = cv2.cvtColor(first, cv2.COLOR_BGR2GRAY)
    a0 = cv2.imread(str(cache / "alpha/000000.png"), -1) / 65535
    safe = cv2.erode((a0 < .01).astype(np.uint8)*255, np.ones((11, 11), np.uint8))
    pts = cv2.goodFeaturesToTrack(gray, maxCorners=300, qualityLevel=.02, minDistance=15, mask=safe)
    if pts is None:
        raise ValueError("Background registration lacks observed scene features")
    keys = {0: np.array([[1, 0, 0], [0, 1, 0]], np.float32)}
    for i in range(1, meta["frames"]):
        ok, frame = cap.read()
        if not ok:
            raise RuntimeError("Registration decode incomplete")
        if i % stride and i != meta["frames"]-1:
            continue
        g = cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY)
        new, status, error = cv2.calcOpticalFlowPyrLK(gray, g, pts, None, winSize=(31, 31), maxLevel=4)
        ac = cv2.imread(str(cache / "alpha" / f"{i:06d}.png"), -1) / 65535
        xy = np.rint(new[:, 0]).astype(int)
        keep = (status[:, 0] == 1) & (error[:, 0] < 18)
        keep &= (xy[:, 0] >= 0) & (xy[:, 0] < gray.shape[1]) & (xy[:, 1] >= 0) & (xy[:, 1] < gray.shape[0])
        ids = [j for j in np.where(keep)[0] if ac[xy[j, 1], xy[j, 0]] < .01]
        if len(ids) < 12:
            raise ValueError(f"Background registration lost scene at F{i}; no silent identity fallback")
        matrix, inliers = cv2.estimateAffinePartial2D(pts[ids], new[ids], method=cv2.RANSAC, ransacReprojThreshold=1.5)
        if matrix is None or inliers.sum() < 12:
            raise ValueError(f"Background registration uncertain at F{i}")
        keys[i] = matrix.astype(np.float32)
    cap.release()
    indices = sorted(keys)
    matrices = np.empty((meta["frames"], 2, 3), np.float32)
    for row in range(2):
        for col in range(3):
            matrices[:, row, col] = np.interp(np.arange(meta["frames"]), indices, [keys[i][row, col] for i in indices])
    np.save(out / "camera_transforms.npy", matrices)
    # Recompute a reference-coordinate temporal mosaic, rather than averaging
    # camera-shifted structures. Original acting is excluded from every sample.
    w, h = meta["width"]//2, meta["height"]//2
    total, weight = np.zeros((h, w, 3), np.float64), np.zeros((h, w), np.float64)
    cap = cv2.VideoCapture(str(source))
    for i in range(meta["frames"]):
        ok, frame = cap.read()
        if not ok:
            raise RuntimeError("Registered mosaic decode incomplete")
        if i % stride and i != meta["frames"]-1:
            continue
        a = cv2.imread(str(cache / "alpha" / f"{i:06d}.png"), -1) / 65535
        observed = cv2.erode((a < .01).astype(np.uint8), np.ones((13, 13), np.uint8))
        inv = cv2.invertAffineTransform(matrices[i])
        registered = cv2.warpAffine(frame, inv, (meta["width"], meta["height"]), flags=cv2.INTER_LINEAR)
        observed = cv2.warpAffine(observed, inv, (meta["width"], meta["height"]), flags=cv2.INTER_NEAREST)
        image = cv2.resize(registered, (w, h), interpolation=cv2.INTER_AREA)
        observed = cv2.resize(observed, (w, h), interpolation=cv2.INTER_NEAREST)
        total += image * observed[:, :, None]
        weight += observed
    cap.release()
    cv2.imwrite(str(out / "observed.png"), np.rint(total/np.maximum(weight[:, :, None], 1)).astype(np.uint8))
    cv2.imwrite(str(out / "coverage.png"), (weight > 0).astype(np.uint8)*255)
    return matrices


@directory_lock
def prepare_scene(source, cache, models, threads=4):
    import torch
    from sam2.build_sam import build_sam2
    from sam2.automatic_mask_generator import SAM2AutomaticMaskGenerator
    source, cache, models = Path(source), Path(cache), Path(models)
    cv2.setNumThreads(2)
    torch.set_num_threads(threads)
    settings = dict(version=3, actor_cache=json.loads((cache / "analysis.json").read_text())["cache_identity"],
        sam2_sha256=sha256(models / "sam2.1_hiera_tiny.pt"),
        lama_sha256=sha256(models / "lama_fp32.onnx"),
        grid_stride=70, actor_overlap_max=.08, object_depth_min=.5)
    identity = hashlib.sha256(json.dumps(settings, sort_keys=True).encode()).hexdigest()
    out = cache / ("scene_"+identity[:12])
    out.mkdir(exist_ok=True)
    manifest = out / "scene.json"
    required = ["plate.png", "far_plate.png", "middle_plate.png", "middle_mask.png", "near_mask.png", "camera_transforms.npy"]
    if manifest.exists() and json.loads(manifest.read_text()).get("complete") and all((out / x).exists() for x in required):
        return out
    movement = camera_check(source, cache)
    write_json(out / "camera_check.json", movement)
    if movement["status"] == "MOVING_CAMERA_UNSUPPORTED":
        raise ValueError("Moving-camera footage needs stabilization before this R1 scene engine; source is preserved.")
    register_background(source, cache, out)
    cap = cv2.VideoCapture(str(source))
    ok, frame = cap.read()
    cap.release()
    if not ok:
        raise RuntimeError("Cannot read scene reference")
    h, w = frame.shape[:2]
    alpha = cv2.imread(str(cache / "alpha/000000.png"), -1) / 65535
    depth = cv2.resize(np.load(cache / "environment_depth.npy"), (w, h))
    safe = cv2.erode((alpha < .01).astype(np.uint8), np.ones((9, 9), np.uint8))
    stride = max(30, round(w * 70 / 1080))
    points = np.array([(x, y) for y in np.arange(stride//2, h, stride)
        for x in np.arange(stride//2, w, stride) if safe[int(y), int(x)]], np.float32)
    if len(points) == 0:
        raise ValueError("No observed background available for layer analysis")
    points /= np.array([w, h], np.float32)
    model = build_sam2("configs/sam2.1/sam2.1_hiera_t.yaml",
        str(models / "sam2.1_hiera_tiny.pt"), device="cpu", apply_postprocessing=False)
    generator = SAM2AutomaticMaskGenerator(model, points_per_side=None,
        point_grids=[points], points_per_batch=8, pred_iou_thresh=.7,
        stability_score_thresh=.90, box_nms_thresh=.65)
    started = time.monotonic()
    with torch.inference_mode():
        masks = generator.generate(cv2.cvtColor(frame, cv2.COLOR_BGR2RGB))
    print(f"SCENE SAM2 masks={len(masks)} points={len(points)} elapsed={time.monotonic()-started:.1f}s", flush=True)
    del generator, model
    near = np.zeros((h, w), np.uint8)
    middle = np.zeros((h, w), np.uint8)
    occupied = np.zeros((h, w), bool)
    objects = []
    candidates = []
    for i, obj in enumerate(masks):
        mask = obj["segmentation"]
        area = int(mask.sum())
        overlap = float((mask * (alpha > .5)).sum() / max(area, 1))
        dep = float(np.median(depth[mask]))
        if area > h*w*.001 and overlap < .08 and dep > .5:
            candidates.append((i, obj, dep, overlap))
    # Whole objects before contained fragments; no coarse depth slicing of flags,
    # chair finials, posts or lettering.
    for i, obj, dep, overlap in sorted(candidates, key=lambda x: -x[1]["area"]):
        raw = obj["segmentation"]
        if (raw & occupied).sum() / max(raw.sum(), 1) > .65:
            continue
        mask = fill_holes(raw)
        mask[alpha > .5] = 0
        occupied |= mask.astype(bool)
        plane = "foreground" if dep >= .85 else "middle"
        if plane == "foreground":
            near = np.maximum(near, mask)
        middle = np.maximum(middle, mask)
        objects.append(dict(index=i, area=int(mask.sum()), bbox=obj["bbox"],
            predicted_iou=float(obj["predicted_iou"]), depth=dep,
            actor_overlap=overlap, plane=plane))
        cv2.imwrite(str(out / f"object_{i:03d}.png"), mask*255)
    # Learned object removal is done while the surrounding original is available.
    # Its outputs enter environment plates only, never the actor image layer.
    lama = session(models / "lama_fp32.onnx", threads)
    removal = cv2.dilate(middle, np.ones((13, 13), np.uint8))
    no_props = lama_fill(lama, frame, removal)
    # Preserve observed temporal background, substituting object-free backplate
    # only under the removed props. Reconstruct the never-seen actor hole using
    # deterministic Navier-Stokes fill. Removed chairs cannot seed ghost finials.
    temporal = cv2.resize(cv2.imread(str(out / "observed.png")), (w, h), interpolation=cv2.INTER_CUBIC)
    known = cv2.resize(cv2.imread(str(out / "coverage.png"), 0), (w, h), interpolation=cv2.INTER_NEAREST) > 0
    temporal[removal > 0] = no_props[removal > 0]
    known[removal > 0] = True
    # Low-res reconstruction is hidden by the original actor except bounded
    # disocclusion strips. It is an estimate, never recovered ground truth.
    small = cv2.resize(temporal, (w//2, h//2), interpolation=cv2.INTER_AREA)
    missing = cv2.resize((~known).astype(np.uint8), (w//2, h//2), interpolation=cv2.INTER_NEAREST)
    far = cv2.inpaint(small, missing, 6, cv2.INPAINT_NS)
    far = cv2.resize(far, (w, h), interpolation=cv2.INTER_CUBIC)
    # Original near-object textures stay in the source. Reconstruct only the
    # background immediately behind each moving layer.
    original_plate = cv2.resize(cv2.imread(str(cache / "plate_reconstructed.png")), (w, h), interpolation=cv2.INTER_CUBIC)
    original_plate[known & (removal == 0)] = temporal[known & (removal == 0)]
    mid = far.copy()
    mid[middle > 0] = original_plate[middle > 0]
    mid[near > 0] = far[near > 0]
    cv2.imwrite(str(out / "plate.png"), original_plate)
    cv2.imwrite(str(out / "far_plate.png"), far)
    cv2.imwrite(str(out / "middle_plate.png"), mid)
    cv2.imwrite(str(out / "middle_mask.png"), middle*255)
    cv2.imwrite(str(out / "near_mask.png"), near*255)
    cv2.imwrite(str(out / "props_removed_reference.png"), no_props)
    write_json(manifest, dict(schema="GS-Cinematic-Scene-1", identity=identity,
        settings=settings, complete=True, camera=movement, objects=objects,
        elapsed_seconds=time.monotonic()-started,
        reconstruction="SAM2 coherent objects + LaMa prop backplate + temporal mosaic + OpenCV NS disocclusion fill",
        limits=["Never-observed environment is estimated.",
            "Reference-object masks assume a static environment; moving props require tracked masks.",
            "No independently occluding in-front prop is asserted for this source."]))
    return out
