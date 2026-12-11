#!/usr/bin/env python3
"""Compose one operator-designed portrait and exact crop proofs. No image API calls."""
import argparse, hashlib, json, os, pathlib, subprocess, tempfile

ROOT = pathlib.Path(__file__).resolve().parent

def digest(path):
    h=hashlib.sha256()
    with open(path,'rb') as f:
        for b in iter(lambda:f.read(1048576),b''): h.update(b)
    return h.hexdigest()

def run(args):
    p=subprocess.run([str(x) for x in args],capture_output=True,text=True)
    if p.returncode: raise ValueError(p.stderr[-1600:])

def create_cover(artwork,outdir,design=None,*,production_sha256=None):
    design=design or {}; artwork=pathlib.Path(artwork).resolve(); outdir=pathlib.Path(outdir).resolve()
    outdir.mkdir(parents=True,exist_ok=True)
    if not artwork.is_file(): raise ValueError('Choose a source image for this release.')
    if production_sha256 and (len(production_sha256)!=64 or any(c not in '0123456789abcdef' for c in production_sha256)): raise ValueError('Invalid production hash')
    ffmpeg=os.environ.get('FFMPEG_PATH','ffmpeg')
    name=design.get('name','unique_cover')
    if not isinstance(name,str) or not name or any(c not in 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_-' for c in name): raise ValueError('Use letters, numbers, underscores or hyphens for cover name.')
    dest=outdir/(name+'.png')
    if dest.exists(): raise FileExistsError('This cover version already exists. Create a new version.')
    filters=['scale=1080:1920:force_original_aspect_ratio=increase','crop=1080:1920','setsar=1']
    lines=design.get('lines',[])
    if isinstance(lines,str): lines=lines.splitlines()
    if not isinstance(lines,list) or len(lines)>5: raise ValueError('Use up to five individually written headline lines.')
    text_top=int(design.get('text_y',1000)); font_size=int(design.get('font_size',120)); gap=int(design.get('line_gap',12))
    if lines and not(80<=font_size<=220 and 0<=gap<=40 and 450<=text_top and text_top+len(lines)*(font_size+gap)<=1480): raise ValueError('Keep large headline lettering inside the square preview (450–1480px). Shorten the wording or move it up.')
    font=ROOT.parent/'thumbnail-studio/fonts/Anton-Regular.ttf'
    if lines and not font.is_file(): raise ValueError('The bundled headline font is missing.')
    colors=design.get('colors',['#FFE500','#FFFFFF'])
    if not isinstance(colors,list) or not colors or any(not isinstance(c,str) or len(c)!=7 or c[0]!='#' or any(a not in '0123456789abcdefABCDEF' for a in c[1:]) for c in colors): raise ValueError('Use hexadecimal headline colors.')
    with tempfile.TemporaryDirectory(prefix='gs-cover-') as tmp:
        for i,line in enumerate(lines):
            if not isinstance(line,str) or not line.strip() or len(line)>42: raise ValueError('Each headline line must contain 1–42 characters.')
            # A deterministic width estimate never silently shrinks the headline.
            if len(line)*font_size*.62>970: raise ValueError('That headline is too wide at this size. Use another line or a smaller size above80px.')
            p=pathlib.Path(tmp)/('line'+str(i)+'.txt');p.write_text(line,encoding='utf-8')
            filters.append("drawtext=fontfile='"+str(font)+"':textfile='"+str(p)+"':expansion=none:fontsize="+str(font_size)+":fontcolor="+colors[i%len(colors)]+":x=(w-text_w)/2:y="+str(text_top+i*(font_size+gap))+":shadowcolor=black@0.85:shadowx=3:shadowy=4")
        run([ffmpeg,'-v','error','-nostdin','-threads','1','-filter_threads','1','-i',artwork,'-vf',','.join(filters),'-frames:v','1','-map_metadata','-1',dest])
    previews=[]
    for label,width,height,y in [('square',1080,1080,420),('portrait_4x5',1080,1350,285),('portrait_3x4',1080,1440,240),('phone_9x16',390,694,None)]:
        p=outdir/(name+'_'+label+'.png')
        vf=f'crop={width}:{height}:0:{y},scale=390:-1:flags=lanczos' if y is not None else 'scale=390:694:flags=lanczos'
        run([ffmpeg,'-v','error','-nostdin','-threads','1','-filter_threads','1','-i',dest,'-vf',vf,'-frames:v','1','-map_metadata','-1',p])
        previews.append({'shape':label,'file':p.name,'sha256':digest(p),'phone_width':390,'source_crop':{'x':0,'y':y,'width':width,'height':height},'visual_review':'PENDING'})
    manifest={'schema':'GS-Derivative-Cover-1','name':dest.name,'sha256':digest(dest),'bytes':dest.stat().st_size,'width':1080,'height':1920,'artwork_sha256':digest(artwork),'production_sha256':production_sha256,'design':design,'previews':previews,'individual_design_required':True,'independent_review':'PENDING','native_crop_verified':False}
    m=outdir/(name+'.cover.json');m.write_text(json.dumps(manifest,indent=2)+'\n')
    return manifest

if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('artwork');p.add_argument('--output-dir',required=True);p.add_argument('--design');p.add_argument('--production-sha256');a=p.parse_args()
    try: print(json.dumps(create_cover(a.artwork,a.output_dir,json.loads(pathlib.Path(a.design).read_text()) if a.design else {},production_sha256=a.production_sha256)))
    except Exception as e: p.exit(1,str(e)+'\n')
