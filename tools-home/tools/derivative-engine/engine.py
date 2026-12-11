#!/usr/bin/env python3
"""GS Derivative Engine. Original-only, decoded-frame recipes and private provenance.

Public API: render(source, recipe, outdir, *, source_record=None, scenes=None,
                   narration=None, score=None) -> (Path, dict).
Times in text cues are derivative/output seconds. Scene frame numbers are original
decoded frame indices, zero-based and end-exclusive. Speed curves are sampled
piecewise at <= 0.5 source seconds; the SAME map drives picture and sound.
"""
from __future__ import annotations

import argparse
import bisect
import copy
import datetime as dt
import hashlib
import json
import math
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tempfile

ENGINE_VERSION = "1.3.0"
ENGINE_CODE_SHA256 = hashlib.sha256(Path(__file__).read_bytes()).hexdigest()
DEFAULT_FONT = os.environ.get("GS_DERIVATIVE_FONT_PATH", "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf")


def run(cmd):
    cmd = list(cmd)
    if cmd and cmd[0] in ("ffmpeg", "ffprobe"):
        cmd[0] = os.environ.get(cmd[0].upper()+"_PATH", cmd[0])
    p = subprocess.run([str(c) for c in cmd], text=True, capture_output=True)
    if p.returncode:
        raise RuntimeError("Command failed: " + str(cmd[0]) + "\n" + p.stderr[-6000:])
    return p.stdout


def probe(p):
    return json.loads(run(["ffprobe", "-v", "error", "-threads", "1", "-show_streams", "-show_format",
                           "-show_chapters", "-of", "json", str(p)]))


def sha(p):
    h = hashlib.sha256()
    with open(p, "rb") as f:
        for block in iter(lambda: f.read(1024 * 1024), b""):
            h.update(block)
    return h.hexdigest()


def rat(s):
    if "/" in str(s):
        a, b = map(float, s.split("/"))
        return a / b if b else 0.0
    return float(s)


def utcnow():
    return dt.datetime.now(dt.timezone.utc).isoformat()


def finite(value, low, high, label):
    value = float(value)
    if not math.isfinite(value) or not low <= value <= high:
        raise ValueError(f"{label} must be between {low} and {high}")
    return value


def integer(value, low, high, label):
    if isinstance(value, bool) or float(value) != int(value):
        raise ValueError(f"{label} must be an integer")
    return int(finite(value, low, high, label))


def inspect_source(source):
    """Decode/probe every picture timestamp; never estimate frame count from runtime."""
    source = Path(source).resolve()
    info = probe(source)
    video = next((s for s in info["streams"] if s["codec_type"] == "video"), None)
    if video is None:
        raise ValueError("Source has no video stream")
    data = json.loads(run(["ffprobe", "-v", "error", "-threads", "1", "-select_streams", "v:0", "-show_frames",
                           "-show_entries", "frame=best_effort_timestamp_time,pkt_duration_time,duration_time",
                           "-of", "json", str(source)]))
    frames = data.get("frames", [])
    if not frames or any("best_effort_timestamp_time" not in f for f in frames):
        raise ValueError("Complete decoded picture timestamps are required")
    pts = [float(f["best_effort_timestamp_time"]) for f in frames]
    if any(b <= a for a, b in zip(pts, pts[1:])):
        raise ValueError("Picture timestamps must be strictly increasing")
    fps = rat(video.get("r_frame_rate") or video.get("avg_frame_rate", "0/1"))
    if not 1 <= fps <= 240:
        raise ValueError("Unsupported source frame rate")
    nominal = 1 / fps
    cfr = all(abs((b-a)-nominal) <= max(0.0002, nominal*0.01)
              for a, b in zip(pts, pts[1:]))
    # A CFR render must never silently use nominal time to trim VFR speech.
    if not cfr:
        raise ValueError("Variable-frame-rate original detected. Explicit VFR support is required; no silent frame/time conversion was performed.")
    tail = float(frames[-1].get("duration_time") or frames[-1].get("pkt_duration_time") or nominal)
    end = pts[-1] + (tail if tail > 0 else nominal)
    return {"probe": info, "video": video, "fps": fps, "frames": frames, "pts": pts,
            "decoded_frames": len(frames), "video_end_seconds": end,
            "video_duration": end-pts[0], "cfr_verified": cfr}


