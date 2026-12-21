// Video sleeves for the clip director. The caller owns decoding and transport.
// Each render is a function of one frame, its absolute time and the envelope.
(() => {
  'use strict';
  const {min,max,sin,cos,PI,round}=Math, tau=2*PI;
  const clamp=x=>min(1,max(0,Number(x)||0));
  const rng=seed=>()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  const cache=new WeakMap();
  const clear='#00000000';
  function layer(w,h) {
    const c=document.createElement('canvas');
    c.width=max(1,round(w)); c.height=max(1,round(h));
    return c.getContext('2d');
  }
  function fill(g,c,x,y,w,h) {
    g.fillStyle=c; g.fillRect(x,y,w,h);
  }
  function grad(g,...stops) {
    for (let i=0;i<stops.length;i+=2) g.addColorStop(stops[i],stops[i+1]);
    return g;
  }
  function disc(g,c,x,y,r) {
    g.beginPath(); g.arc(x,y,r,0,tau); g.fillStyle=c; g.fill();
  }
  function rounded(x,y,w,h,r) {
    const path=new Path2D(); path.roundRect(x,y,w,h,r);
    return path;
  }
  function texture(ctx,kind,u) {
    const dots=kind==='dots', n=dots?max(6,round(u*.011)):184;
    const g=layer(n,n);
    if (dots) {
      disc(g,'#0a0a13ad',n*.25,n*.25,n*.15);
      disc(g,'#0a0a13ad',n*.75,n*.75,n*.15);
    } else {
      const rand=rng(5298), pix=g.createImageData(n,n);
      for (let i=0;i<pix.data.length;i+=4) {
        const c=rand()<.52?0:255;
        pix.data[i]=pix.data[i+1]=pix.data[i+2]=c;
        pix.data[i+3]=round(rand()*(kind==='paper'?21:28));
      }
      g.putImageData(pix,0,0);
    }
    return ctx.createPattern(g.canvas,'repeat');
  }
  // The focus control moves the crop along the spare axis. Compensate for
  // headroom when fitting a vertical portrait into a shallower aperture.
  function photo(g,src,x,y,w,h,f,zoom=1) {
    const a=src.videoWidth||src.width,b=src.videoHeight||src.height;
    const z=max(w/a,h/b)*zoom, sw=w/z,sh=h/z;
    const fy=a<b ? f*f*f : f;
    g.drawImage(src,(a-sw)*f,(b-sh)*fy,sw,sh,x,y,w,h);
  }
  function finish(g,a,w,h) {
    fill(g,a.bottom,0,0,w,h);
    fill(g,a.grain,0,0,w,h);
  }

  // FILM. The contact strip changes orientation with the output format.
  // Cache the stock, perforated edges and thin registration marks once.
  function negative(w,h,wide,u) {
    const span=wide?h:w, length=wide?w:h;
    const face=span*(wide ? .795 : .786);
    const run=wide?min(length*.68,span*.81):min(h*.768,w*1.32);
    const rail=span*.085, breadth=face+2*rail, full=length+span*.43;
    const gap=span*.034, step=run+gap;
    const g=layer(breadth,full);
    g.translate(breadth/2,full/2);
    const left=-breadth/2,top=-full/2;
    const strip=grad(g.createLinearGradient(left,0,-left,0),
      0,'#70513c',.003,'#231914',.023,'#130f0d',.5,'#0e0b0b',.96,'#211613',.997,'#38241b',1,'#eed699');
    fill(g,strip,left,top,breadth,full);
    const pitch=span*.099, pw=rail*.5,ph=pitch*.48;
    const rand=rng(3472);
    for (const side of [-1,1]) {
      const mid=side*(face+rail)*.5;
      fill(g,'#e6803e70',mid-side*rail*.397,top,u*.0013,full);
      fill(g,'#ffe9b528',mid+side*rail*.371,top,u*.001,full);
      for (let j=-Math.ceil(full/pitch/2);j<=full/pitch/2;j++) {
        const y=(j+.21)*pitch;
        const hole=rounded(mid-pw/2,y,pw,ph,ph*.21);
        g.fillStyle=grad(g.createLinearGradient(mid,y,mid,y+ph),
          0,'#895b39',.09,'#f1ce94',.19,'#fff3d4',.83,'#f6dab3',1,'#b88d64');
        g.globalAlpha=.77+.2*rand(); g.fill(hole); g.globalAlpha=1;
        g.strokeStyle='#c37e4b66'; g.lineWidth=u*.002;g.stroke(hole);
      }
      for (let j=-1;j<3;j++) {
        const y=step*(j-.5);
        const x=side*face*.493;
        g.fillStyle='#ffab55c9';
        g.beginPath();g.moveTo(x,y-gap*.31);g.lineTo(x-side*gap*.53,y);g.lineTo(x,y+gap*.31);g.fill();
        for(let k=0;k<8;k++) {
          fill(g,'#e37f39ae',x-side*(gap+k*gap*.2),y-gap*.15,
            side*gap*(k%3 ? .06 : .12),gap*.3);
        }
      }
    }
    for(let i=0;i<60;i++) disc(g,'#ffe3bd64',left+rand()*breadth,top+rand()*full,.15+rand()*u*.001);
    const fw=wide?run:face, fh=wide?face:run;
    const window=rounded(-fw/2,-fh/2,fw,fh,u*.014);
    return {stock:g.canvas,breadth,full,window,fw,fh,step,wide};
  }
  function analog(g,v,t,s,p,f,a,w,h,u) {
    const {wide,stock,breadth,full,window,fw,fh,step}=a;
    const angle=(wide ? .049 : -.066)+.009*sin(t*.71);
    const weave=u*.0011;
    fill(g,'#130d0a',0,0,w,h);
    g.globalAlpha=.32;
    fill(g,p[2],0,0,w,h);
    g.globalAlpha=1;
    g.save();
    g.translate(w*.5+weave*sin(14*t),h*(wide ? .507 : .457)+weave*cos(12*t));
    g.rotate(angle);
    g.save();
    if (wide) g.rotate(-PI/2);
    for (const side of [-1,1]) {
      const start=side*breadth*.5, edge=start+side*u*.062;
      const shade=grad(g.createLinearGradient(start,0,edge,0),0,'#080504d0',1,'#08050400');
      fill(g,shade,start,-full/2,edge-start,full);
    }
    g.drawImage(stock,-breadth/2,-full/2,breadth,full);
    g.restore();
    for (const i of [-1,1,0]) {
      g.save();
      g.translate(wide?step*i:0,wide?0:step*i);
      const x=-fw/2,y=-fh/2;
      g.clip(window);
      if (i) {
        const focus=clamp(f+i*.29+.02*sin(.8*t+i));
        photo(g,v,x,y,fw,fh,focus,1.52+.08*i);
        fill(g,'#481c0d79',x,y,fw,fh);
        fill(g,'#0f0b0c49',x,y,fw,fh);
      } else {
        const focus=v.videoWidth<v.videoHeight && fw/fh>.8 ? f**.64 : f;
        photo(g,v,x,y,fw,fh,focus,1.012+.009*sin(t*.49)+.006*s.bass);
        fill(g,'#ffd07e0e',x,y,fw,fh);
      }
      const shade=grad(g.createRadialGradient(0,-fh*.14,0,0,0,Math.hypot(fw,fh)*.5),
        0,clear,.57,clear,.92,'#30150ea1',1,'#120a09c0');
      fill(g,shade,x,y,fw,fh);
      g.lineWidth=u*.008;g.strokeStyle='#120b099c';g.stroke(window);
      g.restore();
    }
    // Narrow warm fog at one edge, modulated slowly without strobing.
    const lx=-fw*.58+u*.026*sin(t*.7),ly=-fh*.14+u*.14*cos(t*.43);
    g.save();g.translate(lx,ly);g.scale(.48,1);
    const r=u*(.62+.095*sin(t*.66)+.025*s.level);
    const fog=grad(g.createRadialGradient(0,0,0,0,0,r),
      0,'#ffec99dc',.18,'#ff9b35ae',.58,'#fc391d52',1,'#fe291500');
    g.globalCompositeOperation='screen';disc(g,fog,0,0,r);
    g.restore();
    g.restore();
    finish(g,a,w,h);
  }

  // ECHO. Cut-paper portrait, two independent ink impressions, overprinted
  // dots and a moving stack of outlines. No per-frame pixel readbacks.
  function edge(path,x,y,x2,y2,n,amount,rand) {
    for (let i=1;i<=n;i++) {
      const q=i/n, jitter=i===n?0:(rand()-.5)*amount;
      path.lineTo(x+(x2-x)*q+jitter,y+(y2-y)*q+jitter*.5);
    }
  }
  function paper(w,h) {
    const rand=rng(8109),path=new Path2D();
    path.moveTo(-w*.5,h*.44);
    edge(path,-w*.5,h*.44,-w*.43,-h*.35,100,w*.013,rand);
    path.bezierCurveTo(-w*.12,-h*.57,w*.32,-h*.52,w*.5,-h*.34);
    edge(path,w*.5,-h*.34,w*.41,h*.32,102,w*.019,rand);
    edge(path,w*.41,h*.32,-w*.5,h*.44,110,h*.012,rand);
    path.closePath();
    return path;
  }
  function burst(g,x,y,r,c,angle) {
    g.save();g.translate(x,y);g.rotate(angle);g.fillStyle=c;
    g.beginPath();g.moveTo(0,-r);
    for(let i=0;i<4;i++) {
      g.quadraticCurveTo(r*.06,-r*.06,r,0);g.rotate(PI/2);
    }
    g.closePath();g.fill();g.restore();
  }
  function popAssets(w,h,u,g) {
    const pw=min(w*.76,h*.69), ph=min(h*.874,w*1.29);
    return {pw,ph,cut:paper(pw,ph),dots:texture(g,'dots',u),
      stamp:layer(min(480,pw),min(480,pw)*ph/pw)};
  }
  function impression(g,v,f,base,accent) {
    const w=g.canvas.width,h=g.canvas.height;
    photo(g,v,0,0,w,h,f,1.19);
    g.globalCompositeOperation='color';
    fill(g,'#888',0,0,w,h);
    g.globalCompositeOperation='multiply';
    fill(g,accent,0,0,w,h);
    g.globalCompositeOperation='screen';
    fill(g,base,0,0,w,h);
    g.globalCompositeOperation='source-over';
  }
  function echo(g,v,t,s,p,f,a,w,h,u) {
    const {pw,ph,cut,dots,stamp}=a;
    const x=w*.5, y=h*.435, phase=.38*t;
    fill(g,p[0],0,0,w,h);
    const r=u*(.49+.015*s.bass);
    if (h>w*1.25) {
      g.globalAlpha=.38;
      disc(g,p[2],w*.68,h*.55,u*.572);
      g.globalAlpha=1;
    }
    disc(g,p[2],x+u*.124*cos(phase),y-u*.03,r);
    fill(g,dots,0,0,w,h);
    for(let i=1;i<=7;i++) {
      const amplitude=clamp(s.bands[i*4]);
      g.lineWidth=max(.8,u*.0022);
      g.strokeStyle=i===3?p[1]:'#fff9e26b';
      g.beginPath();
      g.ellipse(x,y,u*(.51+i*.041+amplitude*.022),u*(.24+i*.034),-.52+.08*cos(phase),0,tau);
      g.stroke();
    }
    const dx=min(w*.327,u*.566);
    for(const side of [-1,1]) {
      const ink=side<0?p[1]:p[2];
      const center=x+side*(dx+u*(.026*sin(phase*2+side)+.035*s.bass));
      const top=y+u*.067*sin(phase*2.7+side)+u*.037;
      g.save();g.translate(center,top);
      g.rotate(side*.15+.063*sin(phase*2));
      g.scale(side<0?-.96:.96,.94+.024*s.level);
      impression(stamp,v,clamp(f+.09*side),p[0],ink);
      g.lineWidth=u*.017;g.strokeStyle=ink;g.stroke(cut);
      g.clip(cut);
      g.drawImage(stamp.canvas,-pw/2,-ph/2,pw,ph);
      g.globalAlpha=.7;fill(g,dots,-pw/2,-ph/2,pw,ph);
      g.restore();
    }
    // An offset paper edge, a dark keyline and the original full-colour take.
    g.save();
    g.translate(x+u*.009*sin(t*.67),y+.015*u*cos(t*.84));
    g.rotate(-.061+.021*cos(phase));
    const zoom=1+.016*s.bass;
    g.scale(zoom,zoom);
    g.save();g.translate(-u*.019,u*.024);
    g.fillStyle=p[0];g.fill(cut);g.restore();
    g.lineJoin='round';g.lineWidth=.024*u;g.strokeStyle='#fff7e2';g.stroke(cut);
    g.clip(cut);
    photo(g,v,-pw/2,-ph/2,pw,ph,f,1.025);
    g.restore();
    const rotation=.23+.17*sin(t*.48);
    burst(g,x+pw*.427,y-ph*.315,u*(.084+.016*s.hit),p[1],rotation);
    burst(g,x+pw*.566,y-ph*.383,u*.031,'#fff9e9',rotation);
    burst(g,x-pw*.51,y+ph*.055,u*(.044+.009*s.high),'#fff9e9',-.28);
    finish(g,a,w,h);
  }
  function draw(g,v,style,time,signal,palette,focus=.5) {
    const {width:w,height:h}=g.canvas, u=min(w,h);
    if (!u) return;
    const film=style==='film', p=palette||['#162124','#f6ff33','#f6582e'];
    const key=[w,h,style].join(':');
    const t=Number.isFinite(time)?time:0,f=clamp(focus);
    const s={level:clamp(signal?.level),bass:clamp(signal?.bass),hit:clamp(signal?.hit),
      high:clamp(signal?.high),bands:signal?.bands||[]};
    g.save();
    try {
      g.setTransform(1,0,0,1,0,0);g.globalAlpha=1;g.globalCompositeOperation='source-over';
      g.shadowColor='transparent';g.imageSmoothingEnabled=true;
      if (!v?.videoWidth || !v.videoHeight || v.readyState<2) {fill(g,p[0],0,0,w,h);return;}
      let a=cache.get(g.canvas);
      if (!a || a.key!==key) {
        a=film?negative(w,h,w>h*1.12,u):popAssets(w,h,u,g);
        a.key=key;
        a.grain=texture(g,film?'film':'paper',u);
        a.bottom=grad(g.createLinearGradient(0,0,0,h),0,clear,.42,clear,.72,'#09050942',
          .89,'#07040a96',1,'#060408be');
        cache.set(g.canvas,a);
      }
      (film?analog:echo)(g,v,t,s,p,f,a,w,h,u);
    } finally { g.restore(); }
  }
  window.Looks=Object.freeze({draw});
})();
