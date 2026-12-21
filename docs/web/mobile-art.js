// Mobile reel renderer. No player, audio graph, animation clock or studio state.
// The frame supplied by the caller is sampled in place, including when seeking.
(() => {
  'use strict';
  const {min,max,sin,cos,round,PI}=Math;
  const clamp=(x,lo=0,hi=1)=>max(lo,min(hi,x));
  const smooth=x=>{x=clamp(x);return x*x*(3-2*x);};
  const assets=new WeakMap();
  const clear='rgba(0,0,0,0)';
  function rect(g,c,x,y,w,h) {
    g.fillStyle=c; g.fillRect(x,y,w,h);
  }
  function gradient(grad,...values) {
    for (let i=0;i<values.length;i+=2) grad.addColorStop(values[i],values[i+1]);
    return grad;
  }
  function polygon(g,points) {
    g.beginPath();g.moveTo(points[0],points[1]);
    for (let i=2;i<points.length;i+=2) g.lineTo(points[i],points[i+1]);
    g.closePath();
  }
  function paper(g) {
    // A small, fixed tile. Never sample pixels from the user's footage.
    const canvas=typeof OffscreenCanvas==='function'?new OffscreenCanvas(113,113):document.createElement('canvas');
    canvas.width=canvas.height=113;
    const p=canvas.getContext('2d'),image=p.createImageData(113,113),a=image.data;
    let seed=383;
    for (let i=0;i<a.length;i+=4) {
      seed=(Math.imul(seed,1664525)+1013904223)>>>0;
      a[i]=a[i+1]=a[i+2]=seed&0x80000000?255:0;
      a[i+3]=(seed>>>18)&15;
    }
    p.putImageData(image,0,0);
    return g.createPattern(canvas,'repeat');
  }
  function resources(g,w,h,style) {
    const old=assets.get(g.canvas);
    if (old && old.w===w && old.h===h && old.style===style) return old;
    const a={w,h,style};
    a.shade=gradient(g.createLinearGradient(0,.43*h,0,h),0,clear,
      .3,'#05050e19',.61,'#04041574',.83,'#02041662',1,'#06051926');
    if (style==='luz-baja') {
      a.noise=paper(g);
      a.grade=gradient(g.createLinearGradient(0,0,w*.35,h),0,'#ffb65c19',.36,'#ff8c300d',
        .56,'#40160513',.85,'#14160f46',1,'#11130e88');
      a.edge=gradient(g.createRadialGradient(w*.49,h*.37,w*.09,w*.5,h*.45,Math.hypot(w*.5,h*.55)),
        0,clear,.45,clear,.83,'#21100546',1,'#150c07a6');
      a.sun=gradient(g.createRadialGradient(0,0,0,0,0,w*.62),
        0,'#fff2ada6',.18,'#ffb44168',.56,'#ff6a2834',1,'#ff6a2800');
    } else if (style==='ultramar') {
      a.grade=gradient(g.createLinearGradient(0,0,0,h),0,'#0651a23b',.36,clear,
        .68,'#02317f05',1,'#0826676e');
    }
    assets.set(g.canvas,a);
    return a;
  }

  // Use the detected pulse positions, including irregular spacing. When there
  // is no pulse track, use camera drift only, with no synthetic cuts.
  function clock(t,beats,duration) {
    let lo=0,hi=beats?.length||0;
    while(lo<hi) {
      const m=(lo+hi)>>>1;
      if(beats[m]<=t+1e-8)lo=m+1;else hi=m;
    }
    if(!lo)return {i:0,p:0,hit:0,bar:0,drift:t/duration};
    const n=lo-1, prev=beats[n], dt=max(0,t-prev);
    const length=max(.08,(beats[n+1]??(prev+(n?prev-beats[n-1]:.5)))-prev);
    const p=clamp(dt/length);
    return {i:n%8,p,hit:1-smooth(max(p/.58,dt/.29)),bar:((n%4)+p)/4,drift:t/duration};
  }
  function crop(g,v,x,y,w,h,zoom,fx,fy) {
    const sw=v.videoWidth,sh=v.videoHeight;
    const scale=max(w/sw,h/sh)*zoom, a=w/scale,b=h/scale;
    g.drawImage(v,(sw-a)*clamp(fx),(sh-b)*clamp(fy),a,b,x,y,w,h);
  }
  const headroom=v=>v.videoWidth<v.videoHeight ? .22 : .41;

  // BRAVA. Cut from a full take to a tighter lens on the second and fourth
  // pairs of pulses. The side cuts sample a different area of the same take.
  function brava(g,v,t,c,f,a) {
    const {w,h}=a, {i,p,hit}=c;
    const lens=[1,1.012,1.146,1.119,1.025,1.04,1.175,1.082][i];
    const focus=f+.024*sin(t*2.15);
    const z=lens+.028*hit+.011*(1-cos(t*1.6));
    crop(g,v,0,0,w,h,z,focus,headroom(v));
    const coral=i>=4;
    const split=i===2 || i===3 || i===6;
    const span=split?(i===3 ? .116+.056*(1-p) : .154+.024*hit):.042+.018*hit;
    // Paired oblique optical slices leave the centre of the clip intact.
    const both=i===2 || i===6;
    const side=coral?-1:1;
    for (const dir of both?[side,-side]:[side]) {
      g.save();
      if(dir<0){g.translate(w,0);g.scale(-1,1);}
      const x=w*(1-span),lean=w*(split ? .119 : .081);
      const top=x-lean*.53, bottom=x+lean*.47;
      polygon(g,[top,0,w,0,w,h,bottom,h]);g.clip();
      if(dir<0){g.translate(w,0);g.scale(-1,1);}
      crop(g,v,0,0,w,h,1.36+.043*hit,focus+dir*.145,headroom(v)+.10);
      rect(g,dir===1?'#e7ff237c':'#fc472a83',0,0,w,h);
      g.restore();
      if(split) {
        g.save();
        if(dir<0){g.translate(w,0);g.scale(-1,1);}
        const k=max(1,w*.004);
        polygon(g,[top-k,0,top+k,0,bottom+k,h,bottom-k,h]);
        g.fillStyle=dir===1?'#ebff20':'#ff6238';g.fill();g.restore();
      }
    }
  }

  // ULTRAMAR. Upper and lower panoramas retreat on the long downbeat.
  // The hero view occupies at least two thirds of the height in portrait.
  function ultramar(g,v,t,c,f,a) {
    const {w,h}=a, tall=h>w*1.2;
    const slide=.5-.5*cos(PI*c.bar);
    const open=c.i<4?slide:1-slide;
    const fx=f+.038*sin(.59*t);
    const top=round(h*(tall ? .12 : .087)*(1-open));
    const foot=round(h*(tall ? .202 : .15)*(1-.91*open));
    const bottom=h-foot;
    const z=1.008+.06*slide+.009*c.hit;
    crop(g,v,0,top,w,bottom-top,z,fx,headroom(v));
    if (top>0) {
      crop(g,v,0,0,w,top,1.14+.08*slide,fx-.16+.11*sin(.75*t),.025);
      rect(g,'#0b5ac48f',0,0,w,top);
    }
    if (foot>0) {
      crop(g,v,0,bottom,w,foot,1.23-.13*slide,fx+.13-.13*sin(.75*t),.94);
      rect(g,'#023d99a6',0,bottom,w,foot);
    }
    rect(g,a.grade,0,0,w,h);
    const k=max(1,round(w*.005));
    if (top>k) rect(g,'#c4f8fc',0,top-k,w,k);
    if (foot>k) {
      rect(g,'#1647b5',0,bottom,w,k*2);
      rect(g,'#8ff5ee',0,bottom,w,k);
    }
  }

  // LUZ BAJA. A warm, shallow push-in alternates with a wider reverse move.
  // The soft flare travels outside the central area of the shot.
  function cinema(g,v,t,c,f,a) {
    const {w,h}=a;
    const phase=smooth(c.bar), reverse=c.i>=4;
    const zoom=reverse?1.13-.076*phase:1.008+.055*phase;
    crop(g,v,0,0,w,h,zoom+.027*c.drift,f+.026*sin(t*.64),headroom(v));
    rect(g,a.grade,0,0,w,h);
    rect(g,a.edge,0,0,w,h);
    g.save();
    g.translate(w*(-.17+.083*cos(t*.57)),h*(.2+.22*sin(t*.34)));
    g.rotate(-.27);g.scale(.79,1.76);
    g.globalAlpha=.72+.11*cos(t*.72)+.035*c.hit;
    rect(g,a.sun,-w*.63,-w*.63,w*1.26,w*1.26);
    g.restore();
    rect(g,a.noise,0,0,w,h);
  }

  function titleLayout(g,a,raw) {
    const {w,style}=a;
    const value=Array.from(String(raw||'').trim().replace(/\s+/g,' ')).slice(0,40).join('');
    if(!value)return null;
    if(a.label?.value===value)return a.label;
    const energy=style==='brava', calm=style==='luz-baja';
    const face=energy?'800 SIZEpx Barlow, sans-serif':calm?'600 SIZEpx Barlow, sans-serif':
      '800 SIZEpx Archivo, sans-serif';
    const title=energy||calm?value.toUpperCase():value;
    const maxW=w*(energy ? .81 : .84),size=w*(energy ? .187 : calm ? .067 : .113);
    const set=n=>{
      g.font=face.replace('SIZE',n);
      if ('letterSpacing' in g) g.letterSpacing=n*(energy ? -.017 : calm ? .137 : -.036)+'px';
    };
    set(size);
    const width=s=>g.measureText(s).width;
    let lines=[title];
    if (width(title)>maxW*1.27) {
      const chars=Array.from(title);
      let best=Infinity;
      for (let i=1;i<chars.length;i++) {
        const left=chars.slice(0,i).join('').trim(),right=chars.slice(i).join('').trim();
        const cost=max(width(left),width(right))+(chars[i]===' '?0:maxW*.72);
        if(cost<best){best=cost;lines=[left,right];}
      }
    }
    const actual=size*min(1,maxW/max(...lines.map(width),1));
    set(actual);
    return a.label={value,lines,font:g.font,tracking:g.letterSpacing,
      size:actual,width:max(...lines.map(width))};
  }
  function title(g,a,c,raw) {
    const {w,h,style}=a, energetic=style==='brava', calm=style==='luz-baja';
    const label=titleLayout(g,a,raw);
    if(!label)return;
    const {lines,size}=label;
    rect(g,a.shade,0,0,w,h);
    const x=energetic?w*.081:w*.5;
    const y=h*(h>w*1.22 ? .788 : .828);
    g.save();
    g.translate(x,y);
    g.textBaseline='alphabetic';g.textAlign=energetic?'left':'center';
    g.font=label.font;
    if('letterSpacing' in g)g.letterSpacing=label.tracking;
    const base=energetic ? .86 : 1.02;
    if (energetic) {
      g.rotate(-.046);g.transform(1,0,-.105,1,0,0);
      const scale=1+.016*c.hit;g.scale(scale,scale);
    }
    for (let i=0;i<lines.length;i++) {
      const line=lines[i],dy=(i-lines.length+1)*size*base;
      g.fillStyle='#100c196a';g.fillText(line,0,dy+size*.034);
      g.fillStyle=calm?'#ffe3bd':energetic&&i?'#eeff2a':'#fffdf5';
      g.fillText(line,0,dy);
    }
    if (energetic) {
      const sw=min(label.width*.65,.39*w),x0=label.width-sw;
      polygon(g,[x0,size*.05,x0+sw,size*.016,x0+sw-size*.047,size*.097,
        x0+sw*.72,size*.101,x0+sw*.8,size*.123,x0-size*.12,size*.122]);
      g.fillStyle=lines.length>1?'#ff6439':'#eaff28';g.fill();
    } else if(!calm) {
      const length=w*.235;
      g.beginPath();
      for(let j=0;j<=32;j++) {
        const x=(j/32-.5)*length,y=size*.262+sin(j*PI/8-c.bar*2*PI)*w*.006;
        if(j)g.lineTo(x,y);else g.moveTo(x,y);
      }
      g.lineWidth=max(1,w*.005);g.lineCap='round';g.strokeStyle='#87fff6';g.stroke();
    }
    g.restore();
  }
  function draw(g,v,time,options={}) {
    const {width:w,height:h}=g.canvas;
    if(!w||!h||!v?.videoWidth||!v.videoHeight||v.readyState<2)return;
    const style=options.style==='ultramar'||options.style==='luz-baja'?options.style:'brava';
    const duration=options.duration>0?options.duration:15,t=clamp(Number(time)||0,0,duration);
    const f=clamp(Number.isFinite(options.focus)?options.focus:.5);
    const cue=clock(t,options.beats,duration);
    g.save();
    try {
      g.setTransform(1,0,0,1,0,0);g.globalAlpha=1;
      g.globalCompositeOperation='source-over';g.shadowColor='transparent';
      g.imageSmoothingEnabled=true;
      const a=resources(g,w,h,style);
      (style==='brava'?brava:style==='ultramar'?ultramar:cinema)(g,v,t,cue,f,a);
      title(g,a,cue,options.title);
    } finally { g.restore(); }
  }
  window.MobileArt=Object.freeze({draw});
})();