def detect_scenes(source, inspection=None, threshold=0.30, min_scene_seconds=0.4):
    """Return a full decoded-frame partition, with observable detector settings."""
    data = inspection or inspect_source(source)
    threshold = finite(threshold, .01, .95, "Scene threshold")
    p = subprocess.run([os.environ.get("FFMPEG_PATH","ffmpeg"), "-hide_banner", "-nostdin", "-threads", "1", "-filter_threads", "1", "-filter_complex_threads", "1", "-copyts", "-i", str(source),
                        "-map", "0:v:0", "-an", "-vf",
                        f"select='gt(scene,{threshold:.8f})',showinfo", "-f", "null", "-"],
                       text=True, capture_output=True)
    if p.returncode:
        raise RuntimeError("Scene detection failed: " + p.stderr[-3000:])
    cuts = [0]
    for t in re.findall(r"pts_time:([0-9.+eE-]+)", p.stderr):
        n = bisect.bisect_left(data["pts"], float(t)-1e-5)
        if 0 < n < data["decoded_frames"] and (n-cuts[-1])/data["fps"] >= min_scene_seconds:
            cuts.append(n)
    cuts = sorted(set(cuts)) + [data["decoded_frames"]]
    return [{"start_frame": a, "end_frame": b, "label": f"Scene {i+1}",
             "detection": {"method": "ffmpeg_scene", "threshold": threshold,
                           "min_scene_seconds": min_scene_seconds}}
            for i, (a,b) in enumerate(zip(cuts,cuts[1:]))]


def normalized_recipe(recipe):
    r = copy.deepcopy(recipe)
    r["number"] = integer(r.get("number", 0), 1, 999999, "Recipe number")
    r.setdefault("name", f"Recipe {r['number']:02d}")
    r["trim_start_frames"] = integer(r.get("trim_start_frames", 0), 0, 1000000, "Opening trim")
    r["trim_end_frames"] = integer(r.get("trim_end_frames", 0), 0, 1000000, "Ending trim")
    r["speed"] = finite(r.get("speed", 1.04), .5, 2.0, "Speed")
    r.setdefault("speed_mode", "constant")
    if r["speed_mode"] not in ("constant", "accelerate", "decelerate", "oscillate"):
        raise ValueError("Unknown speed mode")
    r["speed_start"] = finite(r.get("speed_start", r["speed"]), .5, 2, "Starting speed")
    r["speed_end"] = finite(r.get("speed_end", r["speed"]), .5, 2, "Ending speed")
    if r["speed_mode"] == "accelerate" and r["speed_end"] < r["speed_start"]:
        raise ValueError("Acceleration requires ending speed >= starting speed")
    if r["speed_mode"] == "decelerate" and r["speed_end"] > r["speed_start"]:
        raise ValueError("Deceleration requires ending speed <= starting speed")
    r["speed_amplitude"] = finite(r.get("speed_amplitude", .03), 0, .5, "Oscillation amplitude")
    r["speed_period"] = finite(r.get("speed_period", 4), .5, 120, "Oscillation period")
    if r["speed_mode"] == "oscillate" and (r["speed"]-r["speed_amplitude"] < .5 or r["speed"]+r["speed_amplitude"] > 2):
        raise ValueError("Oscillation exceeds supported speed range")
    r["speed_chunk_seconds"] = finite(r.get("speed_chunk_seconds", .5), .1, 2, "Speed chunk duration")
    r.setdefault("preserve_pitch", True)
    if not isinstance(r["preserve_pitch"], bool):
        raise ValueError("Preserve pitch must be a checkbox boolean")
    kb = r.setdefault("ken_burns", {})
    kb.setdefault("enabled", True)
    if not isinstance(kb["enabled"], bool):
        raise ValueError("Ken Burns enabled must be a checkbox boolean")
    kb["zoom_start"] = finite(kb.get("zoom_start", 1), 1, 1.3, "Zoom start")
    kb["zoom_end"] = finite(kb.get("zoom_end", r.get("zoom_end", 1.03)), 1, 1.3, "Zoom end")
    kb.setdefault("direction", "center")
    kb.setdefault("pan_start", [.5,.5])
    kb.setdefault("pan_end", [.5,.5])
    r["zoom_end"] = kb["zoom_end"]
    r["crf"] = integer(r.get("crf", 18), 0, 35, "CRF")
    r.setdefault("preset", "medium")
    if r["preset"] not in ("ultrafast", "superfast", "veryfast", "faster", "fast", "medium", "slow", "slower", "veryslow"):
        raise ValueError("Unsupported encode preset")
    r["filename_prefix"] = str(r.get("filename_prefix", str(r["number"])))
    if not re.fullmatch(r"[0-9]{1,6}(?:_[A-Za-z0-9-]{1,40})?", r["filename_prefix"]):
        raise ValueError("Filename prefix must start with a recipe number; use only letters, digits, hyphens and one underscore")
    if int(r["filename_prefix"].split("_")[0]) != r["number"]:
        raise ValueError("Filename prefix must identify the recipe number")
    r.setdefault("text_overlays", [])
    if not isinstance(r["text_overlays"], list) or len(r["text_overlays"]) > 50:
        raise ValueError("Text overlays must contain no more than 50 cues")
    r.setdefault("score", {"enabled": False, "volume": .3})
    r["score"]["volume"] = finite(r["score"].get("volume", .3), 0, 2, "Score volume")
    r["narration_volume"] = finite(r.get("narration_volume", 1), 0, 2, "Narration volume")
    if r["number"] == 1:
        exact = (r["trim_start_frames"] == 7 and r["trim_end_frames"] == 7 and
                 r["speed"] == 1.04 and r["speed_mode"] == "constant" and
                 r["preserve_pitch"] is True and kb["enabled"] is True and
                 kb["zoom_start"] == 1 and kb["zoom_end"] == 1.03 and
                 kb["direction"] == "center" and kb["pan_start"] == [.5,.5] and
                 kb["pan_end"] == [.5,.5] and not r["text_overlays"] and
                 not r["score"].get("enabled", False) and r["narration_volume"] == 1 and
                 r["filename_prefix"] == "1")
        if not exact:
            raise ValueError("Recipe 01 is protected. Duplicate it under another recipe number before changing its performance parameters.")
    return r


