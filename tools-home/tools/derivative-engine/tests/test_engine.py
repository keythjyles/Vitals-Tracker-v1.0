"""Real FFmpeg regression checks; run with python3 test_engine.py."""
import copy
import json
from pathlib import Path
import subprocess
import tempfile
import unittest
import numpy as np
import sys
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import engine


class EngineIntegration(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.temp=tempfile.TemporaryDirectory(prefix='gs-engine-test-')
        cls.root=Path(cls.temp.name);cls.source=cls.root/'authorized_master.mp4'
        engine.run(['ffmpeg','-v','error','-f','lavfi','-i','testsrc2=s=144x256:r=25:d=2',
                    '-f','lavfi','-i','color=c=red:s=144x256:r=25:d=2',
                    '-f','lavfi','-i','sine=frequency=440:sample_rate=48000:duration=4',
                    '-filter_complex',"[1:v]drawtext=fontfile="+engine.DEFAULT_FONT+":text='%{n}':fontsize=18:fontcolor=white:x=4:y=4[red];[0:v][red]concat=n=2:v=1:a=0[v]",
                    '-map','[v]','-map','2:a','-c:v','libx264','-preset','ultrafast',
                    '-pix_fmt','yuv420p','-c:a','aac','-af',"volume='if(between(t,2,2.04),6,1)':eval=frame",'-metadata','title=DO_NOT_INHERIT',
                    '-metadata','comment=PRIVATE_INHERITED','-metadata:s:a','language=eng',str(cls.source)])
        cls.record={'kind':'original','immutable':True,'sha256':engine.sha(cls.source)}
        cls.recipe=json.loads((Path(__file__).resolve().parents[1]/'recipe_01.json').read_text())
        cls.results=[]

    @classmethod
    def tearDownClass(cls):
        (Path(__file__).parent/'test_results.json').write_text(json.dumps(cls.results,indent=2)+'\n')
        cls.temp.cleanup()

    def render(self,r,narration=None,score=None):
        folder=self.root/f'output_{r["number"]}';folder.mkdir(exist_ok=True)
        path,m=engine.render(self.source,r,folder,source_record=self.record,narration=narration,score=score)
        self.results.append({'recipe':r['number'],'output':m['output'],'output_duration':m['output_duration'],
                             'expected':m['expected_output_duration'],'scene_count':len(m['scene_treatments']),
                             'source_decoded_frames':m['source_decoded_frames'],'retained':m['retained_original_frame_range'],
                             'speed_segments':len(m['speed_segments']),'qc':m['qc']})
        self.assertTrue(m['qc']['full_decode']=='PASS');self.assertEqual(m['source_sha256'],self.record['sha256'])
        self.assertAlmostEqual(m['output_duration'],m['expected_output_duration'],delta=.08)
        return path,m

    def test_01_exact_recipe_and_pitch(self):
        path,m=self.render(self.recipe)
        self.assertEqual(m['source_decoded_frames'],100)
        self.assertEqual(m['retained_original_frame_range'],{'first':7,'last':92,'end_exclusive':93,'count':86})
        self.assertEqual(len(m['scene_treatments']),2)
        self.assertTrue(m['qc']['all_scenes_treated']);self.assertEqual(path.name,'1_authorized_master.mp4')
        self.assertEqual(engine.sha(self.source),self.record['sha256'])
        def expected_picture(index,zoom):
            vf=f"select='eq(n,{index})',scale=288:512:flags=lanczos,zoompan=z={zoom}:x='iw/2-iw/zoom/2':y='ih/2-ih/zoom/2':d=1:s=144x256:fps=25,format=gray"
            raw=subprocess.check_output(['ffmpeg','-v','error','-threads','1','-i',str(self.source),'-vf',vf,'-frames:v','1','-f','rawvideo','-pix_fmt','gray','-'])
            return np.frombuffer(raw,dtype=np.uint8).astype(float)
        raw=subprocess.check_output(['ffmpeg','-v','error','-threads','1','-i',str(path),'-vf','format=gray','-f','rawvideo','-pix_fmt','gray','-'])
        pictures=np.frombuffer(raw,dtype=np.uint8).reshape(-1,144*256).astype(float)
        first_mse={i:float(np.mean((pictures[0]-expected_picture(i,1))**2)) for i in [6,7,8]}
        last_mse={i:float(np.mean((pictures[-1]-expected_picture(i,1.03))**2)) for i in [91,92,93]}
        self.assertEqual(min(first_mse,key=first_mse.get),7)
        self.assertEqual(min(last_mse,key=last_mse.get),92)
        self.results[-1]['boundary_picture_comparison']={'first_original_frame_mse':first_mse,'last_original_frame_mse':last_mse,'closest_first':7,'closest_last':92}
        raw=subprocess.check_output(['ffmpeg','-v','error','-i',str(path),'-t','2','-ac','1','-ar','48000','-f','f32le','-'])
        y=np.frombuffer(raw,dtype='<f4');s=np.abs(np.fft.rfft(y*np.hanning(len(y))))
        freq=np.fft.rfftfreq(len(y),1/48000)[np.argmax(s)]
        self.assertAlmostEqual(freq,440,delta=2)
        self.results[-1]['pitch_hz']=float(freq)
        # The red-scene cut and amplitude marker are source-aligned at 2 s.
        pixels=subprocess.check_output(['ffmpeg','-v','error','-i',str(path),'-an','-vf','scale=32:56','-f','rawvideo','-pix_fmt','rgb24','-'])
        rgb=np.frombuffer(pixels,dtype=np.uint8).reshape(-1,56,32,3)
        red=((rgb[:,:,:,0]>180)&(rgb[:,:,:,1]<65)&(rgb[:,:,:,2]<65)).mean(axis=(1,2))
        picture_time=float(np.flatnonzero(red>.9)[0]/25)
        envelope=np.sqrt(np.convolve(y.astype(float)**2,np.ones(480)/480,mode='same'))
        sound_time=float(np.flatnonzero(envelope>.25)[0]/48000)
        self.assertLessEqual(abs(picture_time-sound_time),.06)
        self.results[-1]['synthetic_av_sync']={'picture_seconds':picture_time,'audio_seconds':sound_time,'difference_seconds':abs(picture_time-sound_time),'tolerance_seconds':.06}
        tags=engine.probe(path)['format'].get('tags',{})
        self.assertNotIn('title',tags);self.assertNotIn('comment',tags)
        with self.assertRaises(FileExistsError):
            engine.render(self.source,self.recipe,path.parent,source_record=self.record)

    def test_02_text_score_pan_oscillation(self):
        r=copy.deepcopy(self.recipe);r.update(number=2,filename_prefix='2',speed_mode='oscillate',speed_amplitude=.06,speed_period=2,
                                            text_overlays=[{'text':"FATHER'S WORDS: $ & % \\ [safe]",'start_seconds':.2,'end_seconds':2.8,'color':'#FFDA18','font_size':16,'animation':'fade','x':'center','y':'center'}])
        r['ken_burns']={'enabled':True,'zoom_start':1.02,'zoom_end':1.06,'direction':'right','pan_start':[0,.5],'pan_end':[1,.5]}
        r['score']={'enabled':True,'volume':.15}
        narration=self.root/'narration.wav';score=self.root/'score.wav'
        engine.run(['ffmpeg','-v','error','-f','lavfi','-i','sine=frequency=440:sample_rate=48000:duration=4',str(narration)])
        engine.run(['ffmpeg','-v','error','-f','lavfi','-i','sine=frequency=180:sample_rate=48000:duration=1',str(score)])
        path,m=self.render(r,narration,score)
        self.assertGreater(len(m['speed_segments']),2);self.assertEqual(len(m['text_overlays']),1)
        self.assertEqual(m['audio']['replacement_score_sha256'],engine.sha(score))
        self.assertEqual(m['scene_treatments'][1]['ken_burns']['direction'],'right')
        raw=subprocess.check_output(['ffmpeg','-v','error','-i',str(path),'-t','2','-ac','1','-ar','48000','-f','f32le','-'])
        y=np.frombuffer(raw,dtype='<f4');f=np.fft.rfftfreq(len(y),1/48000);s=np.abs(np.fft.rfft(y*np.hanning(len(y))))
        speech=float(s[np.abs(f-440)<2].max());music=float(s[np.abs(f-180)<2].max())
        self.assertGreater(speech,10);self.assertGreater(music,1)
        self.results[-1]['score_mix_fft']={'original_narration_440hz_peak':speech,'replacement_score_180hz_peak':music}

    def test_03_acceleration(self):
        r=copy.deepcopy(self.recipe);r.update(number=3,filename_prefix='3',speed_mode='accelerate',speed_start=.95,speed_end=1.15)
        _,m=self.render(r)
        self.assertLess(m['speed_segments'][0]['speed'],m['speed_segments'][-1]['speed'])

    def test_04_deceleration_pitch_change(self):
        r=copy.deepcopy(self.recipe);r.update(number=4,filename_prefix='4',speed_mode='decelerate',speed_start=1.15,speed_end=.95,preserve_pitch=False)
        r['text_overlays']=[{'text':'SLIDE UP','start_seconds':.1,'end_seconds':2,'animation':'slide_up','font_size':18}]
        _,m=self.render(r)
        self.assertGreater(m['speed_segments'][0]['speed'],m['speed_segments'][-1]['speed'])
        self.assertFalse(m['audio']['preserve_pitch'])

    def test_05_guards(self):
        for k,v in [('speed',1.05),('trim_start_frames',8),('preserve_pitch',False),('filename_prefix','1_altered')]:
            bad=copy.deepcopy(self.recipe);bad[k]=v
            with self.assertRaises(ValueError):engine.normalized_recipe(bad)
        wrong={**self.record,'sha256':'0'*64}
        with self.assertRaises(ValueError):engine.render(self.source,self.recipe,self.root/'wrong',source_record=wrong)
        r=copy.deepcopy(self.recipe);r.update(number=5,filename_prefix='5');r['score']={'enabled':True,'volume':.2}
        with self.assertRaises(ValueError):engine.render(self.source,r,self.root/'mixed',source_record=self.record)
        derivative=self.root/'2_master.mp4';derivative.write_bytes(self.source.read_bytes())
        with self.assertRaises(ValueError):engine.render(derivative,self.recipe,self.root/'derived')
        self.results.append({'guards':'PASS','tested':['locked_recipe_01','source_hash','mixed_master_score_refusal','derivative_refusal','overwrite_refusal']})

    def test_06_explicit_branch_keeps_exact_parent_and_root(self):
        parent = self.root/'output_1'/'1_authorized_master.mp4'
        record = {'kind':'explicit_derivative_branch','immutable':True,'explicit_branch':True,
                  'branch_authorization_ref':'Explicit independent regression fixture branch',
                  'name':parent.name,'sha256':engine.sha(parent),'parent_filename':parent.name,
                  'parent_sha256':engine.sha(parent),'parent_job_id':'fixture-parent-01',
                  'root_filename':self.source.name,'original_root_sha256':self.record['sha256']}
        recipe = copy.deepcopy(self.recipe)
        recipe.update(number=6, filename_prefix='6')
        output, manifest = engine.render(parent, recipe, self.root/'branch', source_record=record)
        self.assertEqual(output.name, '6_1_authorized_master.mp4')
        self.assertEqual(manifest['lineage']['parent_sha256'], engine.sha(parent))
        self.assertEqual(manifest['lineage']['original_root_sha256'], self.record['sha256'])
        self.assertEqual(engine.sha(self.source), self.record['sha256'])
        for bad in [{**record,'parent_sha256':'0'*64}, {**record,'explicit_branch':False},
                    {**record,'branch_authorization_ref':''}]:
            with self.assertRaises(ValueError):
                engine.render(parent, recipe, self.root/'bad_branch', source_record=bad)
        with self.assertRaises(ValueError):
            engine.render(parent, self.recipe, self.root/'recipe01_branch', source_record=record)


if __name__=='__main__':unittest.main(verbosity=2)
