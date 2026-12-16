#!/usr/bin/env python3
"""Run the GS Cinematic Layer Engine's real local web application."""
import argparse
import copy
import hashlib
import json
import os
import re
import shutil
import threading
import time
import uuid
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import cv2
from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from cine.common import sha256, probe, write_json
from cine.render import recipe, render
from panel.config import validate, protect_frame, validate_ui
from panel.cues import suggest

HERE=Path(__file__).resolve().parent


class Studio:
    def __init__(self, root, models, cache_root):
        self.root=Path(root).resolve();self.root.mkdir(parents=True,exist_ok=True)
        self.models=Path(models).resolve();self.cache_root=Path(cache_root).resolve()
        self.lock=threading.RLock()
        self.jobs={};self.projects={};self.fingerprints={};self.pending_stills={}
        self.runtime_files=self.current_runtime_files()
        self.runtime_version=hashlib.sha256(json.dumps(self.runtime_files,sort_keys=True).encode()).hexdigest()
        self.work=ThreadPoolExecutor(1,thread_name_prefix="native-render")
        self.preview_work=ThreadPoolExecutor(1,thread_name_prefix="quick-preview")
        self.still_work=ThreadPoolExecutor(1,thread_name_prefix="current-frame")
        for f in self.root.glob("*/project.json"):
            doc=json.loads(f.read_text());self.projects[doc["id"]]=doc
        for f in self.root.glob("*/jobs/*.json"):
            job=json.loads(f.read_text())
            if job["status"] in ["queued","running"]:
                job.update(status="interrupted",message="Server restarted. Completed files are preserved; submit a new render to resume.")
                write_json(f,job)
            self.jobs[job["id"]]=job

    def project(self, pid):
        if pid not in self.projects:raise HTTPException(404,"Visual bed not found")
        return self.projects[pid]

    def save(self,p):
        with self.lock:
            write_json(self.root/p["id"]/"project.json",p)

    def public(self,p):
        safe={k:copy.deepcopy(v) for k,v in p.items() if k not in ["source","cache"]}
        safe["source_url"]=f"/api/projects/{p['id']}/source"
        safe["jobs"]=[copy.deepcopy(j) for j in self.jobs.values() if j["project_id"]==p["id"] and (j["kind"]=="render" or (j["kind"]=="analyze" and j['status'] in ['queued','running']))]
        return safe

    def ingest(self,source,cache=None,original_name=None):
        source=Path(source).resolve();digest=sha256(source);pid=digest[:24]
        if pid in self.projects:
            p=self.projects[pid]
            if p["source_sha256"]!=digest:raise ValueError("Source identity collision")
            return p
        metadata=probe(source);video=next(s for s in metadata["streams"] if s["codec_type"]=="video")
        fps_parts=video["avg_frame_rate"].split("/");fps=float(fps_parts[0])/float(fps_parts[1])
        nominal=video["r_frame_rate"].split("/");nominal=float(nominal[0])/float(nominal[1])
        if fps<=0 or abs(nominal-fps)>.01:raise ValueError("A constant-frame-rate accepted bed is required; source timing will not be changed")
        frames=int(video.get("nb_frames") or round(float(video.get("duration",metadata["format"]["duration"]))*fps))
        import subprocess
        timing=json.loads(subprocess.check_output(['ffprobe','-v','error','-select_streams','v:0','-show_entries','packet=pts_time','-of','json',str(source)]))
        pts=sorted(float(x['pts_time']) for x in timing.get('packets',[]) if 'pts_time' in x)
        if len(pts)!=frames or any(abs(t-i/fps)>.0001 for i,t in enumerate(pts)):
            raise ValueError('Variable or offset source frame timestamps are unsupported; the accepted performance will not be retimed')
        name=Path(original_name or source.name).name
        if not re.fullmatch(r"[\w .()-]{1,150}\.(mp4|mov|m4v)",name,re.I):raise ValueError("Use a named MP4, MOV or M4V bed")
        dest=self.root/pid/"originals"/name;dest.parent.mkdir(parents=True,exist_ok=True)
        if not dest.exists():
            shutil.copy2(source,dest)
        if sha256(dest)!=digest:raise ValueError("Protected original already differs")
        os.chmod(dest,0o444)
        p=dict(id=pid,name=name,source=str(dest),source_sha256=digest,bytes=source.stat().st_size,
            frames=frames,fps=fps,width=video["width"],height=video["height"],duration=frames/fps,
            approved_performance_locked=True,approved_audio_locked=True,
            audio="Original source track, locked" if any(s["codec_type"]=="audio" for s in metadata["streams"]) else "No source audio track",
            status="not_analyzed",cache=None,created=time.time(),cues=None,draft=None)
        if cache:
            candidate=Path(cache).resolve();m=json.loads((candidate/"analysis.json").read_text())
            if not m.get("complete") or m["source_sha256"]!=digest:raise ValueError("Analysis is not bound to this source")
            p.update(cache=str(candidate),status="ready",cache_identity=m["cache_identity"])
        self.projects[pid]=p;self.save(p)
        return p

    def job_save(self,job):
        write_json(self.root/job["project_id"]/"jobs"/(job["id"]+".json"),job)

    def update(self,job,**values):
        with self.lock:
            job.update(values,updated=time.time());self.job_save(job)

    def submit(self,p,kind,body):
        cfg=None
        if kind!="analyze":cfg=protect_frame(validate(body.get("config"),p["frames"]),p["width"],p["height"])
        if kind=="render" and min(p["width"],p["height"])<1080:
            raise ValueError("Final output requires a native bed with at least 1080 pixels on its shorter edge")
        frame=body.get("frame",0)
        if type(frame) is not int or not 0<=frame<p["frames"]:raise ValueError("Frame outside visual bed")
        request_id=str(body.get("request_id",""))
        if kind=="render" and not re.fullmatch(r"[a-zA-Z0-9_-]{16,80}",request_id):raise ValueError("Render request ID required for safe retries")
        if kind=="render":
            with self.lock:
                previous=[j for j in self.jobs.values() if j["project_id"]==p["id"] and j["kind"]=="render" and j.get("request_id")==request_id]
                if previous:
                    old=previous[0]
                    if old.get("requested_config",old["config"])!=body.get("config"):
                        raise ValueError("This render request already binds different settings; inspect its saved job")
                    return old
        fingerprint=self.cache_fingerprint(p)
        identity=json.dumps(dict(project=p["id"],kind=kind,config=cfg,frame=frame if kind!="render" else 0,
            request_id=request_id if kind in ["render","analyze"] else "",panel_runtime=self.runtime(),analysis=fingerprint),sort_keys=True)
        jid=hashlib.sha256(identity.encode()).hexdigest()[:28]
        cache_key=jid
        with self.lock:
            if kind in ['still','preview']:
                attempts=[j for j in self.jobs.values() if j.get('cache_key',j['id'])==cache_key]
                if attempts:
                    old=max(attempts,key=lambda j:j['created'])
                    if old['status'] not in ['failed','interrupted','cancelled']:return old
                    jid=hashlib.sha256((identity+':attempt:'+str(len(attempts))).encode()).hexdigest()[:28]
            elif jid in self.jobs:return self.jobs[jid]
            if kind=="render":
                previous=[j for j in self.jobs.values() if j["project_id"]==p["id"] and j["kind"]=="render" and j.get("request_id")==request_id]
                if previous:return previous[0]
            job=dict(id=jid,cache_key=cache_key,cache_fingerprint=fingerprint,project_id=p["id"],kind=kind,request_id=request_id,status="queued",progress=0,
                message="Queued",created=time.time(),config=cfg,requested_config=copy.deepcopy(body.get("config")),frame=frame)
            self.jobs[jid]=job;self.job_save(job)
            executor=self.still_work if kind=='still' else self.preview_work if kind=='preview' else self.work
            if kind=='still':
                old=self.pending_stills.get(p['id'])
                if old and old[0].cancel():self.update(self.jobs[old[1]],status='cancelled',message='Superseded by the latest frame settings')
            future=executor.submit(self.execute,p,job)
            if kind=='still':self.pending_stills[p['id']]=(future,jid)
        return job

    @staticmethod
    def current_runtime_files():
        files=[HERE/"control_panel.py"]+sorted((HERE/"cine").glob("*.py"))+sorted((HERE/"panel").glob("*.py"))
        return {str(f.relative_to(HERE)):sha256(f) for f in files}

    def runtime(self):
        return self.runtime_version

    def verify_runtime(self):
        if self.current_runtime_files()!=self.runtime_files:
            raise ValueError('Engine code changed on disk. Restart the worker before processing this version')

    def cache_fingerprint(self,p):
        if not p.get('cache'):return None
        cache=Path(p['cache'])
        assets=[cache/'analysis.json']+sorted((cache/'alpha').glob('*.png'))+sorted((cache/'depth').glob('*'))
        pointer=cache/'current_scene.txt'
        if pointer.exists():
            name=pointer.read_text().strip().replace('\\','/').split('/')[-1]
            scene=(cache/name).resolve()
            if not re.fullmatch(r'scene_[a-f0-9]{12}',name) or not scene.is_relative_to(cache.resolve()) or not (scene/'scene.json').is_file():
                raise ValueError('The bound scene is unavailable inside this analysis cache; restore its scene assets')
            manifest=json.loads((scene/'scene.json').read_text())
            if not manifest.get('complete') or not manifest.get('identity','').startswith(name[6:]):
                raise ValueError('Restored scene identity is incomplete or mismatched')
            if pointer.read_text().strip()!=str(scene):
                write_json(cache/'panel_scene_relocation.json',{'old_pointer':pointer.read_text().strip(),'verified_scene':name,'identity':manifest['identity']})
                temp=pointer.with_suffix('.pending');temp.write_text(str(scene));temp.replace(pointer)
            assets+=[pointer]+sorted(f for f in scene.iterdir() if f.is_file())
        signature=tuple((str(f),f.stat().st_size,f.stat().st_mtime_ns) for f in assets)
        with self.lock:
            old=self.fingerprints.get(p['id'])
            if old and old[0]==signature:return old[1]
            digest=hashlib.sha256(json.dumps({str(f.relative_to(cache)):sha256(f) for f in assets},sort_keys=True).encode()).hexdigest()
            self.fingerprints[p['id']]=(signature,digest)
            return digest

    def execute(self,p,job):
        self.update(job,status="running",message="Analyzing visual layers" if job["kind"]=="analyze" else "Rendering locked performance")
        try:
            self.verify_runtime()
            if sha256(p["source"])!=p["source_sha256"]:raise ValueError("Approved visual bed changed; refusing processing")
            if job["kind"]=="analyze":
                if not p.get("cache"):
                    from engine import download_models
                    from cine.analyze import analyze
                    from cine.scene import prepare_scene
                    download_models(self.models)
                    self.update(job,progress=.1,message="Identifying subject and estimating depth; reused on every treatment")
                    cache=analyze(Path(p["source"]),self.cache_root,self.models)
                    self.update(job,progress=.65,message="Reconstructing background layers")
                    scene=prepare_scene(Path(p["source"]),cache,self.models)
                    (cache/"current_scene.txt").write_text(str(scene.resolve()))
                    p["cache"]=str(cache);p["cache_identity"]=json.loads((cache/"analysis.json").read_text())["cache_identity"]
                self.update(job,progress=.9,message="Finding suggested cue timing")
                if p.get("cues") is None:p["cues"]=suggest(p["source"],p["cache"],p["frames"],p["fps"])
                p["status"]="ready";self.save(p)
                self.update(job,status="complete",progress=1,message="Masks, depth and timing cached")
                return
            if not p.get("cache"):raise ValueError("Analyze this bed first")
            if job.get('cache_fingerprint') and self.cache_fingerprint(p)!=job['cache_fingerprint']:
                raise ValueError('Cached analysis changed after submission. Request a fresh preview or a new render version')
            kind=job["kind"];native=kind=="render"
            folder=self.root/p["id"]/("renders" if native else "previews")
            folder.mkdir(parents=True,exist_ok=True)
            num=1000+len([j for j in self.jobs.values() if j["kind"]=="render" and j["created"]<=job["created"]]) if native else 9000
            output=folder/f"{num}_{kind}_{job['id']}.mp4"
            count=None if native else (1 if kind=="still" else min(round(p["fps"]*5),p["frames"]-job["frame"]))
            result=render(p["source"],p["cache"],output,job["config"],num,
                start_frame=0 if native else job["frame"],frames=count,crf=17 if native else 24,
                preview_width=None if native else min(360,p["width"]),timeline_frames=None if native else p["frames"],
                progress_callback=lambda done,total:self.update(job,progress=.93*done/total,message=f"Rendering frame {done} of {total}"))
            self.verify_runtime()
            if job.get('cache_fingerprint') and self.cache_fingerprint(p)!=job['cache_fingerprint']:
                raise ValueError('Analysis changed while rendering. Output is preserved; request a fresh verified version')
            result['control_panel']=dict(version='R1',runtime_sha256=self.runtime_version,runtime_files=self.runtime_files,
                request_id=job['request_id'],analysis_fingerprint=job.get('cache_fingerprint'),requested_settings=job.get('requested_config'))
            write_json(output.with_suffix('.recipe.json'),result)
            if native:
                from cine.qa import validate as validate_media
                self.update(job,progress=.96,message="Checking native picture and source clock")
                qa=validate_media(p["source"],output);write_json(output.with_suffix(".qa.json"),qa)
                if not qa["pass"]:raise ValueError("Output failed technical validation; preserved for inspection")
            relative=output.relative_to(self.root/p["id"]).as_posix()
            url=f"/api/projects/{p['id']}/files/{relative}"
            if kind=="still":
                cap=cv2.VideoCapture(str(output));ok,picture=cap.read();cap.release()
                if not ok:raise ValueError("Preview picture could not be decoded")
                jpg=output.with_suffix(".jpg");cv2.imwrite(str(jpg),picture,[cv2.IMWRITE_JPEG_QUALITY,92])
                url=url.rsplit(".",1)[0]+".jpg"
            self.update(job,status="complete",progress=1,message="Native render ready" if native else "Cached preview ready",
                url=url,recipe_url=f"/api/projects/{p['id']}/files/{relative.rsplit('.',1)[0]}.recipe.json",
                output_sha256=result["output_sha256"],bytes=result["output_bytes"],resolution=result["output_resolution"],
                output_frames=p["frames"] if native else count,source_sha256=p["source_sha256"],
                cache_identity=p["cache_identity"],artistic_review="Required for each final production version" if native else "Preview")
        except Exception as exc:
            if job["kind"]=="analyze":p["status"]="analysis_failed";self.save(p)
            self.update(job,status="failed",message=str(exc))