def validate_recipe(recipe):
    normalized_recipe(recipe)
    return True


def speed_plan(r, duration):
    if r["speed_mode"] == "constant":
        return [{"start":0.0,"end":duration,"speed":r["speed"],"output_start":0.0,"output_end":duration/r["speed"]}]
    step = min(r["speed_chunk_seconds"], r["speed_period"]/16 if r["speed_mode"] == "oscillate" else .5)
    # Bound the graph for long productions; clips up to 20 minutes at default .5 s.
    count = math.ceil(duration/step)
    if count > 2400:
        raise ValueError("Speed curve needs more than 2400 segments; increase its chunk duration")
    out = []; position = 0.0
    for i in range(count):
        a=i*duration/count; b=(i+1)*duration/count; mid=(a+b)/2
        rate = (r["speed"] + r["speed_amplitude"]*math.sin(2*math.pi*mid/r["speed_period"])) if r["speed_mode"] == "oscillate" else r["speed_start"]+(r["speed_end"]-r["speed_start"])*mid/duration
        end=position+(b-a)/rate
        out.append({"start":a,"end":b,"speed":rate,"output_start":position,"output_end":end})
        position=end
    return out


def normalize_scenes(raw, data, r):
    n=data["decoded_frames"]; start=r["trim_start_frames"]; stop=n-r["trim_end_frames"]
    if start >= stop:
        raise ValueError("Trims remove the entire original")
    raw=copy.deepcopy(raw)
    raw.sort(key=lambda s:s["start_frame"])
    if not raw or raw[0]["start_frame"] != 0 or raw[-1]["end_frame"] != n:
        raise ValueError("Scenes must partition the whole original from frame 0 to decoded frame count")
    previous=0; result=[]
    for i,s in enumerate(raw):
        a=integer(s["start_frame"],0,n,"Scene start"); b=integer(s["end_frame"],0,n,"Scene end")
        if a != previous or b <= a:
            raise ValueError("Scene plan contains a gap, overlap or empty scene")
        previous=b
        if b <= start or a >= stop: continue
        kb=copy.deepcopy(r["ken_burns"]); kb.update(s.get("ken_burns",s.get("treatment",{})))
        kb["zoom_start"]=finite(kb.get("zoom_start",1),1,1.3,"Scene zoom start")
        kb["zoom_end"]=finite(kb.get("zoom_end",1.03),1,1.3,"Scene zoom end")
        if kb.get("direction") not in ("center","left","right","up","down","diagonal","custom"):
            raise ValueError("Unsupported Ken Burns direction")
        for key in ["pan_start","pan_end"]:
            if len(kb[key]) != 2: raise ValueError("Pan coordinates require x/y")
            kb[key]=[finite(v,0,1,"Pan coordinate") for v in kb[key]]
        if r["number"] == 1 and kb != r["ken_burns"]:
            raise ValueError("Recipe 01 scene treatments are protected")
        result.append({**s,"scene_number":i+1,"start_frame":max(a,start),"end_frame":min(b,stop),
                       "original_start_frame":a,"original_end_frame":b,"ken_burns":kb})
    return result


