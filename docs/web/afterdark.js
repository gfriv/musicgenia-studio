// Self-contained cover art for the clip renderer. All motion is a function
// of the requested time and the current audio sample, including after a seek.
(() => {
  'use strict';
  const {min,max,abs,round,floor,sin,cos,pow,PI}=Math,TAU=2*PI;
  const cache=new WeakMap();
  const clamp=x=>min(1,max(0,x||0));
  const mix=(a,b,t)=>a.map((v,k)=>round(v+(b[k]-v)*t));
  const ink=(c,a=1)=>'rgba('+c.join(',')+','+a+')';
  const black=[4,5,11],white=[255,251,242];
  const hex=value=>{
    const raw=value.slice(1),s=raw.length===3?raw.replace(/./g,x=>x+x):raw;
    return [0,2,4].map(i=>parseInt(s.slice(i,i+2),16)||0);
  };
  const rng=seed=>()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  function layer(w,h=w) {
    w=max(1,round(w));h=max(1,round(h));
    const c=typeof OffscreenCanvas==='function'?new OffscreenCanvas(w,h):document.createElement('canvas');
    if(c.width!==w)c.width=w;
    if(c.height!==h)c.height=h;
    return c.getContext('2d');
  }
  function gradient(grad,stops) {
    stops.forEach((s,i)=>Array.isArray(s)?grad.addColorStop(s[0],s[1]):grad.addColorStop(i/(stops.length-1),s));
    return grad;
  }
  const lin=(g,x,y,u,v,...stops)=>gradient(g.createLinearGradient(x,y,u,v),stops);
  const rad=(g,x,y,r,...stops)=>gradient(g.createRadialGradient(x,y,0,x,y,r),stops);
  function box(g,x,y,w,h,fill,r=0,border=null,d=1) {
    if(!r&&!border){g.fillStyle=fill;g.fillRect(x,y,w,h);return}
    g.beginPath();g.roundRect(x,y,w,h,r);
    if(fill){g.fillStyle=fill;g.fill()}
    if(border){g.strokeStyle=border;g.lineWidth=d;g.stroke()}
  }
  function disc(g,x,y,r,fill,border=null,d=1) {
    g.beginPath();g.arc(x,y,r,0,TAU);
    if(fill){g.fillStyle=fill;g.fill()}
    if(border){g.strokeStyle=border;g.lineWidth=d;g.stroke()}
  }
  function line(g,x,y,u,v,c,width=1) {
    g.strokeStyle=c;g.lineWidth=width;g.beginPath();g.moveTo(x,y);g.lineTo(u,v);g.stroke();
  }
  function poly(g,fill,pts,stroke=null,d=1) {
    g.beginPath();g.moveTo(pts[0],pts[1]);
    for(let i=2;i<pts.length;i+=2)g.lineTo(pts[i],pts[i+1]);
    g.closePath();
    if(fill){g.fillStyle=fill;g.fill()}
    if(stroke){g.strokeStyle=stroke;g.lineWidth=d;g.stroke()}
  }
  function glow(g,x,y,r,c,a) {
    box(g,x-r,y-r,2*r,2*r,rad(g,x,y,r,ink(c,a),[.39,ink(c,a*.39)],ink(c,0)));
  }
  function bulb(c) {
    const g=layer(128);
    glow(g,64,64,64,c,.86);
    glow(g,64,64,26,c,.89);
    glow(g,64,64,11,white,.97);
    return g.canvas;
  }
  function flash(g,image,x,y,w,h=w) {
    g.drawImage(image,x-w*.5,y-h*.5,w,h);
  }
  function grain(g,w,h,seed,strength) {
    const random=rng(seed),p=layer(174),a=p.createImageData(174,174);
    for(let i=0;i<a.data.length;i+=4) {
      a.data[i]=a.data[i+1]=a.data[i+2]=random()<.52?0:255;
      a.data[i+3]=random()*strength;
    }
    p.putImageData(a,0,0);box(g,0,0,w,h,g.createPattern(p.canvas,'repeat'));
  }
  function shade(w,h) {
    const g=layer(w,h);
    box(g,0,0,w,h,rad(g,w*.5,h*.39,Math.hypot(w*.53,h*.57),'#02010a00',[.54,'#02010a00'],'#02010a96'));
    box(g,0,h*.53,w,h*.47,lin(g,0,h*.53,0,h,'#03020b00',[.38,'#03020b4f'],[.71,'#03020ba1'],'#03020bce'));
    return g.canvas;
  }

  // -------------------------------------------------- Night road
  // A band of faceted mountain faces, with different horizons for parallax.
  function ridge(w,h,k,near,far,hot,cold) {
    const rnd=rng(1961+k*211),width=round(w*1.35),height=round(.444*h);
    const g=layer(width,height),n=116,step=width/n,points=[];
    const base=height-h*.028+k*h*.009;
    let jitter=0;
    for(let i=0;i<=n;i++) {
      const x=i*step,z=i/n,dist=abs(z-.5)*2;
      jitter=.72*jitter+(rnd()-.49)*.013;
      const peaks=.067+.039*sin(z*31+1.4*k)+.019*sin(z*55+3*k)+.027*sin(z*17.4+k);
      const amp=(.99+.17*k)*(.15+.81*pow(dist,.8))*(peaks+.068+jitter)+.014*rnd();
      const y=base-(amp-.034)*h;
      points.push({x,y});
    }
    g.beginPath();g.moveTo(0,height);
    for(const p of points)g.lineTo(p.x,p.y);
    g.lineTo(width,height);g.closePath();g.save();g.clip();
    const dark=mix(near,black,.33*k),light=mix(far,near,.29*k);
    box(g,0,0,width,height,lin(g,0,height-.15*h,0,height,ink(dark),ink(light)));
    // Triangulated facets slope towards the vanishing point. Each mountain
    // catches warm light on the side facing the sunset.
    for(let i=0;i<n;i++) {
      const p=points[i],q=points[i+1];
      const side=i>n/2?-1:1,depth=max(.04*h,height-p.y);
      const u=p.x+side*(.35+.8*rnd())*depth;
      const intensity=clamp(.05+.9*side*(q.y-p.y)/step);
      poly(g,ink(i%3===0?cold:hot,(.055+.28*intensity)*(.99-.16*k)),[p.x,p.y,q.x,q.y,u,height]);
      if(i%3===0)line(g,p.x,p.y,u,height,ink(cold,.1+.12*rnd()),w*.00085);
    }
    // Very fine contour light, broken into short sections along the slopes.
    g.restore();
    g.lineJoin='round';
    for(let j=0;j<7;j++){
      g.beginPath();
      const f=1-pow(1-j/8,1.36);
      for(const p of points)g.lineTo(p.x+(width*.5-p.x)*f*.105,p.y*(1-f)+height*f);
      g.strokeStyle=ink(j===0?mix(hot,white,.28):cold,(j===0 ? .37 : .16)*(1-.11*k));
      g.lineWidth=max(.38,h*(j===0 ? .001 : .00065));g.stroke();
    }
    return g.canvas;
  }
  function horizon(w,h,p) {
    const [bg,primary,accent]=p;
    const hot=mix([255,49,121],accent,.36),cold=mix([66,87,255],primary,.31);
    const glowColor=mix(primary,[255,159,61],.67);
    const violet=mix([84,24,128],bg,.36);
    const sun=mix([255,247,143],primary,.32);
    const rnd=rng(81557),s=layer(w,h*.43+1),h0=.425*h,cx=w*.514;
    const r=min(.265*w,.174*h),cy=h0-r*.86;
    const zenith=mix(bg,[8,5,31],.68);
    box(s,0,0,w,h,lin(s,0,0,0,h,[0,ink(zenith)],[.154,ink(mix(violet,zenith,.45))],
      [.295,ink(mix(violet,hot,.31))],[.371,ink(hot)],[.421,ink(glowColor)],
      [.447,ink(violet)],[.52,'#120d2a'],[1,'#070615']));
    glow(s,cx,cy,r*2.35,hot,.72);
    glow(s,cx,cy,r*1.38,glowColor,.67);
    const stars=[];
    for(let i=0;i<530;i++) {
      const x=w*rnd(),y=h*.335*rnd();
      if(Math.hypot(x-cx,y-cy)<r*1.04)continue;
      const size=(.32+pow(rnd(),11)*1.28)*min(w,h)/720;
      disc(s,x,y,max(.29,size),ink(i%3?white:primary,clamp((.9-y*2.44/h)*(.38+rnd()))));
      if(i%24===0&&y<h*.24)stars.push([x,y,.6+rnd()*1.7,rnd()*TAU]);
    }
    // Silk-screen slits increase in height towards the bottom of the sun.
    s.save();s.beginPath();s.arc(cx,cy,r,0,TAU);s.clip();
    const sunFill=lin(s,0,cy-r,0,cy+r,ink(sun),[.35,ink(glowColor)],[.66,ink(mix([255,72,49],accent,.24))],ink(hot));
    box(s,cx-r,cy-r,2*r,r*.737,sunFill);
    for(let j=0;j<10;j++) {
      const step=.132*r;
      box(s,cx-r,cy-r*.25+j*step,2*r,step*(.94-j*.079),sunFill);
    }
    s.restore();
    for(let j=0;j<52;j++){
      const x=w*rnd(),y=h0-.15*h*rnd(),length=w*(.025+.29*rnd());
      box(s,x-length/2,y,length,max(.45,h*.0016*rnd()),lin(s,x-length/2,y,x+length/2,y,
        ink(white,0),ink(white,.08+.17*rnd()),ink(white,0)));
    }
    grain(s,w,h,6157,9);
    const mountains=[
      ridge(w,h,0,violet,mix(violet,hot,.54),hot,primary),
      ridge(w,h,1,mix(cold,black,.6),violet,hot,cold),
      ridge(w,h,2,mix(black,cold,.13),mix(black,violet,.34),cold,primary)
    ];
    const asphalt=lin(s,0,h0,0,h,[0,ink(hot)],[.035,'#472043'],[.12,'#201631'],[.44,'#141225'],[1,'#0c0b19']);
    const verge=lin(s,0,h0,0,h,ink(mix(violet,hot,.41)),[.16,ink(mix(violet,black,.69))],'#0a091a');
    const haze=layer(w,.14*h),mh=haze.canvas.height;
    box(haze,0,0,w,mh,lin(haze,0,0,0,mh,ink(hot,0),[.285,ink(mix(violet,hot,.3),.95)],
      [.56,ink(mix(hot,violet,.68),.47)],[.82,ink(hot,.1)],ink(hot,0)));
    // Two distant groups of buildings fade into the lights at road level.
    const city=lin(haze,0,.05*mh,0,.55*mh,ink(zenith,.86),[.55,ink(zenith,.76)],ink(zenith,0));
    for(let x0=-3;x0<w;) {
      const b=max(.7,w*(.0028+.009*rnd()));
      const x=x0/w,z=abs(x-.5);
      const cluster=Math.exp(-((z-.207)**2)*128);
      const y0=mh*(.352-rnd()*.08-cluster*(.06+.24*pow(rnd(),2)));
      box(haze,x0,y0,b+.8,.55*mh-y0,city);
      if(rnd()<.15)line(haze,x0+b*.4,y0,x0+b*.4,y0-.053*mh,ink(zenith,.68),.69);
      const windows=rnd()<.4?hot:primary;
      for(let y=y0+2;y<mh*.356;y+=2.6){
        if(rnd()<.29)box(haze,x0+.16*b,y,max(.7,.61*b),.82,ink(windows,.58));
      }
      if(rnd()>.32)box(haze,x0,mh*.355,.68,mh*.053*rnd(),ink(windows,.36));
      x0+=b;
    }
    box(haze,0,mh*.28,w,mh*.44,lin(haze,0,mh*.28,0,mh*.72,
      ink(hot,0),[.35,ink(hot,.35)],ink(violet,0)));
    haze.save();haze.scale(1,mh/w*.42);
    glow(haze,w*.51,w*1.06,w*.41,glowColor,.67);haze.restore();
    return {stage:s.canvas,w,h,stars,mountains,r,cx,cy,h0,primary,hot,asphalt,verge,haze:haze.canvas,
      white:bulb(white),sun:bulb(glowColor),flares:[bulb(primary),bulb(hot)],shade:shade(w,h),
      rows:Array.from({length:65},()=>({})),outline:[]};
  }
  const curve=z=>4.65*sin(z*.042+.93)+1.57*sin(z*.103+.48)+.58*sin(z*.152-1.6);
  function strip(g,rows,a,b,color) {
    g.fillStyle=color;g.beginPath();
    for(let i=0;i<rows.length;i++){
      const p=rows[i];g.lineTo(p.x+p.k*a,p.y);
    }
    for(let i=rows.length-1;i>=0;i--){
      const p=rows[i];g.lineTo(p.x+p.k*b,p.y);
    }
    g.closePath();g.fill();
  }
  function section(g,p,q,l,r,color) {
    poly(g,color,[p.x+l*p.k,p.y,p.x+r*p.k,p.y,q.x+r*q.k,q.y,q.x+l*q.k,q.y]);
  }
  function drive(g,a,t,s) {
    const {w,h,h0,r,cx,cy,stars,mountains,hot,primary,rows}=a;
    const travel=t*16.8+.66*sin(.82*t),cx0=curve(travel);
    const yaw=(curve(travel+13)-cx0)/13;
    const sway=.082*sin(travel*.095)+.025*sin(travel*.253);
    const focal=min(w*.977,h*1.24);
    g.drawImage(a.stage,0,0);
    g.globalCompositeOperation='lighter';
    for(const [x,y,speed,phase] of stars) {
      g.globalAlpha=(.44+.27*cos(phase+t*speed))*(.48+.38*s.high);
      const size=min(w,h)*.021;
      flash(g,a.white,x,y,size);
      flash(g,a.white,x,y,size*.18,size*1.89);
    }
    g.globalAlpha=.16+.18*s.level;
    flash(g,a.sun,cx,cy-.46*r,r*(3.25+.3*s.bass),r*1.3);
    g.globalCompositeOperation='source-over';g.globalAlpha=1;
    for(let j=0;j<mountains.length;j++){
      const image=mountains[j],shift=(.046+.083*j)*w*yaw;
      g.drawImage(image,(w-image.width)*.5-shift,0);
    }
    box(g,0,floor(h0),w,h-floor(h0),a.verge);
    // Fixed world-space slices of a winding road. Project each point from
    // the moving eye, looking along a secant of the centre line ahead.
    const start=floor(travel/1.76);
    const outline=a.outline;
    outline.length=0;
    for(let i=0;i<rows.length;i++){
      const p=rows[i],index=start+3+i,z=index*1.76-travel;
      const distance=curve(index*1.76)-cx0-yaw*z+sway;
      p.k=focal/z;p.x=w*.5+p.k*distance;
      p.y=h0+h*(3.84+.035*s.bass)/z;
      p.index=index;
      // Distant samples project to a fraction of a pixel. Decimate by world
      // index so the selected vertices stay stable as the camera passes.
      if(i<14||i===rows.length-1||index%(i<32?2:4)===0)outline.push(p);
    }
    drawRoad(g,a,s,rows,outline);
    streetLights(g,a,s,rows);
  }
  function drawRoad(g,a,s,rows,outline) {
    const {w,hot,primary}=a;
    // The projected grid converges at the same horizon as the road.
    g.lineWidth=max(.55,w*.0011);
    for(let side of [-1,1]) {
      g.beginPath();g.strokeStyle=ink(side>0?hot:primary,.26);
      for(let j=2;j<=11;j++) {
        const offset=j*2.24*side;
        g.moveTo(w*.5+(outline[0].x-w*.5)*.49+outline[0].k*offset,outline[0].y);
        for(const p of outline)g.lineTo(w*.5+(p.x-w*.5)*.49+p.k*offset,p.y);
      }
      g.stroke();
    }
    for(let j=0;j<rows.length-1;j++){
      const p=rows[j];
      if(p.index%2===0)line(g,0,p.y,w,p.y,ink(hot,.09+.4*min(1,16*p.k/w)),max(.5,p.k*.015));
    }
    strip(g,outline,-4.06,4.06,a.asphalt);
    const colors=[primary,hot];
    for(let j=0;j<2;j++) {
      const side=j?1:-1,c=colors[j];
      strip(g,outline,3.83*side,4.16*side,ink(c,.27));
      strip(g,outline,3.99*side,4.065*side,ink(c,.98));
      strip(g,outline,4.024*side,4.05*side,'#fff7ee');
      strip(g,outline,3.52*side,3.58*side,'#fff0ea95');
      strip(g,outline,3.06*side,3.51*side,ink(c,.064));
      strip(g,outline,.26*side,1.61*side,ink(c,.041));
    }
    for(let j=rows.length-2;j>=0;j--){
      const p=rows[j],q=rows[j+1];
      if((p.index%6+6)%6<3) {
        section(g,p,q,-.043,.043,'#fff7e2eb');
        section(g,p,q,-.11,.11,'#eacccc26');
      }
      if(p.index%3===0) {
        section(g,p,q,-3.96,-3.67,ink(primary,.8));
        section(g,p,q,3.96,3.67,ink(hot,.8));
      }
      if(j<52) {
        // Fractured, coloured light in the wet road surface.
        const k=p.k,amount=.05+.13*s.level;
        const x=p.x+sin(p.index*17.23)*k*.64;
        line(g,x-.8*k,p.y,x+.63*k,p.y,ink(a.hot,amount),max(.48,k*.018));
        line(g,x-1.25*k,p.y-.016*k,x+.1*k,p.y-.016*k,ink(primary,amount*.65),max(.5,k*.008));
      }
    }
  }
  function streetLights(g,a,s,rows) {
    const {w,h,h0,primary,hot}=a;
    const colors=[primary,hot];
    // Pairs of luminous mile markers and swept-back overhead lights.
    for(let j=rows.length-1;j>=0;j--){
      const p=rows[j];
      if(p.index%4||j>60)continue;
      const k=p.k,tall=p.index%16===0;
      for(let side=0;side<2;side++) {
        const direction=side?1:-1,c=colors[side];
        const x=p.x+direction*k*(tall?5.39:4.29),y=p.y;
        if(x<-2*k||x>w+2*k)continue;
        const band=s.bands[abs(p.index/4+side*11)%36]||0;
        const height=k*(tall?4.65:.58);
        line(g,x,y,x,y-height,'#0a0817',max(.75,k*(tall?.092:.07)));
        line(g,x-direction*k*.03,y,x-direction*k*.03,y-height,ink(c,.54),max(.38,k*.014));
        if(tall) {
          const endX=x-direction*1.38*k,endY=y-height-.52*k;
          line(g,x,y-height,endX,endY,'#0e0716',k*.085);
          line(g,endX,endY,endX+direction*.75*k,endY+.28*k,ink(c),k*.088);
          line(g,endX,endY,endX+direction*.75*k,endY+.28*k,'#ffffff',k*.035);
          g.globalCompositeOperation='lighter';
          g.globalAlpha=.72+.23*band;
          flash(g,a.flares[side],endX+direction*.34*k,endY+.12*k,3.75*k,1.86*k);
          flash(g,a.flares[side],p.x+direction*k*2.86,y,k*(1.3+.46*s.bass),k*3.1);
          g.globalAlpha=1;g.globalCompositeOperation='source-over';
        }else{
          box(g,x-.053*k,y-height,.106*k,.28*k,ink(c));
          g.globalAlpha=.63+.33*band;
          flash(g,a.flares[side],x,y-height+.08*k,k*(.81+.48*s.hit),k*1.19);
          g.globalAlpha=1;
        }
      }
    }
    g.drawImage(a.haze,0,h0-.044*h);
    g.globalCompositeOperation='lighter';g.globalAlpha=.51+.24*s.bass;
    const d=rows.at(-1);
    flash(g,a.sun,d.x,d.y,w*(.48+.11*s.level),h*.079);
    g.globalAlpha=1;g.globalCompositeOperation='source-over';g.drawImage(a.shade,0,0);
  }
  // -------------------------------------------------- Chrome cassette
  // All dimensions below are tenths of a millimetre in the plane of the
  // mould. Stationary optical layers are baked once at the display resolution.
  function steel(g,x,y,r) {
    const metal=gradient(g.createConicGradient(-.26,x,y),[
      '#4f5050','#252322','#f4f3e8','#8e8d8a','#49454a','#a7a5a2','#f8f6ee','#484548','#4f5050']);
    disc(g,x,y,r,metal,'#070a0ce0',r*.064);
    disc(g,x,y,r*.84,null,'#fffdf9b3',r*.032);
  }
  function screw(g,x,y,r,turn) {
    g.save();g.translate(x,y);
    disc(g,0,0,r*1.52,'#080a0b9a','#f7f7ff6b',1.8);
    disc(g,0,1.3,r*1.22,'#111112','#0009',1.7);
    steel(g,0,0,r);g.rotate(turn);
    for(let i=0;i<2;i++){
      line(g,-.62*r,1.45,.62*r,1.45,'#fffff0c4',r*.27);
      line(g,-.62*r,0,.62*r,0,'#1c1c19',r*.235);g.rotate(PI/2);
    }
    g.restore();
  }
  function roller(g,x,y,r,edge) {
    disc(g,x,y,r+5,'#121315','#edf6fc8a',1.8);
    for(let i=0;i<32;i++){
      const th=i*TAU/32;
      line(g,x+r*.82*cos(th),y+r*.82*sin(th),x+r*cos(th),y+r*sin(th),'#95979b',r*.083);
    }
    disc(g,x,y,r*.82,ink(edge,.29),'#e9ffffbc',1.3);
    steel(g,x,y,r*.58);disc(g,x,y,r*.31,'#151418');
  }
  function winding(g,x,y,r,tint) {
    const rnd=rng(round(r*59));
    disc(g,x+3,y+8,r+4,'#070609ab');
    const luster=gradient(g.createConicGradient(2.07,x,y),[
      '#080708','#1c191b','#352c27','#080709','#151416','#0e1011','#21201f','#493c2d','#111112','#080708']);
    disc(g,x,y,r,luster,'#020202',2);
    for(let i=79;i<r-1;i+=.68+rnd()){
      disc(g,x,y,i,null,rnd()>.48?'#060606b8':'#f1dfb41c',.48);
    }
    disc(g,x,y,r-1,null,'#d9b17b7d',1);
    disc(g,x,y,83,'#121517',ink(tint,.34),1);
  }
  function reel(res,color) {
    const g=layer(res);g.scale(res/168,res/168);g.translate(84,84);
    disc(g,0,0,81,'#e1ded1','#535451',3);
    disc(g,0,0,76,'#b3b0a7','#fff9ec',1.6);
    disc(g,0,0,71,'#f5f2e7','#676568',1.4);
    disc(g,0,0,46,'#999890','#fffefa',2);
    disc(g,0,0,44,'#141416','#07080a',2);
    // Six castellations and twelve recessed apertures with moulded ribs.
    for(let i=0;i<6;i++) {
      g.save();g.rotate(i*PI/3);
      for(const sign of [-1,1]) {
        g.save();g.rotate(sign*.247);
        box(g,-10,-66,20,13,'#6f706d',5,'#fffef5',1.3);
        box(g,-9,-64,18,11,'#211f1d',4);
        g.restore();
      }
      box(g,-7.2,-46,14.4,17,'#cecbc0',2,'#303234',1);
      box(g,-5,-47,10,15,'#f5f2e6',2);
      box(g,-2.5,-68,5,21,'#fffef5',2);
      if(i===2)box(g,-9,-79,18,6,ink(color),1);
      g.restore();
    }
    disc(g,0,0,29,'#08080a');
    disc(g,0,0,21,'#181719','#302d29',1);
    disc(g,0,0,10,'#050506');
    return g.canvas;
  }
  function cassetteBase(g,w,h,tc,p) {
    const [bg,primary,accent]=p;
    const dark=mix(bg,black,.55),aluminium=mix(dark,white,.24);
    const rnd=rng(9854);
    box(g,0,0,w,h,lin(g,0,0,w,h,ink(mix(bg,primary,.36)),ink(bg),ink(dark),ink(bg)));
    glow(g,w*.82,h*.62,h*.6,accent,.46);
    glow(g,w*.1,0,h*.36,primary,.29);
    // Brushed aluminium transport, with rows of cooling louvres.
    for(let k=0;k<2;k++){
      const start=k?h*.682:0;
      for(let j=0;j<8;j++){
        const yy=start+j*tc.scale*12;
        line(g,0,yy,w,yy,'#11121788',2.4*tc.scale);
        line(g,0,yy+2*tc.scale,w,yy+2*tc.scale,'#ffffff25',.87*tc.scale);
      }
    }
    for(let i=0;i<1550;i++){
      const x=rnd()*w,y=rnd()*h;
      line(g,x,y,x+w*rnd()*.25,y,'#ffffff0d',.5);
    }
    const keyW=w*.134;
    for(let j=0;j<7;j++){
      const x=keyW*j+w*.03,y=h*.855;
      box(g,x,y,keyW*.966,h*.23,'#0c0b10',4);
      box(g,x+3,y+4,keyW*.966-6,h*.216,lin(g,0,y,0,y+.19*h,
        ink(aluminium),'#ece7d9',ink(aluminium),ink(dark),'#121313'),3);
      box(g,x+5,y+5,keyW*.966-10,1,'#faf6e9');
      if(j===0||j===6)box(g,x+.15*keyW,y+.073*h,.64*keyW,.009*h,j?ink(primary):ink(accent),1);
    }
    grain(g,w,h,13518,18);
  }
  function tapePlane(g,tc) {
    g.translate(tc.x,tc.y);g.rotate(tc.angle);
    g.transform(tc.scale,0,-.045*tc.scale,tc.scale*.88,0,0);
  }
  function shell(g,tc,p) {
    const [bg,primary,accent]=p;
    const clear=mix(primary,white,.71),cold=mix(bg,[80,91,97],.65);
    const dark=mix(black,bg,.35);
    const stroke=lin(g,-450,-299,430,266,ink(clear),'#273538','#fffff6','#526363','#ffffff9d',ink(accent));
    const rim=lin(g,-502,0,502,0,'#2c3435','#091216','#596360','#191d1f','#081116','#536762','#0b1515');
    g.save();
    g.shadowColor='#030406eb';g.shadowBlur=tc.scale*58;g.shadowOffsetX=tc.scale*15;g.shadowOffsetY=tc.scale*43;
    box(g,-503,-282,1006,640,'#050507',27);
    g.restore();
    box(g,-501,-284,1002,634,rim,28,'#121617',4);
    box(g,-501,-296,1002,634,ink(black,.37),24,'#c7e4dc6b',2);
    box(g,-500,-312,1000,634,ink(cold),21,stroke,4);
    box(g,-492,-305,984,621,lin(g,-420,-306,400,298,
      ink(dark),ink(mix(cold,primary,.23)),ink(dark),ink(mix(cold,accent,.24))),16,'#111617',4);
    for(let k=0;k<2;k++){
      const side=k?1:-1;
      box(g,side*445-25,-199,50,377,'#0508085c',8,'#deeff151',2);
      for(let j=0;j<56;j++){
        const yy=-187+j*6.4;
        line(g,side*427,yy,side*465,yy,'#080808cc',2.6);
        line(g,side*427,yy+2,side*465,yy+2,'#ecffff5e',1.2);
      }
      for(let j=0;j<5;j++){
        const x=side*(136+j*57);
        box(g,x-13,-298,26,38,'#091112',4,'#c2d1ca80',1.4);
      }
      box(g,side*458-19,-239,38,33,'#161719',5,'#acb8b878',1.5);
      disc(g,side*400,110,24,'#172323de','#d8eeee86',2);
      disc(g,side*400,110,12,'#0c1010','#687872',1.2);
      for(let i=0;i<4;i++){
        const x=side*(370-i*62);
        box(g,x-9,131,18,53,'#242b2c',5,'#dae9e9a1',1.2);
      }
    }
    // Precision-moulded interior gussets. The diagonal dark line is the tape
    // itself running from each pack to its guide roller.
    poly(g,'#0d0e10cb',[-428,-265,425,-265,421,44,352,177,-355,177,-425,48],'#a2afb681',3);
    winding(g,-209,-29,189,primary);
    winding(g,209,-29,145,accent);
    line(g,-398,-43,-461,219,'#070706',6);line(g,-397,-43,-460,219,'#c1946d',1.4);
    line(g,354,-42,460,201,'#070706',6);line(g,354,-42,458,201,'#c1946d',1.4);
    line(g,-445,247,-197,284,'#0a0909',5);line(g,445,247,197,284,'#0a0909',5);
    line(g,-201,284,201,284,'#090808',5);
    for(const side of [-1,1]){
      roller(g,side*427,215,34,primary);
      roller(g,side*199,260,23,accent);
      line(g,side*467,62,side*353,208,'#c5edfa5f',3);
      line(g,side*469,69,side*357,213,'#000000ba',4);
    }
    // Inner clear polycarbonate shell and the tooling around the reel holes.
    box(g,-487,-299,974,607,lin(g,-390,-276,320,301,
      ink(clear,.23),ink(cold,.04),ink(bg,.17),ink(clear,.23)),15,'#fffdf48a',1.8);
    for(const x of [-209,209]){
      disc(g,x,-29,99,'#0002',stroke,2.1);
      disc(g,x,-29,91,null,'#b7d7e05a',2);
      disc(g,x,-29,84,'#050607','#0b0a0a',5);
      disc(g,x,-29,82,null,'#dce4dfb8',1.8);
    }
    box(g,-427,-257,854,423,null,29,stroke,2);
    box(g,-420,-250,840,409,null,24,'#010509a3',4);
    // Die-cut paper stripe, an original geometric two-colour screen print.
    g.save();g.beginPath();g.roundRect(-413,-244,826,98,19);g.clip();
    const cream=mix(white,primary,.11);
    box(g,-414,-245,828,102,ink(cream));
    for(let j=0;j<7;j++){
      const x=-443+72*j;
      poly(g,j%2?ink(accent):ink(primary),[x,-140,x+82,-250,x+174,-250,x+92,-140]);
    }
    poly(g,ink(dark),[-105,-245,437,-245,437,-145,-177,-145]);
    for(let i=0;i<14;i++){
      g.strokeStyle=i%4?ink(primary):ink(accent);g.lineWidth=2.7;
      g.beginPath();g.moveTo(-190,-156-i*4.6);
      g.bezierCurveTo(32,-128-i*7.9,51,-280+i*6.4,248,-234+i*5.2);
      g.stroke();
    }
    for(let i=0;i<19;i++)box(g,271+i*6,-239,2.5,85,ink(cream));
    disc(g,227,-203,28,ink(accent));disc(g,240,-206,18,ink(dark));
    g.restore();
    box(g,-411,107,822,45,ink(primary),8);
    for(let j=0;j<4;j++)box(g,-410,116+j*8,820,2.4,ink(dark));
    box(g,-114,-89,228,121,'#09090cc4',16,'#c3d6cdb9',2.3);
    box(g,-108,-84,216,110,'#09090d',12,'#070806',2.5);
    for(let j=0;j<=32;j++){
      const x=-96+j*6;
      box(g,x,-77,1.6,j%4?6:11,'#929493');
      box(g,x,j%4?13:8,1.6,j%4?6:11,'#898f8d');
    }
    const apron=[-355,311,-316,182,316,182,355,311];
    poly(g,lin(g,0,182,0,320,'#e2efe682','#2c38369b','#172627cc','#090c0e8a'),apron,stroke,3);
    poly(g,'#0f121254',[-342,304,-309,190,309,190,342,304],'#000000b3',2);
    for(let k=0;k<2;k++){
      const side=k?1:-1;
      disc(g,side*257,252,31,'#101316','#e4f2eac9',2.4);
      disc(g,side*257,252,24,'#08080a','#6b7472',4);
      box(g,side*121-18,231,36,45,'#0a0d0e',7,'#cadbd7b5',1.8);
      for(let j=0;j<9;j++)box(g,side*(151+j*7.2),212,1.8,17,'#98a7aa99');
      box(g,side*133-37,294,74,32,'#06080a',2,'#999d9383',1.7);
      screw(g,side*455,-269,16,.22*side);
      screw(g,side*455,278,16,.67*side);
    }
    box(g,-65,273,130,53,'#040505',3,'#9b9e9186',2);
    box(g,-55,283,110,15,'#b29b6d',1);
    box(g,-20,279,40,17,'#6d6c6d',2);
    screw(g,0,207,16,.22);
    line(g,-490,312,490,312,'#d4dfd970',1.7);
  }
  function prepareTape(w,h,p){
    const [,primary,accent]=p;
    const tc={x:w*.499,y:h*(w/h<.82 ? .334 : .348),scale:min(w/751,h/851),angle:w/h<.86?-.148:-.095};
    const g=layer(w,h),cover=layer(w,h);
    cassetteBase(g,w,h,tc,p);
    g.save();tapePlane(g,tc);shell(g,tc,p);g.restore();
    grain(g,w,h,3374,9);
    cover.save();tapePlane(cover,tc);
    cover.beginPath();cover.roundRect(-500,-312,1000,634,21);cover.clip();
    box(cover,-501,-313,1002,635,lin(cover,-445,-203,410,142,
      '#ffffff00',[.14,'#e4f8fc20'],[.147,'#ffffff3c'],[.22,'#d9faff0d'],
      [.44,'#ffffff00'],[.56,'#ffffff06'],[.64,'#d6f1ff1f'],[.653,'#ffffff05'],[.82,'#e7e8f400'],ink(primary,.13)));
    for(let i=0;i<4;i++)line(cover,-258+i*8,-320,-525+i*8,318,'#ffffff20',2);
    const scratch=rng(958);
    for(let i=0;i<260;i++) {
      const x=scratch()*1000-500,y=scratch()*622-311;
      line(cover,x,y,x+13*scratch(),y-6*scratch(),'#e8ffff29',.73);
    }
    glow(cover,435,-292,375,accent,.26);
    glow(cover,-449,168,454,primary,.14);
    cover.restore();
    cover.drawImage(shade(w,h),0,0);
    return {w,h,tc,base:g.canvas,cover:cover.canvas,hub:reel(max(72,tc.scale*181),accent),
      primary,accent,flares:[bulb(primary),bulb(accent)],spec:bulb(mix(white,accent,.24))};
  }
  function tape(g,a,t,s) {
    const {tc,primary,accent}=a;
    g.drawImage(a.base,0,0);
    g.save();tapePlane(g,tc);
    for(let j=0;j<2;j++){
      g.save();g.translate(j?209:-209,-29);
      // The smaller tape pack runs faster for the same linear tape speed.
      g.rotate((j ? .7 : 0)-t*47.625/(j?14.5:18.9));
      g.drawImage(a.hub,-84,-84,168,168);
      g.restore();
    }
    const levels=[clamp(.045+.81*s.level+.27*s.bass),clamp(.045+.75*s.level+.31*s.high+.11*s.hit)];
    for(let j=0;j<2;j++){
      const y=-56+j*30;
      for(let i=0;i<18;i++) {
        const band=s.bands[i*2+j]||0;
        const v=clamp(levels[j]*18-i+band*.69);
        const x=-96.5+i*10.83;
        const c=i<13?primary:i<16?accent:[255,70,43];
        box(g,x,y,7.9,18,ink(c,.13+.83*v),1.1);
        if(v>.01)box(g,x+.8,y+1.6,6.3,1.7,ink(white,v*.65));
      }
      g.globalCompositeOperation='lighter';g.globalAlpha=.32+.32*levels[j];
      flash(g,a.flares[j],-96+levels[j]*193,y+8,78,38);
      g.globalAlpha=1;g.globalCompositeOperation='source-over';
    }
    g.restore();
    g.drawImage(a.cover,0,0);
    g.save();tapePlane(g,tc);g.globalCompositeOperation='lighter';
    g.globalAlpha=.35+.26*s.bass;
    flash(g,a.flares[0],-205+34*sin(t*.71),-247,370,31);
    g.globalAlpha=.24+.39*s.high;
    flash(g,a.spec,226+94*sin(t*.45),164,111,8);
    g.globalAlpha=.23+.38*s.hit;
    flash(g,a.flares[1],0,-18,354,157);
    g.restore();
  }
  function draw(g,style,time,signal,palette) {
    const canvas=g.canvas,w=canvas.width,h=canvas.height;
    if(!w||!h)return;
    const colors=palette||['#120832','#5ce8ed','#3659ff'];
    const key=[w,h,style,...colors].join();
    let entry=cache.get(canvas);
    if(entry?.key!==key) {
      entry={key,art:(style==='drive'?horizon:prepareTape)(w,h,colors.map(hex))};
      cache.set(canvas,entry);
    }
    const s={level:clamp(signal?.level),bass:clamp(signal?.bass),high:clamp(signal?.high),hit:clamp(signal?.hit),bands:signal?.bands||[]};
    g.save();
    try {
      g.setTransform(1,0,0,1,0,0);g.globalAlpha=1;g.globalCompositeOperation='source-over';
      g.shadowColor='transparent';g.imageSmoothingEnabled=true;
      (style==='drive'?drive:tape)(g,entry.art,Number.isFinite(time)?time:0,s);
    } finally { g.restore(); }
  }
  window.Afterdark=Object.freeze({draw});
})();
