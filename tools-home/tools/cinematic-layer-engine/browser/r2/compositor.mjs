import {copy} from './store.mjs';
const canvas=(w,h)=>new OffscreenCanvas(w,h),clamp=(x,a=0,b=1)=>Math.min(b,Math.max(a,x));
export function ease(t,curve='smootherstep'){t=clamp(t);return curve==='linear'?t:curve==='smoothstep'?t*t*(3-2*t):t*t*t*(t*(t*6-15)+10);}
export function pose(config,frame,frames){
 const c=copy(config),p=ease(frame/Math.max(1,frames-1)*c.speed/(c.settle_at||1),c.acceleration);
 for(const q of [...(c.emotional_cues||[])].sort((a,b)=>a.frame-b.frame))if(frame>=q.frame){const v=q.transition_frames===0?1:ease((frame-q.frame)/q.transition_frames);for(const [key,n] of Object.entries(q.parameters)){const path=key.split('.'),last=path.pop(),obj=path.reduce((a,k)=>a[k],c);obj[last]+=(n-obj[last])*v;}}
 return {c,p,travel:c.direction*c.travel_px*c.intensity*p,scale:c.base_scale+c.push*c.intensity*p,x:c.composition_px[0]*p*c.intensity,y:(c.composition_px[1]+c.vertical_px)*p*c.intensity};
}
export function protect(c,w,h){
 c=copy(c);const strength=Math.max(c.intensity,...(c.emotional_cues||[]).map(q=>q.parameters.intensity||0)),push=Math.min(c.push,...(c.emotional_cues||[]).map(q=>q.parameters.push??c.push)),travel=Math.max(c.travel_px,...(c.emotional_cues||[]).map(q=>q.parameters.travel_px||0));
 const actor=Math.max(Math.abs(c.layer_displacement.actor),...(c.emotional_cues||[]).map(q=>Math.abs(q.parameters['layer_displacement.actor']||0))),vertical=Math.max(Math.abs(c.vertical_px),...(c.emotional_cues||[]).map(q=>Math.abs(q.parameters.vertical_px||0)));const dx=Math.abs(c.composition_px[0])+travel*actor,dy=Math.abs(c.composition_px[1])+vertical,[ax,ay]=c.anchor;
 const margin=Math.max(dx*strength/(Math.min(ax,1-ax)*w),dy*strength/(Math.min(ay,1-ay)*h));c.base_scale=Math.max(c.base_scale,1,1+margin-push*strength);
 const farMargin=Math.max((Math.abs(c.composition_px[0])+travel*Math.max(c.layer_displacement.far,...(c.emotional_cues||[]).map(q=>q.parameters['layer_displacement.far']||0)))*strength/(Math.min(ax,1-ax)*w),dy*strength*.2/(Math.min(ay,1-ay)*h));c.environment_overscan=Math.max(c.environment_overscan||.04,farMargin-.55*(c.base_scale-1+push*strength)+.005);
 if(c.base_scale>1.6||c.environment_overscan>.6)throw Error('Reduce travel or reframing to keep source margins covered.');return c;
}
function surface(w,h){const c=canvas(w,h);return {canvas:c,ctx:c.getContext('2d',{alpha:true})};}
function masked(target,color,mask,w,h,blur=0){const x=target.ctx;x.resetTransform();x.clearRect(0,0,w,h);x.globalCompositeOperation='source-over';x.filter=blur?`blur(${blur}px)`:'none';x.drawImage(color,0,0,w,h);x.filter='none';if(mask){x.globalCompositeOperation='destination-in';x.drawImage(mask,0,0,w,h);x.globalCompositeOperation='source-over';}}
export async function maskBitmap(blob){
 const image=await createImageBitmap(blob),c=surface(image.width,image.height);c.ctx.drawImage(image,0,0);image.close();const im=c.ctx.getImageData(0,0,c.canvas.width,c.canvas.height);for(let i=0;i<im.data.length;i+=4){im.data[i+3]=im.data[i];im.data[i]=im.data[i+1]=im.data[i+2]=255;}c.ctx.putImageData(im,0,0);return createImageBitmap(c.canvas);
}
export class Compositor{
 constructor(w,h,nativeW,nativeH,frames,scene){Object.assign(this,{w,h,nativeW,nativeH,frames,scene});this.r=w/nativeW;this.src=surface(w,h);this.env=surface(w,h);this.far=surface(w,h);this.mid=surface(w,h);this.actor=surface(w,h);this.layer=surface(w,h);this.mask=surface(w,h);this.broad=surface(w,h);this.output=surface(w,h);}
 draw(sample,alpha,config,frame){
  const {w,h,r}=this,cfg=protect(config,this.nativeW,this.nativeH),{c,p,travel,scale,x,y}=pose(cfg,frame,this.frames),out=this.output.ctx;
  out.resetTransform();out.globalCompositeOperation='source-over';out.filter='none';out.fillStyle='#000';out.fillRect(0,0,w,h);
  this.src.ctx.resetTransform();sample.draw(this.src.ctx,0,0,w,h);
  const transform=(source,s,dx,dy)=>{out.setTransform(s,0,0,s,(1-s)*c.anchor[0]*w+dx*r,(1-s)*c.anchor[1]*h+dy*r);out.drawImage(source,0,0,w,h);out.resetTransform();};
  if(c.mode==='control'){out.drawImage(this.src.canvas,0,0);return this.output.canvas;}
  if(c.mode==='push'){transform(this.src.canvas,scale,0,0);return this.output.canvas;}
  if(!alpha||!this.scene)throw Error('Complete masks and depth are required for dimensional rendering.');
  const {plate,farplate,midplate,middle,near,matrices}=this.scene,registration=matrices?.subarray(frame*6,frame*6+6);
  const registered=(target,image,mask=false)=>{const t=target.ctx;t.resetTransform();t.clearRect(0,0,w,h);if(registration)t.setTransform(registration[0],registration[3],registration[1],registration[4],registration[2]*r,registration[5]*r);t.drawImage(image,0,0,w,h);t.resetTransform();return target.canvas;};
  registered(this.env,plate);
  const a=this.mask.ctx;a.resetTransform();a.clearRect(0,0,w,h);a.drawImage(alpha,0,0,w,h);
  // Keep fine actor alpha untouched; widen only its environmental removal support.
  const b=this.broad.ctx;b.clearRect(0,0,w,h);b.filter=`blur(${Math.max(.5,2*r)}px)`;for(const [dx,dy]of [[0,0],[6*r,0],[-6*r,0],[0,6*r],[0,-6*r],[6*r,6*r],[-6*r,6*r],[6*r,-6*r],[-6*r,-6*r]])b.drawImage(this.mask.canvas,dx,dy);b.filter='none';
  masked(this.layer,this.src.canvas,null,w,h);this.layer.ctx.globalCompositeOperation='destination-out';this.layer.ctx.drawImage(this.broad.canvas,0,0);this.layer.ctx.globalCompositeOperation='source-over';this.env.ctx.drawImage(this.layer.canvas,0,0);
  // Separate backplates prevent foreground outlines surviving on slower planes.
  registered(this.far,farplate);masked(this.layer,this.env.canvas,null,w,h);registered(this.mask,this.scene.middleRemoval,true);this.layer.ctx.globalCompositeOperation='destination-out';this.layer.ctx.drawImage(this.mask.canvas,0,0);this.layer.ctx.globalCompositeOperation='source-over';this.far.ctx.drawImage(this.layer.canvas,0,0);
  registered(this.mid,midplate);masked(this.layer,this.env.canvas,null,w,h);registered(this.mask,this.scene.nearRemoval,true);this.layer.ctx.globalCompositeOperation='destination-out';this.layer.ctx.drawImage(this.mask.canvas,0,0);this.layer.ctx.globalCompositeOperation='source-over';this.mid.ctx.drawImage(this.layer.canvas,0,0);
  const position=k=>-travel*c.layer_displacement[k]+x;
  const environment=(image,mask,s,dx,dy,blur)=>{masked(this.layer,image,mask,w,h,blur*r*p);const t=this.layer.ctx;t.globalCompositeOperation='source-atop';if(c.lighting.background_ev){const gain=2**(c.lighting.background_ev*p);t.fillStyle=gain<=1?`rgba(0,0,0,${1-gain})`:`rgba(255,255,255,${1-1/gain})`;t.fillRect(0,0,w,h);}t.globalCompositeOperation='source-over';transform(this.layer.canvas,s,dx,dy);};
  environment(this.far.canvas,null,1+c.environment_overscan+(scale-1)*.55,position('far'),y*.2,c.focus.far_blur_px);
  registered(this.mask,middle,true);environment(this.mid.canvas,this.mask.canvas,1+(scale-1)*.8,position('middle'),y*.5,c.focus.middle_blur_px);
  registered(this.mask,near,true);environment(this.env.canvas,this.mask.canvas,1+(scale-1)*1.25,position('foreground'),y,c.focus.foreground_blur_px);
  // Apply edge darkening before drawing the locked subject once.
  if(c.lighting.vignette>0){const g=out.createRadialGradient(w*.5,h*.4,w*.1,w*.5,h*.4,h*.8);g.addColorStop(0,'#0000');g.addColorStop(1,`rgba(0,0,0,${c.lighting.vignette*p})`);out.fillStyle=g;out.fillRect(0,0,w,h);}
  masked(this.actor,this.src.canvas,alpha,w,h);out.filter=`brightness(${2**(c.lighting.actor_ev*p)})`;transform(this.actor.canvas,scale,position('actor'),y);out.filter='none';
  if(c.foreground_over_actor){registered(this.mask,near,true);environment(this.env.canvas,this.mask.canvas,1+(scale-1)*1.25,position('foreground'),y,c.focus.foreground_blur_px);}

  return this.output.canvas;
 }
 close(){for(const v of Object.values(this))if(v?.canvas){v.canvas.width=v.canvas.height=1;}}
}
