// Two title-free sleeves. Nothing depends on the frame that preceded this one.
(() => {
  'use strict';
  const {PI,sin,cos,hypot,min,max,round,abs,pow}=Math, TAU=2*PI;
  const caches=new WeakMap();
  const unit=x=>max(0,min(1,+x||0));
  const hex=s=>{
    let c=s.replace('#','');
    if(c.length===3)c=c.replace(/./g,x=>x+x);
    return [0,2,4].map(i=>parseInt(c.slice(i,i+2),16)||0);
  };
  const white=[255,253,248],black=[5,5,9];
  const mix=(a,b,f)=>a.map((v,i)=>round(v+(b[i]-v)*f));
  const ink=(c,a=1)=>'rgba('+c.join(',')+','+a+')';
  const rng=seed=>()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  function layer(w,h=w) {
    const width=max(1,round(w)),height=max(1,round(h));
    const c=typeof OffscreenCanvas==='function'?new OffscreenCanvas(width,height):document.createElement('canvas');
    if(c.width!==width)c.width=width;
    if(c.height!==height)c.height=height;
    return c.getContext('2d');
  }
  function gradient(grad,stops) {
    for(let i=0;i<stops.length;i++) {
      const item=stops[i];
      if(Array.isArray(item))grad.addColorStop(item[0],item[1]);
      else grad.addColorStop(i/(stops.length-1),item);
    }
    return grad;
  }
  const linear=(g,x,y,u,v,...stops)=>gradient(g.createLinearGradient(x,y,u,v),stops);
  const radial=(g,x,y,r,...stops)=>gradient(g.createRadialGradient(x,y,0,x,y,r),stops);
  function circle(g,x,y,r,fill) {
    g.fillStyle=fill;g.beginPath();g.arc(x,y,r,0,TAU);g.fill();
  }
  function arc(g,x,y,r,start,end,color,thick) {
    g.strokeStyle=color;g.lineWidth=thick;g.beginPath();g.arc(x,y,r,start,end);g.stroke();
  }
  function ring(g,r,c,d){arc(g,0,0,r,0,TAU,c,d)}
  function rect(g,x,y,w,h,fill,bend=0){
    g.fillStyle=fill;
    if(bend){g.beginPath();g.roundRect(x,y,w,h,bend);g.fill()}
    else g.fillRect(x,y,w,h);
  }
  function line(g,x,y,u,v,c,width){
    g.strokeStyle=c;g.lineWidth=width;g.beginPath();g.moveTo(x,y);g.lineTo(u,v);g.stroke();
  }
  function light(g,x,y,r,c,a) {
    rect(g,x-r,y-r,2*r,2*r,radial(g,x,y,r,ink(c,a),ink(c,a*.32),ink(c,0)));
  }
  // A fixed photographic grain layer, used once while building the sleeve.
  function grain(g,w,h,seed,strength) {
    const random=rng(seed),p=layer(192),image=p.createImageData(192,192),a=image.data;
    for(let i=0;i<a.length;i+=4) {
      const v=random()>.48?255:0;
      a[i]=a[i+1]=a[i+2]=v;a[i+3]=random()*strength;
    }
    p.putImageData(image,0,0);
    rect(g,0,0,w,h,g.createPattern(p.canvas,'repeat'));
  }
  function vignette(g,w,h) {
    rect(g,0,0,w,h,radial(g,w*.5,h*.36,hypot(w*.5,h*.56),'#03040a00',[.58,'#03040a00'],'#03040a85'));
    rect(g,0,h*.54,w,h*.46,linear(g,0,h*.54,0,h,'#03040800',[.38,'#03040860'],[.7,'#030408bc'],'#030408e6'));
  }
  function foil(g,x,y,r) {
    const stops=['#e8e9df','#8a8b8b','#454642','#141718','#b3b0a7','#fffef7','#7f7d78','#3c3a36','#e9e9df'];
    const grad=gradient(g.createConicGradient(-.67,x,y),stops);
    circle(g,x,y,r,grad);
    arc(g,x,y,r*.95,0,TAU,'#15161688',r*.04);
    arc(g,x,y,r*.8,0,TAU,'#ffffffaa',r*.014);
  }

  // ---------------------------------------------------------- VINYL
  // Scale geometry in units of one record radius, with the stylus at x=.62.
  function printLabel(primary,accent,bg,res) {
    const g=layer(res);g.scale(res/2,res/2);g.translate(1,1);
    circle(g,0,0,1,ink(primary));
    g.save();g.beginPath();g.arc(0,0,.965,0,TAU);g.clip();
    const dark=ink(mix(bg,black,.76));
    const paper=ink(mix(white,primary,.12));
    // A two-ink optical print: two eclipses and a comb of displaced arcs.
    circle(g,-.54,-.58,.81,ink(accent));
    circle(g,.56,.61,.8,dark);
    circle(g,-.53,-.51,.303,paper);
    circle(g,-.45,-.515,.258,dark);
    for(let i=0;i<19;i++) {
      arc(g,.39-i*.026,.57-i*.014,.264+i*.036,PI*.98,PI*1.98,
        i%6===5?ink(accent):paper,.017);
    }
    for(let i=0;i<20;i++) {
      const y=.09+i*.043;
      rect(g,-1,y,.52+i*.016,.016,dark);
    }
    // Print-register slits and concentric pressing seams.
    for(let i=0;i<9;i++)rect(g,.12+i*.054,-.94,.027,.25+(i%3)*.07,dark);
    circle(g,.55,.615,.15,ink(accent));circle(g,.55,.615,.069,dark);
    g.restore();
    ring(g,.972,dark,.012);ring(g,.927,'#1715109c',.006);
    ring(g,.657,'#0000004a',.009);ring(g,.649,'#ffffff52',.006);
    circle(g,0,0,.173,ink(primary));ring(g,.165,dark,.01);ring(g,.095,'#00000066',.016);
    g.beginPath();g.arc(0,0,.997,0,TAU);g.clip();
    g.setTransform(1,0,0,1,0,0);grain(g,res,res,9858,23);
    return g.canvas;
  }
  function grooves(g,r,primary,accent) {
    const random=rng(317);
    circle(g,0,.063,1.077,'#050505');
    circle(g,0,.047,1.088,linear(g,-1,0,1,0,'#1c1c1e','#78787b','#27282d','#0d0e0e','#d1d1cb','#33333a'));
    foil(g,0,0,1.082);
    ring(g,1.05,'#181918',.049);
    ring(g,1.076,'#f8f6e2',.003);
    for(let j=0;j<2;j++) {
      const n=j?270:214;
      for(let i=0;i<n;i++){
        const a=i*TAU/n;
        const hue=round(124+78*cos(2*a+.94)+35*cos(9*a));
        arc(g,0,0,1.04+j*.018,a,a+3.4/n,'rgb('+hue+','+hue+','+(hue+3)+')',.011);
      }
    }
    circle(g,0,0,1.025,'#06070a');
    ring(g,1.019,'#505158',.003);
    ring(g,1.008,'#24262b',.009);
    circle(g,0,0,1,'#08090c');
    // The grooves remain concentric under rotation. Two studio soft boxes and
    // their reflected flags illuminate alternating walls of the cut.
    const stops=[[0,'#101115'],[.042,'#191a1f'],[.087,'#484b51'],[.117,'#777a7b'],[.127,'#303339'],
      [.15,'#15171a'],[.186,'#191b20'],[.208,'#0b0c0f'],[.316,'#08080a'],[.4,'#101118'],
      [.437,'#24232a'],[.466,'#111215'],[.545,'#08090c'],[.565,'#14151c'],[.598,'#42454d'],
      [.617,'#666971'],[.628,'#2d303a'],[.654,'#191b22'],[.71,'#0e0f15'],[.849,'#090a0d'],
      [.89,'#181a1d'],[.947,'#0c0e0e'],[1,'#101115']];
    circle(g,0,0,.997,gradient(g.createConicGradient(-.942*PI,0,0),stops));
    const count=Math.floor(min(530,max(125,r*.46)));
    for(let i=0;i<count;i++) {
      const j=.348+.626*i/count;
      const k=random();
      ring(g,j,'rgba(0,0,0,'+(.31+k*.46)+')',.226/count);
      if(i%3!==0)ring(g,j+.27/count,'rgba(227,234,242,'+(.015+k*.108)+')',.119/count);
      const th=random()*TAU;
      arc(g,0,0,j,th,th+.22*random(),'#ffffff15',.16/count);
    }
    for(const j of [.347,.411,.563,.732,.854,.961,.985]){
      ring(g,j,'#020304ab',j===.347?.024:.008);
      ring(g,j-.004,'#d7e3ed47',.0016);ring(g,j+.005,'#080a0baa',.002);
    }
    ring(g,.33,'#060508',.024);ring(g,.318,'#ffffff47',.002);
    const glint=gradient(g.createConicGradient(0,0,0),[[0,'#00000000'],[.065,ink(accent,0)],
      [.096,ink(accent,.11)],[.126,ink(primary,.13)],[.137,ink(primary,0)],[.588,ink(primary,0)],
      [.612,ink(primary,.09)],[.635,ink(accent,.08)],[.66,ink(accent,0)],[1,'#00000000']]);
    circle(g,0,0,.978,glint);
    ring(g,.998,'#ddddd866',.002);
  }
  function deck(g,w,h,cx,cy,r,tilt,bg,primary,accent) {
    const dark=mix(bg,black,.44),dy=h*.44;
    rect(g,0,0,w,h,linear(g,0,0,w,h,ink(mix(bg,primary,.57)),ink(bg),ink(dark)));
    // Diagonal screen-printed shapes on the painted metal base.
    g.save();g.translate(w*.7,dy);g.rotate(-.43);
    rect(g,-.42*r,-2*h,.72*r,4*h,ink(primary));
    rect(g,.34*r,-2*h,.036*r,4*h,ink(accent));
    rect(g,.391*r,-2*h,.024*r,4*h,ink(accent));
    rect(g,.48*r,-2*h,1.7*r,4*h,ink(mix(bg,accent,.65)));
    for(let i=0;i<33;i++)line(g,.54*r,(-.98+i*.054)*r,2*r,(-2.44+i*.054)*r,ink(dark,.4),r*.013);
    g.restore();
    for(let j=0;j<9;j++)arc(g,cx,cy,r*(1.167+.061*j),.9,5.9,ink(primary,.5),r*.005);
    light(g,0,h*.21,r*1.6,primary,.33);
    light(g,w,0,r*1.25,white,.24);
    grain(g,w,h,15071,17);
    g.save();g.translate(cx,cy);g.scale(r,r*tilt);
    g.shadowColor='#030306e6';g.shadowBlur=.149*r;g.shadowOffsetX=-.045*r;g.shadowOffsetY=.111*r;
    circle(g,0,0,1.08,'black');
    g.shadowColor='transparent';
    grooves(g,r,primary,accent);
    g.restore();
  }
  function armLayer(w,h,x,y,r,accent) {
    // Render one tonearm and its contact shadow. Local X runs from needle to pivot.
    const g=layer(w,h);
    const endX=w*.954,endY=h*.042;
    const length=hypot(endX-x,endY-y)/r,angle=Math.atan2(endY-y,endX-x);
    g.translate(x,y);g.rotate(angle);g.scale(r,r);
    g.shadowColor='#000000d6';g.shadowOffsetX=-r*.014;g.shadowOffsetY=r*.023;g.shadowBlur=r*.024;
    circle(g,length,0,.211,'#151618');
    line(g,.03,0,length+.27,0,'#131214',.053);
    rect(g,-.026,-.058,.237,.116,'#141415',.018);
    g.shadowColor='transparent';
    foil(g,length,0,.204);circle(g,length,0,.182,'#15161b');
    foil(g,length,0,.152);circle(g,length,0,.128,'#08090b');
    for(let i=0;i<50;i++)arc(g,length,0,.14,i*TAU/50,(i+.27)*TAU/50,'#07090e',.013);
    function tube(a,b,t){
      const color=linear(g,0,-t/2,0,t/2,[0,'#252629'],[.09,'#737573'],[.24,'#17191e'],[.28,'#363538'],
        [.48,'#94958e'],[.62,'#eeefeb'],[.7,'#fff'],[.78,'#b7b7ae'],[.86,'#626461'],[1,'#111115']);
      rect(g,a,-t/2,b-a,t,color,.003);
    }
    tube(.172,length+.34,.048);
    tube(length+.152,length+.376,.145);
    for(let j=0;j<18;j++)rect(g,length+.18+j*.01,-.072,.002,.144,'#111114a0');
    tube(length-.084,length+.104,.117);
    foil(g,length,0,.069);circle(g,length,0,.042,'#171618');foil(g,length,0,.019);
    tube(.139,.265,.073);
    for(let i=0;i<3;i++)rect(g,.199+i*.017,-.0365,.006,.073,'#141315');
    rect(g,.113,-.035,.051,.07,'#151518',.01);
    // Cartridge, finger lift, machined screws and an illuminated stylus housing.
    g.translate(.125,0);g.rotate(.26);
    rect(g,-.153,-.031,.076,.073,ink(accent),.012);
    rect(g,-.148,-.016,.031,.04,'#111213',.005);
    rect(g,-.139,-.055,.168,.111,linear(g,0,-.055,0,.06,'#48494c','#252628','#090a0c'),.014);
    line(g,-.131,.046,.017,.046,'#767a7b',.004);
    rect(g,-.118,-.036,.051,.075,ink(accent),.007);
    rect(g,-.112,-.033,.009,.067,'#ffffffa1');
    for(let k=0;k<2;k++){
      const v=k?.026:-.026;
      foil(g,-.015,v,.013);
      line(g,-.023,v-.004,-.007,v+.004,'#08090c',.005);
    }
    g.lineCap='round';
    line(g,-.056,-.044,-.12,-.136,'#08090b',.017);
    line(g,-.057,-.049,-.121,-.141,'#85878c',.009);
    line(g,-.058,-.05,-.122,-.142,'#fff',.002);
    return g.canvas;
  }
  function vinylAssets(w,h,p) {
    const [bg,primary,accent]=p,portrait=w/h<.86;
    const r=min(.633*w,.563*h),x=w*(portrait ? .354 : w/h<1.17 ? .305 : .365);
    const y=h*(portrait ? .33 : .364),tilt=portrait ? .94 : .87;
    const stage=layer(w,h);
    deck(stage,w,h,x,y,r,tilt,bg,primary,accent);
    const px=x+.606*r,py=y+.422*r*tilt;
    const arm=armLayer(w,h,px,py,r,accent);
    const label=printLabel(primary,accent,bg,round(max(128,.7*r)));
    const cap=layer(92);cap.translate(46,46);foil(cap,0,0,44);circle(cap,-5,-4,27,'#494c50');
    circle(cap,-5,-4,26,radial(cap,-19,-17,40,'#fff','#e6e5dc','#484544','#28272a'));
    const bottom=layer(w,h);vignette(bottom,w,h);
    const ref=gradient(stage.createConicGradient(-.76,0,0),[[0,'#ffffff00'],[.01,'#f4fcff3f'],[.033,'#ffffff00'],[.48,'#ffffff00'],[.51,'#ffffff21'],[.56,'#ffffff00'],[1,'#ffffff00']]);
    return {stage:stage.canvas,bottom:bottom.canvas,arm,label,x,y,r,tilt,cap:cap.canvas,ref,accent,px,py};
  }
  function vinyl(g,a,t,s) {
    const {x,y,r,tilt,accent}=a;
    g.drawImage(a.stage,0,0);
    g.save();g.translate(x,y);g.scale(r,r*tilt);
    const angle=t*TAU*5/9;
    g.save();g.rotate(angle);
    g.drawImage(a.label,-.314,-.314,.628,.628);
    for(let i=0;i<36;i++){
      const band=s.bands[i]||0,th=i*TAU/36;
      arc(g,0,0,.278+band*.012,th,th+.073,
        i%3===0?ink(accent,.94):'#111018b7',.007+.021*band);
    }
    g.globalAlpha=.6+s.high*.33;
    for(let i=0;i<30;i++){
      const th=i*2.39996;
      arc(g,0,0,.36+.6*((.618033*i)%1),th,th+.005+(i%4)*.009,i%3?'#edefef56':'#101011cf',.0018);
    }
    g.restore();
    g.save();g.rotate(.16*sin(.62*t)+.032*s.level);g.globalAlpha=.49+.46*s.level;
    circle(g,0,0,.971,a.ref);g.restore();
    g.drawImage(a.cap,-.027,-.027,.054,.054);g.restore();
    g.save();g.translate(a.px,a.py);g.rotate(.003*sin(t*4.2)+s.high*.002+s.hit*.003);
    g.drawImage(a.arm,-a.px,-a.py);g.restore();
    light(g,a.px,a.py,r*(.038+s.bass*.044),accent,.16+.52*s.hit);
    g.drawImage(a.bottom,0,0);
  }
  // ---------------------------------------------------------- ORBIT
  // An optical sculpture assembled from transverse glass discs. Every rib
  // has an actual 3D centre and tangent. Its foreshortening is determined by
  // the view vector. A small palette of rims is rendered once, not per frame.
  function lens(c,edge,lit,sz) {
    const g=layer(sz);g.translate(sz*.5,sz*.5);g.scale(sz*.483,sz*.483);
    const hot=mix(c,white,lit),shadow=mix(black,c,.11),cool=mix(black,c,.53);
    circle(g,0,0,.998,radial(g,0,0,1,
      ink(shadow),[.47,ink(black,.98)],[.67,ink(shadow,.96)],[.85,ink(cool,.91)],
      [.94,ink(shadow,.94)],[1,ink(c)]));
    const coating=gradient(g.createConicGradient(-.36,0,0),[
      [0,ink(c,.47)],[.09,ink(edge,.07)],[.16,ink(c,.36)],[.23,ink(black,.19)],
      [.38,ink(c,.06)],[.48,ink(hot,.9)],[.53,ink(c,.6)],[.68,ink(black,.4)],
      [.79,ink(edge,.65)],[.88,ink(c,.23)],[1,ink(c,.47)]]);
    ring(g,.895,coating,.17);
    ring(g,.74,ink(c,.41),.019);
    ring(g,.705,ink(edge,.11),.013);
    ring(g,.57,ink(c,.15),.011);
    ring(g,.95,ink(black,.87),.03);
    ring(g,.98,gradient(g.createConicGradient(.74,0,0),[
      [0,ink(c)],[.13,ink(black,.27)],[.22,ink(c,.5)],[.33,ink(hot)],
      [.397,ink(white)],[.48,ink(c)],[.57,ink(shadow)],[.68,ink(edge)],[.755,ink(hot)],
      [.82,ink(c)],[.91,ink(shadow)],[1,ink(c)]]),.04);
    arc(g,0,0,.922,2.52,3.24,ink(hot,.79),.029);
    arc(g,0,0,.875,-1.69,-1.12,ink(white,.38),.02);
    return g.canvas;
  }
  function orbitAssets(w,h,p) {
    const [bg,primary,accent]=p,dark=mix(black,bg,.31),random=rng(141512);
    const stage=layer(w,h),count=210;
    const back=ink(mix(bg,black,.7));
    rect(stage,0,0,w,h,linear(stage,0,0,w,h,back,ink(black),ink(dark),back));
    light(stage,w*.13,h*.11,w*.88,primary,.34);
    light(stage,w*.86,h*.45,w*.72,accent,.19);
    light(stage,w*.5,h*.54,min(w,h)*.42,primary,.16);
    // Out-of-focus dust glancing through a light shaft behind the object.
    for(let i=0;i<270;i++) {
      const x=random()*w,y=random()*h;
      const radius=min(w,h)*(.00024+pow(random(),10)*.0024);
      circle(stage,x,y,radius,ink(i%2?white:primary,random()*.46));
    }
    grain(stage,w,h,412,11);
    const bottom=layer(w,h);vignette(bottom,w,h);
    const flare=layer(144);
    light(flare,72,72,72,white,.82);
    light(flare,72,72,19,white,.96);
    const atlas=[],spill=[primary,accent].map(c=>{
      const soft=layer(128);
      light(soft,64,64,64,c,.96);
      return soft.canvas;
    });
    const lensSize=min(160,max(50,round(min(w,h)*.35)));
    for(let i=0;i<24;i++) {
      const amount=i/23;
      const tint=mix(primary,accent,amount);
      atlas.push(lens(tint,mix(primary,accent,1-amount),.58,lensSize));
    }
    const ribs=Array.from({length:count},(_,i)=>({
      i,a:TAU*i/count,b:i*36/count
    }));
    return {stage:stage.canvas,bottom:bottom.canvas,spill,w,h,ribs,atlas,flare:flare.canvas,
      order:ribs.slice(), count};
  }
  function orbit(g,a,t,s) {
    const {w,h,ribs,order,atlas,spill,count}=a;
    g.drawImage(a.stage,0,0);
    const aspect=w/h,scale=min(w*.181,h*.148);
    const wide=1+min(.42,max(0,aspect-1)*.52);
    const cx=w*.485,cy=h*(aspect<.83 ? .351 : .373);
    const pitch=.335*sin(.285*t+.53),roll=.22*sin(.27*t+.64)-.09;
    const turn=.395*cos(.33*t+1.6)+.06;
    const cp=cos(pitch),sp=sin(pitch),cr=cos(roll),sr=sin(roll),ct=cos(turn),st=sin(turn);
    const wave=.087*s.bass+.041*s.level,twist=.26+.045*s.high;
    for(const rib of ribs) {
      // Three lobes of a trefoil torus knot, rotated in world space before
      // perspective projection. The original trefoil depth is never flattened.
      const u=rib.a,phase=3*u+.23*sin(t*.31);
      const rad=2.055+.905*cos(phase)+.085*sin(6*u-1.6*t);
      const x=rad*sin(2*u),y=-rad*cos(2*u),z=1.135*sin(phase);
      const x1=ct*x+st*z,z1=ct*z-st*x;
      const y1=cp*y-sp*z1,z2=sp*y+cp*z1;
      const d=9.7/(9.7-z2), f=d*scale;
      rib.x=cx+(cr*x1-sr*y1)*wide*f;
      rib.y=cy+(sr*x1+cr*y1)*f;
      rib.z=z2;
      const k=rib.b|0;
      const signal=(s.bands[k]||0)*(1-rib.b+k)+(s.bands[(k+1)%36]||0)*(rib.b-k);
      const pulse=pow(.5+.5*cos(3*u-t*2.15),5);
      rib.r=f*(.535+wave+.159*signal+.104*sin(3*u+.51*t)+.125*pulse);
      rib.hue=unit(.485+.44*sin(3*u+t*.47+twist)+.097*sin(7*u-t)+.115*signal);
      rib.brightness=.61+.34*unit((z2+1.5)/3)+.057*pulse;
      rib.signal=signal;
    }
    // The soft spill is drawn behind the solid geometry, not over the titles.
    g.globalCompositeOperation='lighter';
    g.globalAlpha=.092+s.level*.084;
    for(let i=0;i<count;i+=14) {
      const p=ribs[i],radius=p.r*(2.1+s.bass*.4);
      g.drawImage(spill[p.hue>.5?1:0],p.x-radius,p.y-radius,radius*2,radius*2);
    }
    g.globalCompositeOperation='source-over';
    order.sort((a,b)=>a.z-b.z||a.i-b.i);
    const sparkles=[];
    for(const p of order) {
      const left=ribs[(p.i+count-1)%count],right=ribs[(p.i+1)%count];
      const dx=right.x-left.x,dy=right.y-left.y,dz=(right.z-left.z)*scale;
      const length=hypot(dx,dy)||1;
      const nx=-dy/length,ny=dx/length;
      // A sliver of physical thickness remains visible even edge-on.
      const depth=.052+abs(dz)/hypot(length,dz);
      const radius=p.r,offset=min(.95,max(.13,depth)), angle=p.a;
      const squeeze=radius*offset;
      g.setTransform(radius*nx,radius*ny,-squeeze*ny,squeeze*nx,p.x,p.y);
      g.globalAlpha=min(1,p.brightness);
      g.drawImage(atlas[round(p.hue*23)],-1,-1,2,2);
      // Highlights are evaluated on a helix running over the exposed rim.
      const q=11*angle-1.05*t;
      const ambient=pow(.5+.5*cos(q),8);
      if(ambient>.24) {
        const x=nx*radius*.91,y=ny*radius*.91;
        if(p.z>-.34)sparkles.push([p.x+x,p.y+y,ambient,p.signal]);
      }
    }
    g.setTransform(1,0,0,1,0,0);
    g.globalCompositeOperation='lighter';
    for(const [x,y,amount,signal] of sparkles){
      const radius=scale*(.093+.096*signal+.051*s.high+.047*s.hit);
      g.globalAlpha=amount*(.24+.28*s.high);
      g.drawImage(a.flare,x-radius,y-radius,radius*2,radius*2);
    }
    g.globalAlpha=1;
    g.globalCompositeOperation='source-over';g.drawImage(a.bottom,0,0);
  }
  function draw(g,style,time,signal,palette) {
    const c=g.canvas,w=c.width,h=c.height;
    if(w<1||h<1)return;
    const colors=palette||['#140f19','#ff522c','#f8ff21'];
    const k=[w,h,style,...colors].join();
    let entry=caches.get(c);
    if(!entry||entry.key!==k){
      entry={key:k,art:(style==='orbit'?orbitAssets:vinylAssets)(w,h,colors.map(hex))};
      caches.set(c,entry);
    }
    const s={level:unit(signal?.level),bass:unit(signal?.bass),high:unit(signal?.high),hit:unit(signal?.hit),bands:signal?.bands||[]};
    g.save();
    try {
      g.setTransform(1,0,0,1,0,0);g.globalAlpha=1;g.globalCompositeOperation='source-over';
      g.shadowColor='transparent';g.imageSmoothingEnabled=true;
      (style==='orbit'?orbit:vinyl)(g,entry.art,Number.isFinite(time)?time:0,s);
    } finally { g.restore(); }
  }
  window.Pressing=Object.freeze({draw});
})();