def filter_path(p):
    # Path is a private generated file, never user-supplied filter syntax.
    return str(p).replace("\\","\\\\").replace(":","\\:").replace("'","\\'")


def position(value, axis, fontsize):
    available="w-text_w" if axis=="x" else "h-text_h"
    if isinstance(value,(int,float)):
        return f"({available})*{finite(value,0,1,'Text position'):.6f}"
    mapping={"left":"w*0.06","center":f"({available})/2","right":"w*0.94-text_w",
             "top":"h*0.1","bottom":"h*0.86-text_h"}
    if value not in mapping: raise ValueError("Text position must be a normalized fraction or left/center/right/top/bottom")
    return mapping[value]


def text_filters(cues, tmp, duration, width):
    filters=[]; manifest=[]
    for i,c in enumerate(cues):
        text=str(c.get("text", ""))
        if not text or len(text)>500:raise ValueError("Each text cue requires 1-500 characters")
        a=finite(c.get("start_seconds",0),0,duration,"Text start"); b=finite(c.get("end_seconds",duration),a,duration,"Text end")
        if b<=a:raise ValueError("Text cue must have positive duration")
        color=str(c.get("color","#FFDA18"))
        if not re.fullmatch(r"#[0-9A-Fa-f]{6}|white|yellow|black",color):raise ValueError("Text color must be #RRGGBB, white, yellow or black")
        color="0x"+color[1:] if color.startswith("#") else color
        size=integer(c.get("font_size",max(20,round(width*.075))),8,500,"Text font size")
        x=position(c.get("x","center"),"x",size); y=position(c.get("y","bottom"),"y",size)
        animation=c.get("animation","none")
        if animation not in ["none","fade","slide_up"]:raise ValueError("Supported text animations: none, fade, slide_up")
        alpha="1"
        fade=min(.3,(b-a)/2)
        if animation=="fade":alpha=f"min(1,max(0,(t-{a:.8f})/{fade:.8f}))*min(1,max(0,({b:.8f}-t)/{fade:.8f}))"
        if animation=="slide_up":y=f"({y})+{size*1.5:.6f}*max(0,1-(t-{a:.8f})/{fade:.8f})"
        file=tmp/f"text_{i}.txt";file.write_text(text,encoding="utf-8")
        filters.append(f"drawtext=fontfile='{filter_path(DEFAULT_FONT)}':textfile='{filter_path(file)}':expansion=none:fontsize={size}:fontcolor={color}:x='{x}':y='{y}':alpha='{alpha}':shadowcolor=black@0.8:shadowx=2:shadowy=2:enable='between(t,{a:.8f},{b:.8f})'")
        manifest.append({**c,"font_size":size,"font":Path(DEFAULT_FONT).stem,
                         "font_file":Path(DEFAULT_FONT).name,"font_path":str(DEFAULT_FONT),
                         "font_sha256":sha(DEFAULT_FONT),"timing_domain":"output_seconds"})
    return filters,manifest