def create_app(studio):
    app=FastAPI(title="GS Cinematic Layer Engine",docs_url=None,redoc_url=None,openapi_url=None)

    @app.middleware("http")
    async def protections(request:Request,call_next):
        # Same-origin browser requests only. Direct local automation is permitted.
        origin=request.headers.get("origin")
        if request.method not in ["GET","HEAD"] and origin:
            from urllib.parse import urlsplit
            if urlsplit(origin).netloc!=request.headers.get("host") or urlsplit(origin).scheme not in ["http","https"]:
                return JSONResponse({"detail":"Use this control panel's own origin"},status_code=403)
        response=await call_next(request)
        response.headers["X-Content-Type-Options"]="nosniff"
        response.headers["Referrer-Policy"]="no-referrer"
        response.headers["Content-Security-Policy"]="default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' blob:; media-src 'self' blob:; connect-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'self'"
        return response

    @app.exception_handler(ValueError)
    async def invalid(request,exc):return JSONResponse({"detail":str(exc)},status_code=422)

    @app.get("/api/state")
    def state():
        presets=json.loads((HERE/"presets.json").read_text())
        custom=studio.root/"presets.json"
        if custom.exists():presets["presets"].update(json.loads(custom.read_text()))
        return dict(version="Control Panel R1",projects=[studio.public(p) for p in studio.projects.values()],presets=presets,
            runtime=studio.runtime(),mode="Real local engine · native render worker connected")

    @app.get("/api/projects/{pid}")
    def project(pid):return studio.public(studio.project(pid))

    @app.post("/api/projects")
    async def upload(request:Request):
        name=request.headers.get("x-filename","")
        from urllib.parse import unquote
        name=unquote(name)
        temp=studio.root/("upload-"+uuid.uuid4().hex+".pending")
        size=0
        try:
            with temp.open("wb") as dst:
                async for block in request.stream():
                    size+=len(block)
                    if size>512*1024*1024:raise ValueError("Bed exceeds this worker's 512 MB upload limit")
                    dst.write(block)
            p=studio.ingest(temp,original_name=name)
            return studio.public(p)
        finally:
            temp.unlink(missing_ok=True)

    @app.post("/api/projects/{pid}/jobs/{kind}")
    def job(pid,kind,body:dict):
        if kind not in ["analyze","still","preview","render"]:raise HTTPException(404,"Job type not found")
        return studio.submit(studio.project(pid),kind,body)

    @app.get("/api/jobs/{jid}")
    def job_status(jid):
        if jid not in studio.jobs:raise HTTPException(404,"Job not found")
        return studio.jobs[jid]

    @app.get("/api/projects/{pid}/source")
    def source(pid):
        p=studio.project(pid)
        return FileResponse(p["source"],media_type="video/mp4",filename=p["name"],content_disposition_type="inline")

    @app.get("/api/projects/{pid}/files/{path:path}")
    def file(pid,path):
        studio.project(pid);root=(studio.root/pid).resolve();target=(root/path).resolve()
        if not target.is_relative_to(root) or path.split("/")[0] not in ["previews","renders"] or not target.is_file() or target.suffix not in [".mp4",".jpg",".json"]:
            raise HTTPException(404,"Output not found")
        return FileResponse(target,filename=target.name,content_disposition_type="inline")

    @app.put("/api/projects/{pid}/draft")
    def draft(pid,body:dict):
        p=studio.project(pid)
        if body.get("source_sha256")!=p["source_sha256"]:raise ValueError("Draft belongs to another locked bed")
        cfg=validate(body.get("config"),p["frames"])
        ui=validate_ui(body.get("ui",{}),p["frames"])
        if len(json.dumps(body))>100000:raise ValueError("Draft too large")
        p["draft"]=dict(config=cfg,ui=ui,source_sha256=p["source_sha256"])
        studio.save(p);return {"saved":True,"source_sha256":p["source_sha256"]}

    @app.post("/api/presets")
    def preset(body:dict):
        name=body.get("name","").strip()
        if not 1<=len(name)<=60:raise ValueError("Preset name must be 1–60 characters")
        cfg=validate(body.get("config"),10000000);cfg["emotional_cues"]=[]
        key="custom_"+uuid.uuid4().hex[:12]
        path=studio.root/"presets.json"
        with studio.lock:
            doc=json.loads(path.read_text()) if path.exists() else {}
            doc[key]=dict(cfg,display_name=name);write_json(path,doc)
        return {"key":key,"name":name,"config":cfg}

    app.mount("/",StaticFiles(directory=HERE/"panel/web",html=True),name="panel")
    return app


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--host",default="127.0.0.1")
    parser.add_argument("--port",type=int,default=int(os.environ.get("PORT","8080")))
    parser.add_argument("--strictPort",action="store_true",help=argparse.SUPPRESS)
    parser.add_argument("--data",type=Path,default=HERE/"work/panel")
    parser.add_argument("--models",type=Path,default=HERE/"models")
    parser.add_argument("--cache-root",type=Path,default=HERE/"work/analysis")
    parser.add_argument("--source",type=Path)
    parser.add_argument("--cache",type=Path)
    args=parser.parse_args()
    studio=Studio(args.data,args.models,args.cache_root)
    if args.source:studio.ingest(args.source,args.cache)
    import uvicorn
    uvicorn.run(create_app(studio),host=args.host,port=args.port,proxy_headers=True,forwarded_allow_ips="127.0.0.1")


if __name__=="__main__":main()
