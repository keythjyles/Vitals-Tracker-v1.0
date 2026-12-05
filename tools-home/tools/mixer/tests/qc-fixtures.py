"""Synthetic independent mixer fixtures; contains no owner media."""
import math
import pathlib
import struct
import subprocess
import sys
import wave

out = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else '/tmp/gs-mixer-v30-qc')
out.mkdir(parents=True, exist_ok=True)
sr = 48000
length = 8
for name, frequency, narration in [
    ('score.wav', 733, False),
    ('narration.wav', 431, True),
    ('effects.wav', 997, False),
    ('replacement.wav', 811, False),
]:
    with wave.open(str(out / name), 'wb') as audio:
        audio.setparams((1, 2, sr, length * sr, 'NONE', 'not compressed'))
        audio.writeframes(b''.join(
            struct.pack('<h', round(.16 * math.sin(i / sr * 2 * math.pi * frequency) * 32767)
                        if not narration or (1 <= i / sr < 2 or 4 <= i / sr < 5) else 0)
            for i in range(sr * length)))
subprocess.run([
    'ffmpeg', '-v', 'error', '-f', 'lavfi', '-i',
    'testsrc2=size=180x320:rate=25:duration=8',
    '-f', 'lavfi', '-i', 'sine=frequency=211:sample_rate=48000:duration=7',
    '-filter_complex', '[1:a]adelay=1000|1000[a]',
    '-map', '0:v', '-map', '[a]', '-c:v', 'libx264', '-preset', 'veryfast',
    '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-movflags', '+faststart',
    '-y', str(out / 'video.mp4'),
], check=True)
print('Prepared independent synthetic fixtures:', out)