def ensure_original(source, record):
    digest=sha(source)
    branch=bool(record and record.get("kind")=="explicit_derivative_branch")
    if branch:
        if record.get("explicit_branch") is not True or not str(record.get("branch_authorization_ref", "")).strip():
            raise ValueError("An explicit derivative branch requires its actual authorization reference")
        if record.get("immutable") is not True or record.get("name")!=source.name or record.get("parent_filename")!=source.name or record.get("parent_sha256")!=digest or record.get("sha256")!=digest:
            raise ValueError("Exact branch parent filename and SHA-256 must match the selected bytes")
        if not re.fullmatch(r"[a-f0-9]{64}",str(record.get("original_root_sha256", ""))) or not record.get("root_filename") or not record.get("parent_job_id"):
            raise ValueError("A derivative branch must retain its original production family")
        if not source.name.endswith(record["root_filename"]):
            raise ValueError("A branch must retain the original production filename")
        return digest
    if re.match(r"^\d+_",source.name):raise ValueError("Derivative filename rejected: choose the registered original master")
    if source.with_suffix(".manifest.json").exists():raise ValueError("Derivative sidecar detected: choose the registered original master")
    if record is not None:
        if record.get("kind") not in ("original","original_master") or record.get("immutable") is not True:
            raise ValueError("Source record must identify an immutable original master")
        expected=record.get("sha256",record.get("source_sha256"))
        if expected != digest:raise ValueError("Original master SHA-256 does not match its registry record")
        if record.get("parent_derivative") or record.get("recipe_number"):
            raise ValueError("A derivative cannot be registered as the original")
    return digest


def streaming_scene_filter(scene_plan, start, stop, w, h, fps):
    """One image path, with frame-indexed scene math and bounded image buffers.

    Expanding split/scale/concat once per scene retained multiple full-HD working
    images. Scene masks here select the SAME local interpolation per decoded
    picture, in a single 2x Lanczos/zoompan chain. No resolution/quality reduction.
    """
    vf=f"[0:v:0]trim=start_frame={start}:end_frame={stop},setpts=PTS-STARTPTS,setsar=1"
    if not any(s["ken_burns"].get("enabled",True) for s in scene_plan):
        return vf+"[normal]"
    zterms=[];xterms=[];yterms=[]
    directions={"left":([1,.5],[0,.5]),"right":([0,.5],[1,.5]),"up":([.5,1],[.5,0]),"down":([.5,0],[.5,1]),"diagonal":([0,0],[1,1])}
    for s in scene_plan:
        a=s["start_frame"]-start;b=s["end_frame"]-start-1;n=max(1,b-a)
        kb=s["ken_burns"];zs=kb["zoom_start"];ze=kb["zoom_end"]
        (x0,y0),(x1,y1)=directions.get(kb["direction"],(kb["pan_start"],kb["pan_end"]))
        if not kb.get("enabled",True):zs=ze=1;x0=y0=x1=y1=.5
        phase=f"(on-{a})/{n}";mask=f"between(on,{a},{b})"
        zterms.append(f"{mask}*({zs:.10f}+({ze-zs:.10f})*{phase})")
        xterms.append(f"{mask}*({x0:.8f}+({x1-x0:.8f})*{phase})")
        yterms.append(f"{mask}*({y0:.8f}+({y1-y0:.8f})*{phase})")
    z="+".join(zterms);x="(iw-iw/zoom)*("+"+".join(xterms)+")";y="(ih-ih/zoom)*("+"+".join(yterms)+")"
    return vf+f",scale={w*2}:{h*2}:flags=lanczos,zoompan=z='{z}':x='{x}':y='{y}':d=1:s={w}x{h}:fps={fps:.12f}[normal]"


