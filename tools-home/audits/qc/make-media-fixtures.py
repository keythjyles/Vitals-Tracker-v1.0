"""Disposable synthetic QC sources. Never reads or writes production media."""
from pathlib import Path
import math
import struct
import subprocess
import sys
import wave

root = Path(sys.argv[1] if len(sys.argv) > 1 else '/tmp/gs-media-qc')
root.mkdir(parents=True, exist_ok=True)

def ffmpeg(args):
    subprocess.run(['ffmpeg', '-v', 'error', '-y', *args], check=True)

ffmpeg(['-f','lavfi','-i','color=c=0x204060:s=180x320:r=25:d=4',
        '-f','lavfi','-i','sine=frequency=440:sample_rate=48000:duration=4',
        '-c:v','libx264','-threads','1','-pix_fmt','yuv420p',
        '-c:a','aac','-b:a','192k','-shortest',str(root/'qc-bed.mp4')])
ffmpeg(['-f','lavfi','-i','color=c=yellow:s=200x100:r=25:d=2',
        '-f','lavfi','-i','sine=frequency=700:sample_rate=48000:duration=2',
        '-c:v','libx264','-threads','1','-pix_fmt','yuv420p',
        '-c:a','aac','-b:a','192k','-shortest',str(root/'qc-video.mp4')])
ffmpeg(['-f','lavfi','-i',
        'color=c=red:s=160x80,drawbox=x=0:y=0:w=40:h=80:color=blue:t=fill',
        '-frames:v','1','-threads','1',str(root/'qc-image.png')])
with wave.open(str(root/'qc-tone.wav'),'wb') as output:
    output.setnchannels(1)
    output.setsampwidth(2)
    output.setframerate(48000)
    output.writeframes(b''.join(struct.pack('<h', round(.1*32767*math.sin(2*math.pi*1000*i/48000))) for i in range(48000*4)))
print(root)
