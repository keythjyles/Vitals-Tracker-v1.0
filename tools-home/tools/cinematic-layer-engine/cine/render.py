"""Native-resolution layered compositor. Actor uses only a rigid similarity.

Environmental planes are rigid, depth-derived layers with independent travel.
No actor deformation, optical-flow retiming, generative face/body or audio mix.
"""
import copy
import hashlib
import json
import subprocess
import time
from pathlib import Path
import cv2
import numpy as np
from .common import probe, run, sha256, write_json, output_lock


def merge(a, b):
    out = copy.deepcopy(a)
    for k, v in b.items():
        out[k] = merge(out[k], v) if isinstance(v, dict) and isinstance(out.get(k), dict) else copy.deepcopy(v)
    return out


def recipe(presets_path, name, override=None):
    p = json.loads(Path(presets_path).read_text())
    cfg = copy.deepcopy(p["defaults"])
    for part in name.split("+"):
        cfg = merge(cfg, p["presets"][part])
    return merge(cfg, override or {})


def ease(x, curve="smootherstep"):
    x = float(np.clip(x, 0, 1))
    if curve == "linear":
        return x
    if curve == "smoothstep":
        return x*x*(3-2*x)
    return x*x*x*(x*(x*6-15)+10)


def motion(cfg, index, frames, source_frame, fps):
    u = index / max(1, frames-1)
    p = ease(u * cfg.get("speed", 1) / cfg.get("settle_at", 1), cfg["acceleration"])
    # Cues bind integer SOURCE frames, with explicitly specified transitions.
    # A cue affects only its named numeric parameters after that exact frame.
    state = copy.deepcopy(cfg)
    for cue in sorted(cfg.get("emotional_cues", []), key=lambda x: x["frame"]):
        if source_frame < cue["frame"]:
            continue
        transition = cue.get("transition_frames", 1)
        amount = 1.0 if transition <= 0 else ease((source_frame-cue["frame"]) / transition)
        for k, value in cue.get("parameters", {}).items():
            fields = k.split(".")
            target = state
            for field in fields[:-1]:
                target = target[field]
            last = fields[-1]
            if last not in target or not isinstance(target[last], (int, float)):
                raise ValueError(f"Cue parameter must be an existing scalar: {k}")
            target[last] += (value-target[last]) * amount
    strength = state["intensity"]
    travel = state["direction"] * state["travel_px"] * strength * p
    scale = state.get("base_scale", 1) + state["push"] * strength * p
    if scale <= 0:
        raise ValueError("Scale must stay positive")
    composition = np.asarray(state["composition_px"], np.float32) * p * strength
    return state, p, travel, scale, composition


def affine(w, h, scale, dx, dy, anchor):
    ax, ay = anchor[0] * w, anchor[1] * h
    return np.array([[scale, 0, (1-scale)*ax+dx], [0, scale, (1-scale)*ay+dy]], np.float32)


def warp(image, matrix, w, h, border=cv2.BORDER_REFLECT_101):
    return cv2.warpAffine(image, matrix, (w, h), flags=cv2.INTER_CUBIC, borderMode=border)


def feather(mask, sigma=1.2):
    return np.clip(cv2.GaussianBlur(mask.astype(np.float32), (0, 0), sigma), 0, 1)


