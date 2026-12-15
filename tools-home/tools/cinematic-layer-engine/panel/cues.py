"""Read-only timing suggestions. Signal peaks are evidence, not emotion labels."""
import subprocess
from pathlib import Path
import cv2
import numpy as np
from scipy.ndimage import gaussian_filter1d
from scipy.signal import find_peaks


def suggest(source, cache, frames, fps):
    gestures = []
    previous = None
    for frame in range(frames):
        alpha = cv2.imread(str(Path(cache)/"alpha"/f"{frame:06d}.png"), -1)
        if alpha is None:
            raise ValueError("Cue analysis requires a complete matte cache")
        small = cv2.resize(alpha, (45,80), interpolation=cv2.INTER_AREA)/65535.
        gestures.append(0 if previous is None else float(np.mean(np.abs(small-previous))))
        previous = small
    gesture = gaussian_filter1d(np.array(gestures), max(1, fps*.2))
    signal = gesture/(np.percentile(gesture,95)+1e-8)
    evidence = "silhouette movement"
    try:
        audio = subprocess.check_output(["ffmpeg","-v","error","-nostdin","-i",str(source),
            "-vn","-ac","1","-ar","16000","-f","f32le","pipe:1"], stderr=subprocess.DEVNULL)
        pcm = np.frombuffer(audio,np.float32)
        envelope = np.array([np.sqrt(np.mean(pcm[round(i*16000/fps):round((i+1)*16000/fps)]**2))
            if round((i+1)*16000/fps)<=len(pcm) else 0 for i in range(frames)])
        envelope = gaussian_filter1d(envelope,max(1,fps*.15))
        if np.max(envelope)>1e-5:
            signal = .55*signal + .45*envelope/(np.percentile(envelope,95)+1e-8)
            evidence = "silhouette movement and source audio energy"
    except subprocess.CalledProcessError:
        pass
    peaks,_ = find_peaks(signal, distance=max(1,round(fps*1.5)), prominence=.08)
    candidates = [int(i) for i in peaks if .3*frames<i<.8*frames]
    peak = max(candidates,key=lambda i:signal[i]) if candidates else round((frames-1)*.62)
    settle = min(frames-1,max(peak+round(fps),round((frames-1)*.88)))
    return dict(schema="GS-Cinematic-Cues-1",method="local-signal-timing-v1",frames=frames,fps=fps,
        explanation="Suggested emphasis follows observed motion/vocal peaks. This estimates timing, not emotional meaning. Move, edit or disable every cue.",
        cues=[dict(id="auto-emphasis",name="Emphasis",frame=peak,transition_frames=min(frames-1,round(fps*.8)),
                   action="isolate",origin="automatic",evidence=evidence),
              dict(id="auto-settle",name="Resolution",frame=settle,transition_frames=max(0,frames-1-settle),
                   action="settle",origin="automatic",evidence="final performance phrase window")])