def render(source, recipe, outdir, *, source_record=None, scenes=None, narration=None, score=None):
    source=Path(source).resolve(); outdir=Path(outdir).resolve(); outdir.mkdir(parents=True,exist_ok=True)
    if not source.is_file():raise ValueError("Original source not found")
    source_hash=ensure_original(source,source_record)
    r=normalized_recipe(recipe)
    if str(r["filename_prefix"]) != str(r["number"]):raise ValueError("Filename prefix must be the recipe number")
    if source_record and source_record.get("kind")=="explicit_derivative_branch" and r["number"]==1:raise ValueError("Recipe 01 renders from the immutable original only")
    data=inspect_source(source); info=data["probe"]
    fps=data["fps"]; w=int(data["video"]["width"]); h=int(data["video"]["height"])
    if w%2 or h%2:raise ValueError("Source dimensions must be even for H.264 yuv420p")
    if not Path(DEFAULT_FONT).exists() and r["text_overlays"]:raise ValueError("Configured bundled text font is missing")
    start=r["trim_start_frames"];stop=data["decoded_frames"]-r["trim_end_frames"]
    if start>=stop:raise ValueError("Trims remove the entire original")
    start_time=data["pts"][start];end_time=data["pts"][stop] if stop<data["decoded_frames"] else data["video_end_seconds"]
    duration=(stop-start)/fps
    raw=scenes if scenes is not None else r.get("scenes")
    if raw is None:
        raw=detect_scenes(source,data,r.get("scene_threshold",.30))
    scene_plan=normalize_scenes(raw,data,r); speeds=speed_plan(r,duration); expected=speeds[-1]["output_end"]
    if r["number"] == 1 and (narration is not None or score is not None):
        raise ValueError("Recipe 01 preserves the original soundtrack; duplicate the recipe for stem substitution")
    replace_score=bool(r["score"].get("enabled",False))
    if replace_score and (not narration or not score):
        raise ValueError("Score replacement requires both the original isolated narration stem and replacement score. A mixed master cannot be separated by volume control.")
    if score is not None and not replace_score:raise ValueError("A score path was provided but score replacement is disabled")
    audio_source=Path(narration).resolve() if narration else source
    if not audio_source.is_file():raise ValueError("Narration stem not found")
    has_audio=any(s["codec_type"]=="audio" for s in probe(audio_source)["streams"])
    if narration and not has_audio:raise ValueError("Narration stem contains no audio")
    if narration:
        stem_dur=float(probe(audio_source)["format"]["duration"])
        if stem_dur+1/fps < end_time-data["pts"][0]:raise ValueError("Narration stem is shorter than the retained source interval")
        if source_record and source_record.get("narration_sha256") and sha(audio_source)!=source_record["narration_sha256"]:
            raise ValueError("Narration stem hash differs from the original source registry")
    dest=outdir/f"{r['filename_prefix']}_{source.stem}.mp4"
    sidecar=dest.with_suffix(".manifest.json")
    if dest.exists() or sidecar.exists():raise FileExistsError(f"Output already exists: {dest.name}")
    with tempfile.TemporaryDirectory(prefix=".gs-render-",dir=outdir) as temp:
        tmp=Path(temp);pending=tmp/dest.name; graph=[]
        cmd=["ffmpeg","-hide_banner","-nostdin","-v","warning","-threads","1","-filter_threads","1","-i",str(source)]
        audio_index=0
        if narration:
            audio_index=1;cmd += ["-i",str(audio_source)]
        score_index=2 if narration else 1
        if replace_score:
            score=Path(score).resolve()
            if not score.is_file():raise ValueError("Replacement score not found")
            cmd += ["-stream_loop","-1","-i",str(score)]
        graph.append(streaming_scene_filter(scene_plan,start,stop,w,h,fps))
        if len(speeds)==1:
            time_filter=f"setpts=PTS/{speeds[0]['speed']:.12f}"
        else:
            terms=[f"min(max(T-{s['start']:.9f},0),{s['end']-s['start']:.9f})/{s['speed']:.12f}" for s in speeds]
            time_filter="setpts='("+"+".join(terms)+")/TB'"
        cue_filters,cue_manifest=text_filters(r["text_overlays"],tmp,expected,w)
        # zoompan emits 1/fps time-base ticks. Speeding in that coarse time base
        # would round frame1 onto frame0's timestamp and let fps discard the first
        # retained picture. AVTB preserves fractional timing, as concat did.
        final=["settb=AVTB",time_filter,f"fps={fps:.12f}","format=yuv420p"]+cue_filters
        graph.append("[normal]"+",".join(final)+"[video]")
        if has_audio:
            # The source interval is obtained from decoded PTS, not start/fps.
            audio_start=start_time if not narration else start_time-data["pts"][0]
            audio_end=end_time if not narration else end_time-data["pts"][0]
            graph.append(f"[{audio_index}:a:0]atrim=start={audio_start:.12f}:end={audio_end:.12f},asetpts=PTS-STARTPTS,aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo,volume={r['narration_volume']:.8f}[atrimmed]")
            if len(speeds)==1:
                rate=speeds[0]["speed"]
                stretch=f"atempo={rate:.12f}" if r["preserve_pitch"] else f"asetrate={48000*rate:.9f},aresample=48000"
                graph.append(f"[atrimmed]{stretch},apad,atrim=duration={expected:.12f},asetpts=N/SR/TB[voice]")
            else:
                graph.append(f"[atrimmed]asplit={len(speeds)}"+"".join(f"[as{i}]" for i in range(len(speeds))))
                for i,s in enumerate(speeds):
                    rate=s["speed"];od=s["output_end"]-s["output_start"]
                    stretch=f"atempo={rate:.12f}" if r["preserve_pitch"] else f"asetrate={48000*rate:.9f},aresample=48000"
                    graph.append(f"[as{i}]atrim=start={s['start']:.12f}:end={s['end']:.12f},asetpts=PTS-STARTPTS,{stretch},apad,atrim=duration={od:.12f},asetpts=N/SR/TB[at{i}]")
                graph.append("".join(f"[at{i}]" for i in range(len(speeds)))+f"concat=n={len(speeds)}:v=0:a=1,apad,atrim=duration={expected:.12f},asetpts=N/SR/TB[voice]")
            if replace_score:
                graph.append(f"[{score_index}:a:0]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo,atrim=duration={expected:.12f},asetpts=PTS-STARTPTS,volume={r['score']['volume']:.8f}[score]")
                graph.append("[voice][score]amix=inputs=2:duration=first:normalize=0,alimiter=limit=0.98:level=0[audio]")
            else:graph.append("[voice]anull[audio]")
        graphfile=tmp/"render.ffgraph";graphfile.write_text(";\n".join(graph))
        cmd += ["-filter_complex_threads","1","-filter_complex_script",str(graphfile),"-map","[video]"]
        if has_audio:cmd += ["-map","[audio]","-c:a","aac","-b:a","192k","-ar","48000"]
        cmd += ["-c:v","libx264","-threads","1","-preset",r["preset"],"-crf",str(r["crf"]),
                "-x264-params","rc-lookahead=8:sync-lookahead=0:lookahead-threads=1:threads=1","-pix_fmt","yuv420p",
                "-map_metadata","-1","-map_metadata:s:v","-1","-map_chapters","-1","-sn","-dn",
                "-metadata","creation_time=","-metadata","title=","-metadata","comment=","-movflags","+faststart",
                "-t",f"{expected:.12f}",str(pending)]
        if has_audio:
            cmd[-1:-1]=["-map_metadata:s:a","-1"]
        started=utcnow();run(cmd)
        check=probe(pending);outdur=float(check["format"]["duration"])
        if abs(outdur-expected)>max(.06,2/fps):raise RuntimeError("Output runtime differs from the shared audio/video timing plan")
        if r["number"]==1 and abs(outdur-float(info["format"]["duration"])) < .02:raise RuntimeError("Recipe 01 did not change runtime")
        streams=check["streams"]
        if sum(s["codec_type"]=="video" for s in streams)!=1 or sum(s["codec_type"]=="audio" for s in streams)!=int(has_audio) or any(s["codec_type"] not in ("video","audio") for s in streams) or check.get("chapters"):
            raise RuntimeError("Unexpected output stream or chapter")
        run(["ffmpeg","-v","error","-nostdin","-threads","1","-filter_threads","1","-filter_complex_threads","1","-i",str(pending),"-f","null","-"])
        if sha(source)!=source_hash:raise RuntimeError("Original changed during render")
        output_hash=sha(pending)
        manifest={"schema":"GS-Derivative-Manifest-1","method":"GS-DERIVATIVE-R1","engine_version":ENGINE_VERSION,"engine_code_sha256":ENGINE_CODE_SHA256,
                  "created_at":started,"completed_at":utcnow(),"recipe_number":r["number"],"recipe":r,
                  "render_strategy":"single_streaming_scene_masked_zoompan","resource_policy":{"decoder_threads":1,"encoder_threads":1,"filter_threads":1,"filter_complex_threads":1,"ken_burns_working_scale":2,"x264_rc_lookahead":8,"x264_sync_lookahead":0,"x264_lookahead_threads":1},
                  "source":source.name,"source_sha256":source_hash,"source_bytes":source.stat().st_size,
                  "lineage":{"schema":"GS-Production-Lineage-1","root_filename":(source_record or {}).get("root_filename",source.name),"original_root_sha256":(source_record or {}).get("original_root_sha256",source_hash),"parent_filename":source.name,"parent_sha256":source_hash,"recipe_number":r["number"],"output_filename":dest.name,"output_sha256":output_hash,"output_bytes":pending.stat().st_size,"mode":"branch" if (source_record or {}).get("explicit_branch") else "direct","branch_authorization_ref":(source_record or {}).get("branch_authorization_ref")},
                  "source_registry":copy.deepcopy(source_record),"source_duration":float(info["format"]["duration"]),
                  "source_video_duration":data["video_duration"],"source_fps":fps,"source_decoded_frames":data["decoded_frames"],
                  "output":dest.name,"output_sha256":output_hash,"output_bytes":pending.stat().st_size,
                  "output_duration":outdur,"expected_output_duration":expected,
                  "frame_trim_start":start,"frame_trim_end":r["trim_end_frames"],
                  "retained_original_frame_range":{"first":start,"last":stop-1,"end_exclusive":stop,"count":stop-start},
                  "original_time_interval":{"start_seconds":start_time,"end_exclusive_seconds":end_time},
                  "scene_treatments":scene_plan,"speed_segments":speeds,"speed_curve_approximation":"constant exact" if len(speeds)==1 else "piecewise constant, midpoint sampling; identical time map for picture/audio",
                  "text_overlays":cue_manifest,"audio":{"preserve_pitch":r["preserve_pitch"],"algorithm":"ffmpeg_atempo" if r["preserve_pitch"] else "sample_rate_pitch_change","source":"isolated_original_narration" if narration else "original_master_mix","narration_sha256":sha(audio_source) if narration else None,"replacement_score_sha256":sha(score) if replace_score else None,"replacement_score_volume":r["score"]["volume"] if replace_score else None},
                  "metadata_policy":"Remove inherited global/stream metadata, chapters, subtitles/data/extra tracks; encoder technical tags may be written. Provenance is private. No platform fingerprint-avoidance guarantee.",
                  "qc":{"full_decode":"PASS","original_unchanged":True,"source_cfr_verified":data["cfr_verified"],"decoded_frame_trim_verified":True,
                        "scene_partition_complete":sum(s["end_frame"]-s["start_frame"] for s in scene_plan)==stop-start,
                        "all_scenes_treated":all(s["ken_burns"].get("enabled",True) for s in scene_plan),
                        "runtime_changed":abs(outdur-float(info["format"]["duration"]))>=.02,"timing_plan_match":True,
                        "unnecessary_streams_removed":True,"visual_review":"PENDING_INDEPENDENT_REVIEW","audio_review":"PENDING_INDEPENDENT_REVIEW","pitch_measurement":"PENDING","av_sync_review":"PENDING","cover_review":"PENDING"},
                  "cover":None,"independent_reviews":[],"publications":[],"publication_authorized":False,
                  "limitations":["Automatic scene detection requires independent visual cut verification.","A successful encode and timing match do not establish artistic quality, pitch fidelity or perceptual lip synchronization.","Variable-frame-rate originals are refused rather than silently retimed."]}
        pending.rename(dest)
        sidecar.write_text(json.dumps(manifest,indent=2)+"\n")
    return dest,manifest