def planes(cache, w, h, scene=None):
    if scene is not None:
        manifest = json.loads((scene / "scene.json").read_text())
        if not manifest.get("complete"):
            raise ValueError("Scene incomplete")
        m = feather(cv2.imread(str(scene / "middle_mask.png"), 0) / 255, 1.0)
        n = feather(cv2.imread(str(scene / "near_mask.png"), 0) / 255, 1.0)
        return tuple(cv2.imread(str(scene / f)).astype(np.float32) for f in ["plate.png", "far_plate.png", "middle_plate.png"]) + (m, n)
    plate_small = cv2.imread(str(cache / "plate_reconstructed.png"))
    depth = np.load(cache / "environment_depth.npy")
    visible = cv2.imread(str(cache / "plate_coverage.png"), 0) > 0
    # Stable shot-level depth thresholds. They do not pulsate frame by frame.
    vals = depth[visible]
    t1, t2 = np.percentile(vals, [40, 82])
    middle = (depth >= t1).astype(np.uint8)
    near = (depth >= t2).astype(np.uint8)
    k = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (5, 5))
    middle = cv2.morphologyEx(middle, cv2.MORPH_CLOSE, k)
    near = cv2.morphologyEx(near, cv2.MORPH_OPEN, k)
    # Remove foreground from lower planes, supplying actual separate backplates.
    far = cv2.inpaint(plate_small, middle*255, 5, cv2.INPAINT_TELEA)
    mid = cv2.inpaint(plate_small, near*255, 5, cv2.INPAINT_TELEA)
    size = (w, h)
    m = feather(cv2.resize(middle.astype(np.float32), size, interpolation=cv2.INTER_LINEAR))
    n = feather(cv2.resize(near.astype(np.float32), size, interpolation=cv2.INTER_LINEAR))
    debug = np.zeros((h, w, 3), np.uint8)
    debug[:] = [160, 80, 30]
    debug[m > .5] = [50, 170, 80]
    debug[n > .5] = [40, 100, 220]
    cv2.imwrite(str(cache / "diagnostics/environment_planes.png"), debug)
    return (cv2.resize(plate_small, size, interpolation=cv2.INTER_CUBIC).astype(np.float32),
            cv2.resize(far, size, interpolation=cv2.INTER_CUBIC).astype(np.float32),
            cv2.resize(mid, size, interpolation=cv2.INTER_CUBIC).astype(np.float32), m, n)


def blur(image, sigma):
    return cv2.GaussianBlur(image, (0, 0), sigma) if sigma >= .15 else image


