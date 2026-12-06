export const SCHEMA = 'GS-Thumbnail-Project-1';
export const FORMATS = {'9:16':[1080,1920],'16:9':[1920,1080],'1:1':[1080,1080],'4:5':[1080,1350]};
export const FONTS = ['Anton','Bebas Neue','Barlow Condensed','Arial Black','Georgia'];
export const uid = () => crypto.randomUUID();
export const clamp = (v,min,max) => Math.min(max,Math.max(min,Number(v)));
export function freshProject() {
  return {schema:SCHEMA,version:1,name:'My thumbnail',aspect:'9:16',color:'#171b23',snap:true,gridSize:60,
    photo:null,bg:{scale:1,panX:0,panY:0,brightness:100,contrast:100,saturation:100,blur:0,vignette:0},layers:[]};
}
export function newLayer(type,project) {
  const [w,h]=FORMATS[project.aspect];
  const common={id:uid(),type,name:type==='text'?'Headline':type==='shape'?'Backing shape':'Graphic',x:w/2,y:h*.68,
    width:Math.round(w*.82),height:Math.round(h*.18),opacity:type==='shape'?.85:1,visible:true,locked:false};
  if(type==='text')return {...common,text:'YOUR HEADLINE',font:'Anton',size:Math.round(w*.10),color:'#ffffff',align:'center',
    italic:false,uppercase:false,lineHeight:1.05,spacing:0,strokeWidth:0,strokeColor:'#101216',shadow:12,shadowX:0,shadowY:5,shadowColor:'#000000'};
  if(type==='shape')return {...common,shape:'box',fill:'#101216',borderColor:'#ffca61',borderWidth:0,radius:24};
  return {...common,asset:null,keepRatio:true,ratio:1};
}
export function changeAspect(project,aspect) {
  if(!FORMATS[aspect])throw Error('Choose a supported format.');
  const [ow,oh]=FORMATS[project.aspect],[nw,nh]=FORMATS[aspect],sx=nw/ow,sy=nh/oh,s=Math.min(nw,nh)/Math.min(ow,oh);
  for(const l of project.layers){l.x*=sx;l.y*=sy;l.width=clamp(l.width*s,20,8000);l.height=clamp(l.height*s,20,8000);if(l.type==='text')l.size=clamp(l.size*s,8,900);}
  project.bg.panX*=sx;project.bg.panY*=sy;project.aspect=aspect;
}
const color = x => typeof x==='string'&&/^#[0-9a-f]{6}$/i.test(x);
const num = (x,lo,hi) => typeof x==='number'&&Number.isFinite(x)&&x>=lo&&x<=hi;
const assert = (ok,message) => {if(!ok)throw Error(message);};
export function validateProject(input) {
  assert(input?.schema===SCHEMA&&input.version===1,'This is not a supported Thumbnail Studio project.');
  const p=structuredClone(input);delete p.assets;
  assert(FORMATS[p.aspect]&&color(p.color),'Invalid canvas settings.');
  assert(typeof p.name==='string'&&p.name.length<=100&&typeof p.snap==='boolean'&&num(p.gridSize,5,240),'Invalid project settings.');
  assert(Array.isArray(p.layers)&&p.layers.length<=100,'Project supports up to 100 layers.');
  const b=p.bg;assert(b&&num(b.scale,.25,4)&&num(b.panX,-10000,10000)&&num(b.panY,-10000,10000)&&num(b.brightness,0,200)&&num(b.contrast,0,200)&&num(b.saturation,0,200)&&num(b.blur,0,30)&&num(b.vignette,0,100),'Invalid photo settings.');
  const ids=new Set();
  for(const l of p.layers){
    assert(l&&typeof l.id==='string'&&!ids.has(l.id)&&l.id.length<=100,'Duplicate or invalid layer ID.');ids.add(l.id);
    assert(['text','shape','image'].includes(l.type)&&typeof l.name==='string'&&l.name.length<=100,'Invalid layer.');
    assert(num(l.x,-10000,10000)&&num(l.y,-10000,10000)&&num(l.width,20,8000)&&num(l.height,20,8000)&&num(l.opacity,0,1)&&typeof l.locked==='boolean'&&typeof l.visible==='boolean','Invalid layer geometry.');
    if(l.type==='text')assert(typeof l.text==='string'&&l.text.length<=1000&&FONTS.includes(l.font)&&num(l.size,8,900)&&color(l.color)&&['left','center','right'].includes(l.align)&&num(l.lineHeight,.7,2.5)&&num(l.spacing,-10,50)&&num(l.strokeWidth,0,30)&&color(l.strokeColor)&&num(l.shadow,0,80)&&num(l.shadowX,-80,80)&&num(l.shadowY,-80,80)&&color(l.shadowColor)&&typeof l.italic==='boolean'&&typeof l.uppercase==='boolean','Invalid text settings.');
    if(l.type==='shape')assert(['box','slant','gradient','pill','ellipse'].includes(l.shape)&&color(l.fill)&&color(l.borderColor)&&num(l.borderWidth,0,30)&&num(l.radius,0,600),'Invalid shape settings.');
    if(l.type==='image')assert(typeof l.asset==='string'&&num(l.ratio,.001,1000)&&typeof l.keepRatio==='boolean','Invalid image settings.');
  }
  assert(p.photo===null||typeof p.photo==='string','Invalid photo reference.');
  const assets=input.assets;assert(assets&&typeof assets==='object'&&!Array.isArray(assets),'Project is missing its image assets.');
  const referenced=new Set([p.photo,...p.layers.filter(l=>l.type==='image').map(l=>l.asset)].filter(Boolean));
  const cleanAssets={};
  for(const id of referenced){
    const a=assets[id];
    assert(a&&typeof a.name==='string'&&a.name.length<=255&&typeof a.src==='string'&&a.src.length<=45000000&&/^data:image\/(png|jpeg|webp|gif|avif);base64,[a-z0-9+/=]+$/i.test(a.src),'An original image is missing or unsupported.');
    cleanAssets[id]={name:a.name,src:a.src,sha256:typeof a.sha256==='string'?a.sha256:null};
  }
  return {project:p,assets:cleanAssets};
}
