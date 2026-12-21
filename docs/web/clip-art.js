/* Shared deterministic painter for the monitor, stills and video frames. */
'use strict';
window.ClipArt=(()=>{
 const sizes={story:[720,1280],post:[864,1080],square:[1080,1080],wide:[1280,720]};
 const colors=[
  ['#162124','#f6ff33','#f6582e','Limón'],
  ['#2a1228','#ff907b','#fa3870','Poniente'],
  ['#091642','#5ce8ed','#3659ff','Océano'],
  ['#221936','#e8b6ff','#ac59ff','Lila'],
  ['#061f19','#70ffae','#13b092','Jade'],
  ['#171616','#fffbe9','#afadae','Plata']
 ];
 const labels={cover:'Cartel',split:'Tríptico',vinyl:'Vinilo',orbit:'Órbita',pulse:'Relieve',print:'Estampa',film:'Película',echo:'Eco',tape:'Casete',drive:'Ruta'};
 const isVideo=style=>['cover','split','film','echo'].includes(style);
 const styles=video=>video?['cover','film','echo','split','vinyl','orbit','tape','drive']:['vinyl','orbit','tape','drive','pulse','print'];
 const clip=(n,a=0,b=1)=>Math.max(a,Math.min(n,b));
 const pi=Math.PI;
 function frame(g,v,x,y,w,h,focus,zoom=1){
  if(!v?.videoWidth||!v.videoHeight||v.readyState<2)return;
  const scale=Math.max(w/v.videoWidth,h/v.videoHeight)*zoom,sw=w/scale,sh=h/scale;
  g.drawImage(v,(v.videoWidth-sw)*focus,(v.videoHeight-sh)*focus,sw,sh,x,y,w,h)
 }
 function footage(g,v,w,h,o,p,s){
  const f=o.focus/100;
  if(o.style==='cover'){frame(g,v,0,0,w,h,f);return}
  // A three-panel contact sheet made from one frame and two close-ups.
  const tall=h>w*1.08,edge=Math.ceil((tall?h:w)*.003);
  const a=Math.round((tall?h:w)*.222);
  const middle=(tall?h:w)-2*(a+edge);
  const center=()=>tall?frame(g,v,0,a+edge,w,middle,f):frame(g,v,a+edge,0,middle,h,f);
  g.fillStyle=p[0];g.fillRect(0,0,w,h);
  for(const i of [0,1]){
   const b=tall?[0,i*(h-a),w,a]:[i*(w-a),0,a,h];
   const focus=clip(f+(i?.20:-.20));
   frame(g,v,...b,focus,1.30+.09*s.bass);
   g.save();g.fillStyle=p[i+1];g.globalCompositeOperation='color';g.fillRect(...b);g.globalCompositeOperation='multiply';g.globalAlpha=.6;g.fillRect(...b);g.restore()
  }
  center()
 }
 function field(g,w,h,t,s,p){
  const unit=Math.min(w,h);
  const bg=g.createRadialGradient(w*.7,h*.2,0,w*.5,h*.44,Math.max(w,h)*.86);
  bg.addColorStop(0,p[2]);bg.addColorStop(.63,p[0]);bg.addColorStop(1,'#080709');
  g.fillStyle=bg;g.fillRect(0,0,w,h);
  const mid=h*.43;
  g.lineWidth=Math.max(1,unit*.0025);
  for(let j=0;j<68;j++){
   const y=j/68,scale=unit*(.18+.28*y),ph=t*.83+y*4;
   g.beginPath();
   for(let i=0;i<=92;i++){
    const u=i/92;
    const z=1.6*(u-.5)+.28*Math.cos(1.3*ph);
    const wave=Math.exp(-z*z*5.7)*(.68+.48*s.bass)*Math.sin(7.5*z+ph);
    const amp=s.bands[Math.min(35,Math.floor(u*36))]||0;
    const py=mid+(y-.5)*unit*.46+scale*(wave+.07*amp*Math.cos(7*y+7*t)+.18*Math.cos(6*u+ph));
    if(i===0)g.moveTo(u*w,py);else g.lineTo(u*w,py)
   }
   g.lineTo(w,h);g.lineTo(0,h);g.closePath();g.fillStyle=p[0];g.fill();g.globalAlpha=.4+y*.55;
   g.strokeStyle=p[1];g.stroke();g.globalAlpha=1
  }
 }
 function print(g,w,h,t,s,p){
  const cols=w>h?7:4,rows=Math.ceil(h/w*cols),a=w/cols,b=h/rows;
  for(let j=0;j<rows;j++)for(let i=0;i<cols;i++){
   const idx=i+cols*j,n=idx+i*j*3;
   const amp=s.bands[(idx*11)%36]||0;
   g.save();g.translate(a*i,b*j);g.fillStyle=p[(2*i+j)%3];g.fillRect(0,0,a+1,b+1);
   g.scale(a/100,b/100);
   g.beginPath();g.rect(0,0,100,100);g.clip();
   g.fillStyle=g.strokeStyle=p[(2*i+j+1+(n%2))%3];
   g.translate(50,50);g.rotate(pi/2*(n%4));
   if(n%4===0){
    g.rotate(t*.42);g.beginPath();
    for(let k=0;k<22;k++){const r=k%2?25+8*amp:47+6*s.hit;g.lineTo(r*Math.cos(k*pi/11),r*Math.sin(k*pi/11))}
    g.closePath();g.fill()
   }else if(n%4===1){
    for(let r=9;r<150;r+=12){g.lineWidth=4+3*s.level;g.beginPath();g.arc(-50,-50,r+((t*8)%12),0,pi/2);g.stroke()}
   }else if(n%4===2){
    g.rotate(-.8);for(let k=-75;k<=75;k+=18)g.fillRect(k+5*Math.sin(t),-80,8+5*amp,160)
   }else{
    g.beginPath();g.arc(0,0,41+8*amp,0,2*pi);g.fill();g.fillStyle=p[(2*i+j)%3];
    g.beginPath();g.arc(14*Math.sin(t),14*Math.cos(t),11+6*s.bass,0,2*pi);g.fill()
   }
   g.restore()
  }
 }
 function text(g,w,h,o,s,p){
  const unit=Math.min(w,h*.95),x=w/2,y=h*o.y/100;
  if(o.title||o.line){
   const shade=g.createLinearGradient(0,y-unit*.36,0,y+unit*.25);
   shade.addColorStop(0,'rgba(0,0,0,0)');shade.addColorStop(.63,'rgba(0,0,0,.49)');
   shade.addColorStop(1,'rgba(0,0,0,0)');g.fillStyle=shade;g.fillRect(0,0,w,h);
   g.save();g.translate(x,y);
   if(o.pulse)g.scale(1+.036*s.hit,1+.036*s.hit);
   g.textAlign='center';g.textBaseline='alphabetic';g.fillStyle='#fffcf4';g.shadowColor='#08051188';g.shadowOffsetY=unit*.01;g.shadowBlur=unit*.025;
   const fit=(style,size,family,value,max)=>{
    g.font=style+' '+size+'px '+family;
    const fact=Math.min(1,max/Math.max(1,g.measureText(value).width));
    g.font=style+' '+size*fact+'px '+family
   };
   const head=o.face==='print'?o.title:o.title.toUpperCase();
   if(o.face==='lcd'){
    g.font='700 '+unit*.14+'px Oxanium, monospace';
    if(head){
     fit('700',unit*.166,'Oxanium, monospace',head,w*.82);
     const width=g.measureText(head).width+.046*unit;
     g.fillStyle=p[1];g.fillRect(-width/2,-unit*.153,width,unit*.20);
     g.shadowColor='transparent';g.fillStyle=p[0];g.fillText(head,0,0)
    }
    if(o.line){
     const label=o.line.toUpperCase();
     g.fillStyle='#fffcf5';fit('700',unit*.078,'Oxanium, monospace',label,w*.78);
     g.fillText(label,0,head?unit*.138:0)
    }
    g.restore();return
   }
   if(o.face==='print'){
    if(head){fit('italic 590',unit*.202,'Display, serif',head,w*.84);g.fillText(head,0,0)}
    if(o.line){
     const label=o.line.toUpperCase();
     fit('800',unit*.09,'Barlow, sans-serif',label,w*.77);
     g.fillStyle=p[1];g.fillText(label,0,head?unit*.111:0)
    }
    g.restore();return
   }
   if(head){
    fit('800',unit*.253,'Barlow, sans-serif',head,w*.87);
    g.fillText(head,0,0)
   }
   if(o.line){
    g.fillStyle=p[1];fit('italic 590',unit*.134,'Display, serif',o.line,w*.77);
    g.fillText(o.line,0,head?unit*.114:0)
   }
   g.restore()
  }
 }
 function visual(g,w,h,s,p){
  const unit=Math.min(w,h),bw=unit*.52/36,base=h*.881;
  g.save();g.fillStyle=p[1];g.shadowColor='#0009';g.shadowBlur=bw*.8;
  for(let k=0;k<36;k++){
   const v=unit*(.006+.066*(s.bands[k]||0)),x=w*.5+(k-18)*bw;
   g.fillRect(x,base-v/2,bw*.63,v)
  }
  g.restore()
 }
 function draw(g,v,t,o,envelope,caption,artOnly=false){
  const {width:w,height:h}=g.canvas;
  const p=colors[o.palette],s=envelope(t);
  g.save();
  try{
   g.fillStyle=p[0];g.fillRect(0,0,w,h);
   if(o.style==='film'||o.style==='echo'){
    if(v?.videoWidth&&v.readyState>=2)window.Looks.draw(g,v,o.style,t,s,p.slice(0,3),o.focus/100)
   }else if(o.style==='drive'||o.style==='tape')window.Afterdark.draw(g,o.style,t,s,p.slice(0,3));
   else if(isVideo(o.style))footage(g,v,w,h,o,p,s);
   else if(o.style==='pulse')field(g,w,h,t,s,p);
   else if(o.style==='print')print(g,w,h,t,s,p);
   else window.Pressing.draw(g,o.style,t,s,p.slice(0,3));
  }finally{g.restore()}
  if(!artOnly)titles(g,t,o,s,caption)
 }
 function titles(g,t,o,s,caption){
  const {width:w,height:h}=g.canvas,p=colors[o.palette];
  g.save();
  try{
   text(g,w,h,o,s,p);
   if(o.spectrum)visual(g,w,h,s,p);
   if(o.subs&&caption?.subtitles)window.Subtitles?.draw(g,caption,t)
  }finally{g.restore()}
 }
 return {styles,labels,sizes,colors,draw,isVideo,titles}
})();