@output_lock
def render(source, cache, output, cfg, recipe_number, start_frame=0,
           frames=None, label=None, crf=17, preview_width=None, timeline_frames=None,
           progress_callback=None):
    source, cache, output = Path(source), Path(cache), Path(output)
    if output.exists() or output.with_suffix(".recipe.json").exists():
        raise FileExistsError(f"Immutable output exists: {output}")
    meta = json.loads((cache / "analysis.json").read_text())
    if not meta.get("complete") or sha256(source) != meta["source_sha256"]:
        raise ValueError("Incomplete cache or source identity mismatch")
    inventory = {}
    for sub in ["alpha", "depth"]:
        for asset in sorted((cache / sub).iterdir()):
            if asset.is_file():
                inventory[f"{sub}/{asset.name}"] = sha256(asset)
    if len(list((cache / "alpha").glob("*.png"))) != meta["frames"]:
        raise ValueError("Incomplete actor matte cache")
    analysis_digest = hashlib.sha256(json.dumps(inventory, sort_keys=True).encode()).hexdigest()
    if cfg.get("analysis_data_sha256") and cfg["analysis_data_sha256"] != analysis_digest:
        raise ValueError("Exact analysis data changed")
    w, h, fps = meta["width"], meta["height"], meta["fps"]
    native_w, native_h = w, h
    preview_ratio = 1.0
    if preview_width is not None:
        if not 180 <= preview_width <= min(720, native_w):
            raise ValueError("Preview width outside supported reduced-resolution range")
        w = int(preview_width) // 2 * 2
        h = round(native_h * w / native_w / 2) * 2
        preview_ratio = w / native_w
        cfg = copy.deepcopy(cfg)
        for key in ["travel_px", "vertical_px"]:
            cfg[key] *= preview_ratio
        cfg["composition_px"] = [v*preview_ratio for v in cfg["composition_px"]]
        for key in cfg["focus"]:
            cfg["focus"][key] *= preview_ratio
        for cue in cfg.get("emotional_cues", []):
            for key in list(cue.get("parameters", {})):
                if key in ["travel_px", "vertical_px"] or key.startswith("focus."):
                    cue["parameters"][key] *= preview_ratio
    count = min(frames or meta["frames"], meta["frames"]-start_frame)
    if start_frame < 0 or count <= 0 or w % 2 or h % 2:
        raise ValueError("Invalid source window or H264 dimensions")
    output.parent.mkdir(parents=True, exist_ok=True)
    cv2.setNumThreads(2)
    cap = cv2.VideoCapture(str(source))
    cap.set(cv2.CAP_PROP_POS_FRAMES, start_frame)
    scene = None
    scene_binding = None
    if cfg["mode"] == "layered":
        if cfg.get("scene_identity"):
            for candidate in cache.glob("scene_*"):
                mp = candidate / "scene.json"
                if mp.exists() and json.loads(mp.read_text()).get("identity") == cfg["scene_identity"]:
                    scene = candidate
                    break
            if scene is None:
                raise ValueError("Exact recipe scene is unavailable; refusing a different current scene")
        elif (cache / "current_scene.txt").exists():
            scene = Path((cache / "current_scene.txt").read_text().strip())
        if scene is not None:
            assets = {p.name: sha256(p) for p in sorted(scene.iterdir()) if p.is_file()}
            if cfg.get("scene_assets") and cfg["scene_assets"] != assets:
                raise ValueError("Exact scene asset hashes changed")
            scene_binding = dict(identity=json.loads((scene / "scene.json").read_text())["identity"], assets=assets)
    pplate = planes(cache, w, h, scene) if cfg["mode"] == "layered" else None
    if preview_width is not None and pplate is not None:
        pplate = tuple(cv2.resize(im, (w, h), interpolation=cv2.INTER_AREA) for im in pplate)
    registration = None
    if scene is not None:
        registration = np.load(scene / "camera_transforms.npy")
        if preview_width is not None:
            registration = registration.copy()
            registration[:, :, 2] *= preview_ratio
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    vignette = np.clip(((xx-w*.5)/(w*.8))**2 + ((yy-h*.4)/(h*.95))**2, 0, 1)
    face_light = np.exp(-((xx-w*.5)/(w*.42))**2 - ((yy-h*.35)/(h*.24))**2)
    pipe_path = output.with_suffix(".picture.pending.mp4")
    cmd = ["ffmpeg", "-v", "error", "-nostdin", "-f", "rawvideo", "-pix_fmt", "bgr24",
           "-s", f"{w}x{h}", "-r", str(fps), "-i", "pipe:0", "-an", "-c:v", "libx264",
           "-preset", "fast", "-crf", str(crf), "-threads", "3", "-vf", "scale=out_color_matrix=bt709:out_range=tv", "-pix_fmt", "yuv420p",
           "-color_primaries", "bt709", "-color_trc", "bt709", "-colorspace", "bt709",
           "-movflags", "+faststart", "-map_metadata", "-1", "-y", str(pipe_path)]
    encoder = subprocess.Popen(cmd, stdin=subprocess.PIPE)
    trace = []
    started = time.monotonic()
    recon_exposed = []
    try:
        for j in range(count):
            sf = start_frame+j
            ok, frame = cap.read()
            if not ok:
                raise RuntimeError(f"Missing source frame {sf}")
            if preview_width is not None:
                frame = cv2.resize(frame, (w, h), interpolation=cv2.INTER_AREA)
            motion_index = sf if timeline_frames is not None else j
            state, p, travel, scale, composition = motion(cfg, motion_index, timeline_frames or count, sf, fps)
            dy = state["vertical_px"] * p * state["intensity"]
            if cfg["mode"] == "control":
                result = frame
                positions = {"whole": 0}
            elif cfg["mode"] == "push":
                result = warp(frame, affine(w, h, scale, 0, 0, state["anchor"]), w, h)
                positions = {"whole": 0}
            else:
                plate, farplate, midplate, middle, near = pplate
                if registration is not None:
                    bm = registration[sf]
                    plate, farplate, midplate = (warp(im, bm, w, h, cv2.BORDER_REPLICATE) for im in [plate, farplate, midplate])
                    middle, near = (np.clip(warp(im, bm, w, h, cv2.BORDER_CONSTANT), 0, 1) for im in [middle, near])
                a = cv2.imread(str(cache / "alpha" / f"{sf:06d}.png"), -1).astype(np.float32) / 65535
                if preview_width is not None:
                    a = cv2.resize(a, (w, h), interpolation=cv2.INTER_AREA)
                # A conservative removal mask eliminates subject ghosts in the
                # environment. Fine actor alpha itself is kept, never dilated.
                remove = cv2.dilate((a > .01).astype(np.uint8), np.ones((max(3, round(13*preview_ratio)),)*2, np.uint8))
                remove = feather(remove, 2.0)
                src = frame.astype(np.float32)
                env = src*(1-remove[:, :, None]) + plate*remove[:, :, None]
                # Removal support is wider than the true composited object alpha:
                # a highlight, blur fringe or tracking residual must not remain
                # in a slower plane as a second finial/post outline.
                remove_middle = feather(cv2.dilate((middle > .01).astype(np.uint8), np.ones((max(3, round(29*preview_ratio)),)*2, np.uint8)), 2.0)
                remove_near = feather(cv2.dilate((near > .01).astype(np.uint8), np.ones((max(3, round(29*preview_ratio)),)*2, np.uint8)), 2.0)
                far = env*(1-remove_middle[:, :, None]) + farplate*remove_middle[:, :, None]
                mid = env*(1-remove_near[:, :, None]) + midplate*remove_near[:, :, None]
                illumination = state["lighting"]
                bg_gain = (2 ** (illumination["background_ev"] * p)) * (1-illumination["vignette"]*p*vignette)
                env *= bg_gain[:, :, None]
                far *= bg_gain[:, :, None]
                mid *= bg_gain[:, :, None]
                focus = state["focus"]
                positions = {k: -travel*v + float(composition[0]) for k, v in state["layer_displacement"].items()}
                my = float(composition[1]) + dy
                # Rigid independent environmental layers; no elastic depth warp.
                # Opaque far plate overscan covers its edge travel; transparent
                # object layers use zero alpha beyond the original, never mirror.
                far_scale = 1 + state.get("environment_overscan", .04) + (scale-1)*.55
                mf = affine(w, h, far_scale, positions["far"], my*.2, state["anchor"])
                mm = affine(w, h, 1+(scale-1)*.8, positions["middle"], my*.5, state["anchor"])
                mn = affine(w, h, 1+(scale-1)*1.25, positions["foreground"], my, state["anchor"])
                result = warp(blur(far, focus["far_blur_px"]*p), mf, w, h)
                ma = np.clip(warp(middle, mm, w, h, cv2.BORDER_CONSTANT), 0, 1)
                na = np.clip(warp(near, mn, w, h, cv2.BORDER_CONSTANT), 0, 1)
                mid_color = warp(blur(mid, focus["middle_blur_px"]*p), mm, w, h, cv2.BORDER_CONSTANT)
                near_color = warp(blur(env, focus["foreground_blur_px"]*p), mn, w, h, cv2.BORDER_CONSTANT)
                result = result*(1-ma[:, :, None]) + mid_color*ma[:, :, None]
                result = result*(1-na[:, :, None]) + near_color*na[:, :, None]
                actor_matrix = affine(w, h, scale, positions["actor"], my, state["anchor"])
                aa = np.clip(warp(a, actor_matrix, w, h, cv2.BORDER_CONSTANT), 0, 1)
                # Only edge colors are unmixed; opaque original actor pixels stay
                # source-exact before the requested light/exposure treatment.
                clean = src.copy()
                edge = (a > .025) & (a < .98)
                clean[edge] = np.clip((src[edge]-(1-a[edge, None])*plate[edge]) / np.maximum(a[edge, None], .10), 0, 255)
                actor_gain = 2 ** (illumination["actor_ev"]*p*face_light)
                clean *= actor_gain[:, :, None]
                # Premultiplied color prevents dark interpolation outlines.
                premul = warp(clean*a[:, :, None], actor_matrix, w, h, cv2.BORDER_CONSTANT)
                result = result*(1-aa[:, :, None]) + premul
                if state.get("foreground_over_actor", False):
                    result = result*(1-na[:, :, None]) + near_color*na[:, :, None]
                result = np.clip(np.rint(result), 0, 255).astype(np.uint8)
            if label:
                cv2.rectangle(result, (0, 0), (w, 78), (15, 15, 15), -1)
                cv2.putText(result, label, (26, 52), cv2.FONT_HERSHEY_SIMPLEX, 1.05, (255, 255, 255), 2, cv2.LINE_AA)
            encoder.stdin.write(np.ascontiguousarray(result).tobytes())
            if progress_callback and (j % 10 == 0 or j == count-1):
                progress_callback(j+1, count)
            trace.append(dict(frame=sf, output_frame=j, progress=p, scale=scale,
                              layer_x_px=positions, composition=composition.tolist()))
            if j % 25 == 0 or j == count-1:
                print(f"RENDER {output.name} {j+1}/{count} elapsed={time.monotonic()-started:.1f}s", flush=True)
    except BaseException:
        encoder.stdin.close()
        encoder.wait()
        raise
    encoder.stdin.close()
    if encoder.wait() != 0:
        raise RuntimeError("Picture encoder failed")
    cap.release()
    muxed = output.with_suffix(".mux.pending.mp4")
    aud = [s for s in probe(source)["streams"] if s["codec_type"] == "audio"]
    mux = ["ffmpeg", "-v", "error", "-nostdin", "-i", str(pipe_path)]
    if aud:
        mux += ["-i", str(source), "-map", "0:v:0", "-map", "1:a:0", "-c:v", "copy"]
        if start_frame == 0 and count == meta["frames"]:
            mux += ["-c:a", "copy"]
            audio_mode = "original AAC packet copy; no audio processing"
        else:
            mux += ["-af", f"atrim=start_sample={round(start_frame/fps*int(aud[0]['sample_rate']))}:end_sample={round((start_frame+count)/fps*int(aud[0]['sample_rate']))},asetpts=PTS-STARTPTS", "-c:a", "aac", "-b:a", "256k"]
            audio_mode = "sample-accurate source audio window; AAC encode, no level/EQ/tempo processing"
    else:
        mux += ["-map", "0:v:0", "-c:v", "copy"]
        audio_mode = "source has no audio"
    mux += ["-t", str(count/fps), "-map_metadata", "-1", "-movflags", "+faststart", "-y", str(muxed)]
    run(mux)
    muxed.replace(output)
    pipe_path.unlink()
    write_json(output.with_suffix(".trace.json"), trace)
    runtime = {p.name: sha256(p) for p in sorted(Path(__file__).parent.glob("*.py")) if p.name != "qa.py"}
    bound_cfg = copy.deepcopy(cfg)
    bound_cfg["analysis_data_sha256"] = analysis_digest
    if scene_binding:
        bound_cfg.update(scene_identity=scene_binding["identity"], scene_assets=scene_binding["assets"])
    recipe_doc = dict(schema="GS-Cinematic-Recipe-1", recipe_number=recipe_number,
        original_name=source.name, original_sha256=meta["source_sha256"], original_bytes=source.stat().st_size,
        parent_name=source.name, parent_sha256=meta["source_sha256"],
        start_frame=start_frame, exclusive_out=start_frame+count, frames=count, fps=fps,
        cache_identity=meta["cache_identity"], settings=bound_cfg, scene=scene_binding,
        analysis_data_sha256=analysis_digest,
        runtime_files=runtime, runtime_sha256=hashlib.sha256(json.dumps(runtime, sort_keys=True).encode()).hexdigest(), audio=audio_mode,
        output_name=output.name, output_sha256=sha256(output), output_bytes=output.stat().st_size,
        output_resolution=[w,h], preview=preview_width is not None,
        elapsed_seconds=time.monotonic()-started, actor_geometry="one rigid image plane; no performance regeneration")
    write_json(output.with_suffix(".recipe.json"), recipe_doc)
    return recipe_doc