def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("source");p.add_argument("--recipe",default=str(Path(__file__).with_name("recipe_01.json")))
    p.add_argument("--output-dir",default="renders");p.add_argument("--source-record");p.add_argument("--scenes");p.add_argument("--narration");p.add_argument("--score")
    p.add_argument("--inspect",action="store_true",help="Decode original timestamps and return a bounded source/scene summary without rendering")
    a=p.parse_args()
    try:
        load=lambda f:json.loads(Path(f).read_text()) if f else None
        if a.inspect:
            data=inspect_source(a.source)
            summary={k:data[k] for k in ("fps","decoded_frames","video_end_seconds","video_duration","cfr_verified")}
            summary.update(width=data["video"]["width"],height=data["video"]["height"],duration=float(data["probe"]["format"]["duration"]),
                           scenes=detect_scenes(a.source,data))
            print(json.dumps(summary,indent=2));return 0
        out,m=render(a.source,load(a.recipe),a.output_dir,source_record=load(a.source_record),scenes=load(a.scenes),narration=a.narration,score=a.score)
        print(json.dumps({"output":str(out),"manifest":str(out.with_suffix('.manifest.json')),"qc":m["qc"]},indent=2))
    except Exception as e:
        print(str(e),file=sys.stderr);return 1
    return 0


if __name__=="__main__":sys.exit(main())
