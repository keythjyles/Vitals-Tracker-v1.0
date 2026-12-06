import {FORMATS} from './model.mjs?v=R1';
export function fontString(l){return `${l.italic||l.font==='Barlow Condensed'?'italic ':''}${l.font==='Barlow Condensed'?900:l.font==='Georgia'||l.font==='Arial Black'?700:400} ${l.size}px "${l.font}"`;}
function measure(ctx,text,l){return ctx.measureText(text).width+Math.max(0,Array.from(text).length-1)*l.spacing;}
export function textLayout(ctx,l){
  ctx.save();ctx.font=fontString(l);const lines=[];
  for(const paragraph of (l.uppercase?l.text.toUpperCase():l.text).split('\n')){
    if(!paragraph){lines.push('');continue;}
    let line='';
    for(const word of paragraph.split(/(\s+)/)){
      if(line&&measure(ctx,line+word,l)>l.width){lines.push(line.trimEnd());line='';}
      if(measure(ctx,word,l)>l.width){for(const char of Array.from(word)){if(line&&measure(ctx,line+char,l)>l.width){lines.push(line);line='';}line+=char;}}
      else line+=!line?word.trimStart():word;
    }
    lines.push(line.trimEnd());
  }
  const step=l.size*l.lineHeight,height=Math.max(1,lines.length)*step;
  ctx.restore();return {lines,step,height};
}
export function bounds(ctx,l){return {left:l.x-l.width/2,top:l.y-(l.type==='text'?textLayout(ctx,l).height:l.height)/2,width:l.width,height:l.type==='text'?textLayout(ctx,l).height:l.height};}
function rounded(ctx,x,y,w,h,r){ctx.beginPath();ctx.roundRect(x,y,w,h,Math.min(r,w/2,h/2));}
function textLine(ctx,line,x,y,l){
  if(l.spacing===0){if(l.strokeWidth)ctx.strokeText(line,x,y);ctx.fillText(line,x,y);return;}
  for(const char of Array.from(line)){if(l.strokeWidth)ctx.strokeText(char,x,y);ctx.fillText(char,x,y);x+=ctx.measureText(char).width+l.spacing;}
}
export function drawProject(ctx,p,images){
  const [w,h]=FORMATS[p.aspect];ctx.save();ctx.clearRect(0,0,w,h);ctx.fillStyle=p.color;ctx.fillRect(0,0,w,h);
  const photo=images.get(p.photo);
  if(photo){ctx.save();const s=Math.max(w/photo.width,h/photo.height)*p.bg.scale,dw=photo.width*s,dh=photo.height*s;
    ctx.filter=`brightness(${p.bg.brightness}%) contrast(${p.bg.contrast}%) saturate(${p.bg.saturation}%) blur(${p.bg.blur}px)`;
    ctx.drawImage(photo,(w-dw)/2+p.bg.panX,(h-dh)/2+p.bg.panY,dw,dh);ctx.restore();}
  if(p.bg.vignette){const r=Math.hypot(w,h)/2,g=ctx.createRadialGradient(w/2,h/2,r*.25,w/2,h/2,r);g.addColorStop(0,'#0000');g.addColorStop(1,`rgba(0,0,0,${p.bg.vignette/100})`);ctx.fillStyle=g;ctx.fillRect(0,0,w,h);}
  for(const l of p.layers){if(!l.visible)continue;ctx.save();ctx.globalAlpha=l.opacity;const b=bounds(ctx,l),x=b.left,y=b.top;
    if(l.type==='image'){const img=images.get(l.asset);if(img)ctx.drawImage(img,x,y,l.width,l.height);}
    if(l.type==='shape'){
      ctx.fillStyle=l.fill;ctx.strokeStyle=l.borderColor;ctx.lineWidth=l.borderWidth;
      if(l.shape==='gradient'){const g=ctx.createLinearGradient(0,y,0,y+l.height);g.addColorStop(0,l.fill+'00');g.addColorStop(1,l.fill);ctx.fillStyle=g;}
      if(l.shape==='ellipse'){ctx.beginPath();ctx.ellipse(l.x,l.y,l.width/2,l.height/2,0,0,Math.PI*2);}
      else if(l.shape==='slant'){const d=Math.min(l.width*.12,l.height*.4);ctx.beginPath();ctx.moveTo(x+d,y);ctx.lineTo(x+l.width,y);ctx.lineTo(x+l.width-d,y+l.height);ctx.lineTo(x,y+l.height);ctx.closePath();}
      else rounded(ctx,x,y,l.width,l.height,l.shape==='pill'?Math.min(l.width,l.height)/2:l.radius);
      ctx.fill();if(l.borderWidth)ctx.stroke();
    }
    if(l.type==='text'){
      const layout=textLayout(ctx,l);ctx.font=fontString(l);ctx.textBaseline='middle';ctx.textAlign='left';ctx.fillStyle=l.color;ctx.strokeStyle=l.strokeColor;ctx.lineWidth=l.strokeWidth*2;ctx.lineJoin='round';
      ctx.shadowColor=l.shadowColor;ctx.shadowBlur=l.shadow;ctx.shadowOffsetX=l.shadowX;ctx.shadowOffsetY=l.shadowY;
      layout.lines.forEach((line,i)=>{const len=measure(ctx,line,l),tx=l.align==='left'?x:l.align==='right'?x+l.width-len:l.x-len/2;textLine(ctx,line,tx,y+layout.step*(i+.5),l);});
    }
    ctx.restore();
  }
  ctx.restore();
}
export function drawEditor(ctx,p,images,view,selected,scale=1){
  drawProject(ctx,p,images);if(view.clean)return;const [w,h]=FORMATS[p.aspect];ctx.save();
  if(view.grid){ctx.strokeStyle='#ffffff20';ctx.lineWidth=1/scale;ctx.beginPath();for(let x=p.gridSize;x<w;x+=p.gridSize){ctx.moveTo(x,0);ctx.lineTo(x,h);}for(let y=p.gridSize;y<h;y+=p.gridSize){ctx.moveTo(0,y);ctx.lineTo(w,y);}ctx.stroke();}
  if(view.safe){ctx.strokeStyle='#ffffff99';ctx.lineWidth=1/scale;ctx.setLineDash([6/scale,5/scale]);ctx.strokeRect(w*.05,h*.05,w*.9,h*.9);ctx.setLineDash([]);}
  if(selected?.visible){const b=bounds(ctx,selected);ctx.strokeStyle=selected.locked?'#98a6ba':'#ffca61';ctx.lineWidth=2/scale;ctx.setLineDash([7/scale,5/scale]);ctx.strokeRect(b.left,b.top,b.width,b.height);ctx.setLineDash([]);
    if(!selected.locked){ctx.beginPath();ctx.arc(b.left+b.width,b.top+b.height,7/scale,0,Math.PI*2);ctx.fillStyle='#ffca61';ctx.fill();ctx.lineWidth=2/scale;ctx.strokeStyle='#171b23';ctx.stroke();}
  }
  ctx.restore();
}