def comparison(inputs, output, columns=2):
    """Synchronized 2x2 comparison. Exactly one original soundtrack."""
    output = Path(output)
    if output.exists():
        raise FileExistsError(output)
    labels = ["A  CONTROL", "B  PUSH-IN", "C  PARALLAX", "D  COMBINED"]
    cmd = ["ffmpeg", "-v", "error", "-nostdin"]
    for p in inputs:
        cmd += ["-i", str(p)]
    filters = []
    for i, title in enumerate(labels):
        filters.append(f"[{i}:v]scale=540:960:flags=lanczos,drawbox=x=0:y=0:w=iw:h=48:color=black@0.85:t=fill,drawtext=fontfile=/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf:text='{title}':fontcolor=white:fontsize=23:x=15:y=11[v{i}]")
    filters.append("[v0][v1][v2][v3]xstack=inputs=4:layout=0_0|540_0|0_960|540_960[v]")
    cmd += ["-filter_complex_threads", "2", "-filter_complex", ";".join(filters),
            "-map", "[v]", "-map", "0:a?", "-c:v", "libx264", "-threads", "3", "-preset", "fast", "-crf", "18",
            "-c:a", "copy", "-pix_fmt", "yuv420p", "-map_metadata", "-1", "-movflags", "+faststart", str(output)]
    run(cmd)
    return dict(output_name=output.name, sha256=sha256(output), bytes=output.stat().st_size,
                layout="A upper-left / B upper-right / C lower-left / D lower-right; one shared soundtrack",
                panel_resolution=[540, 960], output_resolution=[1080, 1920])
