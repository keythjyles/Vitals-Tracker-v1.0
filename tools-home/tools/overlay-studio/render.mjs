import {getTimelineMetrics,clamp01,easeInCubic,easeOutCubic,easeOutBack,parseLineSegments} from "./model.mjs?v=3";
      function drawSlantedBrushBox(ctx, x, y, w, h, revealProgress = 1, state) {
        if (revealProgress <= 0) return;

        ctx.save();
        const skew = 13; // italic slant offset matching ~14deg italic text
        const drawW = w * revealProgress;

        // Clip horizontally for smooth brush wipe reveal
        ctx.beginPath();
        ctx.rect(x - 24, y - 16, drawW + 48, h + 32);
        ctx.clip();

        // Main warm yellow brush fill (#F4CD2A)
        ctx.fillStyle = '#F4CD2A';
        applyShadow(ctx,state,0.625);

        ctx.beginPath();
        ctx.moveTo(x + skew - 4, y + 2);
        ctx.lineTo(x + w + skew + 6, y - 1);
        ctx.lineTo(x + w - skew + 4, y + h + 2);
        ctx.lineTo(x - skew - 6, y + h - 1);
        ctx.closePath();
        ctx.fill();

        // Subtle secondary marker stroke edge for organic marker texture
        ctx.shadowColor = 'transparent';
        ctx.fillStyle = '#E5B812';
        ctx.beginPath();
        ctx.moveTo(x - skew - 4, y + h - 6);
        ctx.lineTo(x + w - skew + 3, y + h - 4);
        ctx.lineTo(x + w - skew + 1, y + h + 3);
        ctx.lineTo(x - skew - 6, y + h + 1);
        ctx.closePath();
        ctx.fill();

        ctx.restore();
      }

      /**
       * Draw bold condensed italic text with crisp dark outline & drop shadow
       */
      function drawStyledText(ctx, text, x, y, fillColor, strokeWidth = 7, state) {
        ctx.save();
        ctx.lineJoin = 'round';
        ctx.miterLimit = 2;

        // Drop shadow pass
        applyShadow(ctx,state);

        ctx.strokeStyle = '#0D0E12';
        ctx.lineWidth = strokeWidth;
        ctx.strokeText(text, x, y);

        // Crisp fill pass without shadow blur on top
        ctx.shadowColor = 'transparent';
        ctx.fillStyle = fillColor;
        ctx.fillText(text, x, y);
        ctx.restore();
      }

      /**
       * Core Frame Renderer (1080 x 1920)
       */
      export function renderFrame(ctx, state, t, forceBackground = null) {
        const W = ctx.canvas.width;
        const H = ctx.canvas.height;
        const m = getTimelineMetrics(state);

        ctx.clearRect(0, 0, W, H);

        // Optional chroma key fill during export
        if (forceBackground === 'greenscreen') {
          ctx.fillStyle = '#00FF00';
          ctx.fillRect(0, 0, W, H);
        } else if (forceBackground === 'bluescreen') {
          ctx.fillStyle = '#0000FF';
          ctx.fillRect(0, 0, W, H);
        }

        // Compute Unified Group Exit transform (applies to Title + ALL 5 List Items together!)
        let groupAlpha = 1;
        let groupOffsetX = 0;
        let groupOffsetY = 0;
        let groupScale = state.blockScale;

        if (t >= m.exitStartTime) {
          const exitRaw = clamp01((t - m.exitStartTime) / state.exitDuration);
          const exitEase = easeInCubic(exitRaw);

          if (state.groupExitAnim === 'slideDownFade') {
            groupAlpha = 1 - exitEase;
            groupOffsetY = exitEase * 120;
          } else if (state.groupExitAnim === 'slideLeftFade') {
            groupAlpha = 1 - exitEase;
            groupOffsetX = -exitEase * 180;
          } else if (state.groupExitAnim === 'scaleDownFade') {
            groupAlpha = 1 - exitEase;
            groupScale = state.blockScale * (1 - exitEase * 0.14);
          } else {
            // fadeOnly
            groupAlpha = 1 - exitEase;
          }
        }

        if (groupAlpha <= 0.001) return;

        ctx.save();
        ctx.globalAlpha = groupAlpha;

        // Anchor origin at left-aligned list block
        const baseLeftX = state.posX;
        const baseTopY = state.posY;

        ctx.translate(baseLeftX + groupOffsetX, baseTopY + groupOffsetY);
        ctx.scale(groupScale, groupScale);

        // ============================================================
        // 1. RENDER ANIMATED TITLE DIRECTLY ABOVE THE LIST
        // ============================================================
        const titleRaw = state.titleInAnim === 'instant' ? 1 : clamp01(t / state.titleInDur);
        if (state.titleEnabled && titleRaw > 0) {
          const titleEase = easeOutCubic(titleRaw);
          ctx.save();
          ctx.globalAlpha *= state.titleInAnim === 'wipeRight' ? 1 : titleEase;
          if (state.titleInAnim === 'slideUp') ctx.translate(0, (1-titleEase)*38);
          if (state.titleInAnim === 'popScale') {
            const scale = 0.82 + 0.18*easeOutBack(titleRaw); ctx.scale(scale,scale);
          }
          if (state.titleInAnim === 'wipeRight') {
            ctx.beginPath();ctx.rect(-30,-300,880*titleEase,340);ctx.clip();
          }
          ctx.font = `italic 800 ${state.titleSize}px "Barlow Condensed"`;
          ctx.textBaseline = 'alphabetic';
          const words = state.titleText.trim().toUpperCase().split(/\s+/);
          const lines = []; let line='';
          for (const word of words) {
            const next = line ? `${line} ${word}` : word;
            if (line && ctx.measureText(next).width > 820) {lines.push(line);line=word;}
            else line=next;
          }
          if(line) lines.push(line);
          lines.forEach((text,idx) => {
            const y = -(lines.length-1-idx)*state.titleSize*1.06;
            const width=ctx.measureText(text).width;
            ctx.save();if(width>820)ctx.scale(820/width,1);
            const cut = state.titleAccentLastWord && idx===lines.length-1 ? text.lastIndexOf(' ') : -1;
            const prefix=cut<0?'':text.slice(0,cut+1),last=cut<0?text:text.slice(cut+1);
            if(prefix) drawStyledText(ctx,prefix,0,y,'#FFFFFF',6,state);
            drawStyledText(ctx,last,ctx.measureText(prefix).width,y,state.titleAccentLastWord && idx===lines.length-1?'#F5D033':'#FFFFFF',6,state);
            ctx.restore();
          });
          ctx.restore();
        }

        // ============================================================
        // 2. RENDER STAGGERED 5-ITEM NUMBERED LIST
        // ============================================================
        const listStartY = 82;
        const rowSpacing = 112;

        state.items.slice(0,state.listEnabled?state.itemCount:0).forEach((rawItem, idx) => {
          const itemStartTime = m.cues[idx];
          const itemRaw = clamp01((t - itemStartTime) / m.reveals[idx]);
          if (itemRaw <= 0) return;

          const ease = easeOutCubic(itemRaw);
          const pop = easeOutBack(itemRaw);
          const rowY = listStartY + idx * rowSpacing;

          const segments = parseLineSegments(rawItem);
          ctx.font = 'italic 900 72px "Barlow Condensed"';
          let rowWidth=ctx.measureText(`${idx+1}.`).width+22;
          ctx.font = 'italic 800 64px "Barlow Condensed"';
          for(const seg of segments)rowWidth+=ctx.measureText(seg.text).width+(seg.highlight?40:0);
          const rowScale=Math.min(1,800/(rowWidth+24));
          ctx.save();
          ctx.scale(rowScale,1);
          ctx.globalAlpha *= ease;
          // Subtle punchy slide-in from left + settle
          const slideX = (1 - pop) * -36;
          ctx.translate(slideX, rowY);

          // Draw Number ("1.", "2.", etc.)
          ctx.font = 'italic 900 72px "Barlow Condensed", "Oswald", sans-serif';
          ctx.textBaseline = 'alphabetic';
          const numText = `${idx + 1}.`;
          drawStyledText(ctx, numText, 0, 0, '#FFFFFF', 8,state);

          let cursorX = ctx.measureText(numText).width + 22;

          // Draw Text & Highlighted Keyword Box
          ctx.font = 'italic 800 64px "Barlow Condensed", "Oswald", sans-serif';
          segments.forEach((seg) => {
            if (!seg.text) return;
            const segWidth = ctx.measureText(seg.text).width;

            if (seg.highlight) {
              const padX = 16;
              const boxX = cursorX - 4;
              const boxY = -54;
              const boxW = segWidth + padX * 2;
              const boxH = 66;

              // Brush box wipes across slightly after text begins entering
              const brushProgress = clamp01((itemRaw - 0.12) / 0.88);
              drawSlantedBrushBox(ctx, boxX, boxY, boxW, boxH, easeOutCubic(brushProgress),state);

              // Crisp white text with bold dark outline inside the yellow highlight box
              drawStyledText(ctx, seg.text, cursorX + padX - 4, 0, '#FFFFFF', 7.5,state);
              cursorX += boxW + 8;
            } else {
              drawStyledText(ctx, seg.text, cursorX, 0, '#FFFFFF', 7.5,state);
              cursorX += segWidth;
            }
          });

          ctx.restore();
        });

        ctx.restore();
      }


function applyShadow(ctx,s,multiplier=1){
 ctx.shadowColor=`rgba(0,0,0,${s.shadowEnabled?s.shadowOpacity/100*multiplier:0})`;
 ctx.shadowBlur=s.shadowBlur;ctx.shadowOffsetX=s.shadowX;ctx.shadowOffsetY=s.shadowY;
}
export function overlayBounds(ctx,s){
 ctx.save();ctx.font=`italic 800 ${s.titleSize}px "Barlow Condensed"`;
 let lines=1,line='';for(const word of s.titleText.trim().toUpperCase().split(/\s+/)){const next=line?line+' '+word:word;if(line&&ctx.measureText(next).width>820){lines++;line=word;}else line=next;}ctx.restore();
 const top=s.titleEnabled?-s.titleSize*(1.06*(lines-1)+0.85):8,bottom=s.listEnabled?82+(s.itemCount-1)*112+20:20;
 return {x:s.posX,y:s.posY+top*s.blockScale,width:820*s.blockScale,height:(bottom-top)*s.blockScale,top,bottom};
}
