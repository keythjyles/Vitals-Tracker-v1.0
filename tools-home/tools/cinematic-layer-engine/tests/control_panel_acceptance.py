#!/usr/bin/env python3
"""Real cached-footage/API acceptance. No paid provider or model analysis."""
import copy
import json
import sys
import tempfile
import time
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from fastapi.testclient import TestClient
from control_panel import Studio,create_app,HERE
from cine.common import sha256,write_json
from cine.render import recipe,motion
from panel.config import protect_frame


def main():
    source=HERE/'family/26206_Courage_The_Messenger/originals/26206.mp4'
    cache=Path((HERE/'work/current_cache.txt').read_text().strip())
    baseline=json.loads(next((HERE/'work/panel').glob('*/project.json')).read_text())
    full_job=json.loads(next(p for p in (HERE/'work/panel').glob('*/jobs/*.json') if json.loads(p.read_text())['kind']=='render').read_text())
    report=dict(schema='GS-Cinematic-Panel-Acceptance-1',source_sha256=sha256(source),checks=[])
    def check(name,passed,**evidence):
        report['checks'].append(dict(name=name,passed=bool(passed),**evidence))
        print(('PASS ' if passed else 'FAIL ')+name,flush=True)
        if not passed:raise AssertionError(name)
    with tempfile.TemporaryDirectory(prefix='gs-panel-test-') as directory:
        studio=Studio(directory,HERE/'models',HERE/'work/analysis')
        p=studio.ingest(source,cache)
        p['cues']=copy.deepcopy(baseline['cues']);studio.save(p)
        client=TestClient(create_app(studio));pid=p['id'];cfg=recipe(HERE/'presets.json','combined')
        before=sha256(source);original_stat=source.stat().st_mtime_ns
        response=client.post('/api/projects',content=source.read_bytes(),headers={'X-Filename':'26206.mp4'})
        check('Accepted-bed upload reopens exact immutable original',response.status_code==200 and response.json()['id']==pid and sha256(source)==before and source.stat().st_mtime_ns==original_stat)
        public=client.get('/api/state').json()
        check('State exposes locked components without local source/cache paths',public['projects'][0]['approved_performance_locked'] and public['projects'][0]['approved_audio_locked'] and 'source' not in public['projects'][0] and 'cache' not in public['projects'][0])
        unsafe=copy.deepcopy(cfg);unsafe['source']='replace.mp4'
        check('Performance/audio injection rejected',client.post(f'/api/projects/{pid}/jobs/still',json={'config':unsafe,'frame':0}).status_code==422)
        ui=dict(config=cfg,preset='combined',auto=True,cues=copy.deepcopy(p['cues']['cues']))
        check('Different-bed restore rejected',client.put(f'/api/projects/{pid}/draft',json={'source_sha256':'0'*64,'config':cfg,'ui':ui}).status_code==422)
        malformed=copy.deepcopy(ui);malformed['cues'][0]['frame']=p['frames']
        check('Corrupt cue project rejected before save',client.put(f'/api/projects/{pid}/draft',json={'source_sha256':p['source_sha256'],'config':cfg,'ui':malformed}).status_code==422)
        check('Complete editable draft accepted',client.put(f'/api/projects/{pid}/draft',json={'source_sha256':p['source_sha256'],'config':cfg,'ui':ui}).status_code==200)
        check('Cross-origin mutation rejected',client.post(f'/api/projects/{pid}/jobs/analyze',json={},headers={'Origin':'https://unrelated.invalid'}).status_code==403)
        check('Output traversal rejected',client.get(f'/api/projects/{pid}/files/previews/%2E%2E/%2E%2E/project.json').status_code==404)
        full_job['project_id']=pid;studio.jobs[full_job['id']]=full_job
        body={'config':full_job.get('requested_config') or full_job['config'],'request_id':full_job['request_id']}
        a=client.post(f'/api/projects/{pid}/jobs/render',json=body)
        check('Native submission reconciles exact existing request across runtime upgrade',a.status_code==200 and a.json()['id']==full_job['id'] and len([j for j in studio.jobs.values() if j['kind']=='render'])==1)
        altered=copy.deepcopy(body);altered['config']['intensity']=.8
        check('Render request cannot silently bind changed settings',client.post(f'/api/projects/{pid}/jobs/render',json=altered).status_code==422)
        for i in range(40):studio.jobs['preview-test-'+str(i)]=dict(id='preview-test-'+str(i),project_id=pid,kind='preview',status='complete')
        check('Preview activity cannot evict finished native history',any(j['id']==full_job['id'] for j in client.get('/api/projects/'+pid).json()['jobs']))
        model_stamp=(cache/'analysis.json').stat().st_mtime_ns
        started=time.monotonic();j=client.post(f'/api/projects/{pid}/jobs/still',json={'config':cfg,'frame':375}).json()
        while j['status'] in ['running','queued']:
            time.sleep(.1);j=client.get('/api/jobs/'+j['id']).json()
        elapsed=time.monotonic()-started
        check('Real reduced-resolution frame uses cached analysis',j['status']=='complete' and j['resolution']==[360,640] and (cache/'analysis.json').stat().st_mtime_ns==model_stamp,seconds=round(elapsed,3),job_id=j['id'])
        reused=client.post(f'/api/projects/{pid}/jobs/still',json={'config':cfg,'frame':375}).json()
        check('Unchanged preview returns the completed cached job',reused['id']==j['id'] and reused['status']=='complete')
        studio.jobs[j['id']]['status']='interrupted'
        replacement=client.post(f'/api/projects/{pid}/jobs/still',json={'config':cfg,'frame':375}).json()
        check('Interrupted preview gets a new immutable attempt',replacement['id']!=j['id'])
        while replacement['status'] in ['running','queued']:
            time.sleep(.1);replacement=client.get('/api/jobs/'+replacement['id']).json()
        check('Recovered preview actually completes',replacement['status']=='complete')
        synthetic=Path(directory)/'fingerprint-cache';(synthetic/'alpha').mkdir(parents=True);(synthetic/'depth').mkdir()
        (synthetic/'analysis.json').write_text('{}');(synthetic/'alpha/000000.png').write_bytes(b'old-matte');(synthetic/'depth/000000.npy').write_bytes(b'depth')
        test_project=dict(id='fingerprint-test',cache=str(synthetic))
        old=studio.cache_fingerprint(test_project);(synthetic/'alpha/000000.png').write_bytes(b'refined-matte')
        check('Refined matte invalidates preview analysis fingerprint',studio.cache_fingerprint(test_project)!=old)
        pulling=copy.deepcopy(cfg);pulling.update(push=-.08,intensity=1.5,composition_px=[60,-50])
        bounded=protect_frame(pulling,1080,1920)
        covered=True
        for f in range(519):
            s,progress,travel,scale,comp=motion(bounded,f,519,f,25)
            dx=-travel*s['layer_displacement']['actor']+comp[0];dy=comp[1]+s['vertical_px']*progress*s['intensity']
            ax,ay=s['anchor'];left=(1-scale)*ax*1080+dx;top=(1-scale)*ay*1920+dy
            covered &= left<=.001 and top<=.001 and left+scale*1080>=1079.999 and top+scale*1920>=1919.999
        check('Pullback/reframing source coverage remains valid across every frame',covered,base_scale=bounded['base_scale'])
        cues=copy.deepcopy(cfg);cues['emotional_cues']=[dict(frame=265,transition_frames=0,parameters={'lighting.background_ev':-.8})]
        before_cue=motion(cues,264,519,264,25)[0]['lighting']['background_ev'];at_cue=motion(cues,265,519,265,25)[0]['lighting']['background_ev']
        check('Manual zero-transition cue lands on its exact source frame',before_cue==cfg['lighting']['background_ev'] and at_cue==-.8)
        check('Original bytes and native cache remain unchanged after operations',sha256(source)==before and (cache/'analysis.json').stat().st_mtime_ns==model_stamp)
        studio.work.shutdown();studio.preview_work.shutdown();studio.still_work.shutdown()
    report['passed']=all(c['passed'] for c in report['checks']);write_json(HERE/'reviews/UI_ACCEPTANCE_TESTS.json',report)


if __name__=='__main__':main()
