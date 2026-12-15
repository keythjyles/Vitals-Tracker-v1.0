"""Automated technical checks. These do not claim artistic acceptance."""
import hashlib
import json
import subprocess
from pathlib import Path
import numpy as np
from .common import probe, sha256


def stream_hash(path):
    data = subprocess.check_output(["ffmpeg", "-v", "error", "-i", str(path),
        "-map", "0:a:0", "-c:a", "copy", "-f", "adts", "pipe:1"])
    return hashlib.sha256(data).hexdigest()


def pcm(path, start=0, duration=None):
    cmd = ["ffmpeg", "-v", "error", "-i", str(path), "-vn"]
    if start or duration:
        filt = f"atrim=start={start}"
        if duration is not None:
            filt += f":end={start+duration}"
        cmd += ["-af", filt+",asetpts=PTS-STARTPTS"]
    cmd += ["-ac", "1", "-ar", "8000", "-f", "f32le", "pipe:1"]
    return np.frombuffer(subprocess.check_output(cmd), np.float32)


def audio_alignment(source, output, start, seconds):
    ref, out = pcm(source, start, seconds), pcm(output, 0, seconds)
    n = min(len(ref), len(out))
    ref, out = ref[:n].astype(np.float64), out[:n].astype(np.float64)
    corr = float(np.dot(ref, out) / max(np.linalg.norm(ref)*np.linalg.norm(out), 1e-20))
    scores = []
    for lag in range(-32, 33):
        a, b = (ref[-lag:], out[:n+lag]) if lag < 0 else (ref[:n-lag], out[lag:])
        scores.append(float(np.dot(a, b) / max(np.linalg.norm(a)*np.linalg.norm(b), 1e-20)))
    best = int(np.argmax(scores))-32
    return dict(correlation=corr, lag_samples_at_8000hz=best,
        lag_ms=best/8, pass_threshold="correlation>=0.995 and absolute lag<=1ms",
        passed=corr >= .995 and abs(best) <= 8)


def validate(source, output, start_frame=0, frames=None):
    source, output = Path(source), Path(output)
    sm, om = probe(source), probe(output)
    sv = next(x for x in sm["streams"] if x["codec_type"] == "video")
    ov = next(x for x in om["streams"] if x["codec_type"] == "video")
    sn, sd = map(int, sv["r_frame_rate"].split("/"))
    fps = sn/sd
    expected = min(frames or int(sv["nb_frames"]), int(sv["nb_frames"])-start_frame)
    checks = dict(resolution=ov["width"] == sv["width"] and ov["height"] == sv["height"],
        source_frame_rate=ov["r_frame_rate"] == sv["r_frame_rate"],
        frame_count=int(ov["nb_frames"]) == expected,
        duration=abs(float(ov["duration"])-expected/fps) < .0001,
        h264=ov["codec_name"] == "h264", pixel_format=ov["pix_fmt"] == "yuv420p")
    decode = subprocess.run(["ffmpeg", "-v", "error", "-i", str(output), "-f", "null", "-"], capture_output=True)
    checks["complete_clean_decode"] = decode.returncode == 0 and not decode.stderr.strip()
    audio = None
    if any(x["codec_type"] == "audio" for x in sm["streams"]):
        if not any(x["codec_type"] == "audio" for x in om["streams"]):
            checks["audio"] = False
        elif start_frame == 0 and expected == int(sv["nb_frames"]):
            a, b = stream_hash(source), stream_hash(output)
            audio = dict(mode="AAC original packet copy", source_sha256=a, output_sha256=b, identical=a == b)
            checks["audio"] = a == b
        else:
            audio = audio_alignment(source, output, start_frame/fps, expected/fps)
            checks["audio"] = audio["passed"]
    trace_path = output.with_suffix(".trace.json")
    parallax = None
    if trace_path.exists():
        trace = json.loads(trace_path.read_text())
        last = trace[-1]["layer_x_px"]
        if "foreground" in last:
            recipe_path=output.with_suffix('.recipe.json')
            settings=json.loads(recipe_path.read_text()).get('settings',{}) if recipe_path.exists() else {}
            requested=abs(settings.get('travel_px',1)*settings.get('intensity',1))>1e-8
            parallax = dict(final_displacements_px=last,
                foreground_faster=abs(last["foreground"]-last.get("actor", 0)) > abs(last["far"]-last.get("actor", 0)),
                lateral_motion_requested=requested,
                observed_status="renderer trace; independent image review is still required")
            if requested:
                checks["differential_layer_motion"] = parallax["foreground_faster"]
    return dict(schema="GS-Cinematic-Technical-QA-1", output=output.name,
        sha256=sha256(output), bytes=output.stat().st_size, pass_=all(checks.values()),
        **{"pass": all(checks.values())}, checks=checks, audio=audio, parallax=parallax,
        artistic_review="Independent actual-file review required", physical_android="UNOBSERVED")
