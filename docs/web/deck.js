/* Original three-dimensional turntable. Units are local to the plinth; Y is up. */
import * as T from './three.mjs';
const el=document.getElementById('deck');
const less=matchMedia('(prefers-reduced-motion: reduce)');
let renderer;
try{
 renderer=new T.WebGLRenderer({antialias:true,alpha:false,powerPreference:'low-power',preserveDrawingBuffer:true});
 build(renderer)
}catch(e){el.replaceChildren();el.classList.add('stillDeck');console.warn('Vista plana disponible.',e.message)}
function build(r){
 const scene=new T.Scene(),camera=new T.OrthographicCamera(-6,6,3,-3,.1,80);
 r.setPixelRatio(Math.min(1.7,devicePixelRatio));el.prepend(r.domElement);r.domElement.setAttribute('aria-hidden','true');
 const pi=Math.PI;
 function map(w,h,paint){
  const c=document.createElement('canvas');c.width=w;c.height=h;const g=c.getContext('2d');paint(g,w,h);
  const t=new T.CanvasTexture(c);t.colorSpace=T.SRGBColorSpace;t.anisotropy=Math.min(8,r.capabilities.getMaxAnisotropy());return t;
 }
 const world=map(1024,512,(g,w,h)=>{
  g.fillStyle='#242627';g.fillRect(0,0,w,h);
  for(const [a,b,c,d,t] of [[0,60,220,130,'#eeeeff'],[320,40,52,230,'#fffae7'],[420,120,280,98,'#fafcff'],[750,58,18,202,'white'],[860,130,86,180,'#ffefd0'],[0,265,1024,8,'#bbbfc4']]){
   g.fillStyle=t;g.fillRect(a,b,c,d);
  }
 });world.mapping=T.EquirectangularReflectionMapping;scene.environment=world;
 const sun=new T.DirectionalLight(0xfff3dd,2.1);sun.position.set(-4,8,-3);scene.add(sun);
 const fill=new T.DirectionalLight(0xd9e6ff,.7);fill.position.set(6,4,3);scene.add(fill);
 scene.add(new T.HemisphereLight(0xfaf9ff,0x646277,.62));
 function material(color,metalness=.1,roughness=.65){return new T.MeshStandardMaterial({color,metalness,roughness})}
 const steel=material(0xc0c4c6,.88,.23),chrome=material(0xd9dddf,.96,.115),ebony=material(0x181a1d,.38,.35),ink=material(0x0b0c0f,.26,.4),brass=material(0xc3a366,.8,.25),shell=material(0x353934,.46,.39),light=material(0xe4ddca,.35,.32);
 const flat=color=>new T.MeshBasicMaterial({color});
 const textured=texture=>new T.MeshBasicMaterial({map:texture,transparent:true});
 function add(geo,mat,x,y,z,parent=scene){const o=new T.Mesh(geo,mat);o.position.set(x,y,z);parent.add(o);return o}
 function group(x,y,z,parent=scene){const o=new T.Group();o.position.set(x,y,z);parent.add(o);return o}
 function box(x,y,z,w,h,d,m,parent){return add(new T.BoxGeometry(w,h,d),m,x,y,z,parent)}
 function drum(x,y,z,rad,h,m,parent,n=112,ratio=1){return add(new T.CylinderGeometry(rad*ratio,rad,h,n),m,x,y,z,parent)}
 function print(x,y,z,w,h,tex,parent){const plane=add(new T.PlaneGeometry(w,h),textured(tex),x,y,z,parent);plane.rotation.x=-pi/2;return plane}
 function text(x,y,z,w,h,words,sz=60,c='#e4ded0',font='bold Arial'){
  print(x,y,z,w,h,map(1024,128,(g,W,H)=>{g.fillStyle=c;g.textAlign='center';g.textBaseline='middle';g.font=font.replace(' ',' '+sz+'px ');g.fillText(words,W/2,H/2,W-16)}))
 }
 function segment(parent,a,b,rad,m){
  const va=new T.Vector3(...a),vb=new T.Vector3(...b),v=vb.clone().sub(va),p=va.clone().lerp(vb,.5);
  const o=drum(p.x,p.y,p.z,rad,v.length(),m,parent,24);o.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),v.normalize());return o
 }
 const shadowTexture=map(256,256,g=>{const a=g.createRadialGradient(128,128,5,128,128,128);a.addColorStop(0,'rgba(0,0,0,.84)');a.addColorStop(.71,'rgba(0,0,0,.7)');a.addColorStop(.89,'rgba(0,0,0,.4)');a.addColorStop(1,'rgba(0,0,0,0)');g.fillStyle=a;g.fillRect(0,0,256,256)});
 function shadow(x,z,w,d,y=.018){return print(x+.04,y,z+.12,w,d,shadowTexture)}
 const wood=map(1024,1024,(g,w,h)=>{
  let state=9821;const rand=()=>((state=(state*16807)%2147483647)/2147483647);
  g.fillStyle='#804629';g.fillRect(0,0,w,h);
  for(let i=0;i<2200;i++){g.beginPath();const y=rand()*h;g.moveTo(0,y);for(let x=0;x<=w;x+=12)g.lineTo(x,y+3*Math.sin(x*.012+y*.036)+Math.cos(x*.004-y*.13)*7+rand()*2);g.strokeStyle=rand()>.42?'rgba(26,9,3,'+rand()*.45+')':'rgba(255,172,80,'+rand()*.19+')';g.stroke()}
 });
 scene.background=new T.Color('#282623');
 const walnut=material(0xb9a894,0,.62);walnut.map=wood;
 box(0,-.52,0,36,.12,22,ebony);
 box(0,-.24,0,13,.44,6.52,walnut);
 box(0,-.065,0,11.67,.128,6.22,shell);
 box(0,.012,0,11.54,.02,6.08,ebony);
 box(4.35,.037,0,3.55,.085,6.05,walnut);
 box(4.25,.085,0,3.25,.06,5.87,shell);
 const cx=-2.56;
 shadow(cx,0,6.9,6.9,.027);
 for(const [y,rad,h,m] of [[.08,3.06,.12,ink],[.158,3,.06,chrome],[.238,2.99,.11,steel],[.31,2.981,.035,ink],[.346,2.98,.034,chrome],[.392,2.91,.068,ink],[.45,2.88,.05,ebony]])drum(cx,y,0,rad,h,m);
 const platter=group(cx,.49,0);
 const groove=map(1536,1536,(g,w)=>{
  g.translate(w/2,w/2);g.fillStyle='#0c0d0e';g.beginPath();g.arc(0,0,767,0,pi*2);g.fill();
  for(let i=250;i<762;i+=1.55){let t=23+Math.sin(i*12.759)*9+Math.cos(i*.32)*3;g.strokeStyle='rgb('+t+','+(t+1)+','+(t+3)+')';g.lineWidth=i%111<5?2.8:.95;g.beginPath();g.arc(0,0,i,0,2*pi);g.stroke()}
  for(let i of [269,337,469,602,709,740,754,765]){g.strokeStyle='#030406';g.lineWidth=3.5;g.beginPath();g.arc(0,0,i,0,2*pi);g.stroke()}
 });
 print(0,.006,0,5.76,5.76,groove,platter);
 const wax=map(1024,1024,(g,w)=>{g.translate(512,512);const a=g.createConicGradient(.1,0,0);
  for(let i=0;i<=200;i++){let f=i/200,light=Math.pow(Math.abs(Math.cos(f*2*pi+.49)),16)*.33+Math.pow(Math.abs(Math.cos(f*2*pi-1.09)),38)*.17;a.addColorStop(f,'rgba(193,196,207,'+light+')')}
  g.fillStyle=a;g.beginPath();g.arc(0,0,508,0,pi*2);g.arc(0,0,178,0,pi*2,true);g.fill()
 });
 print(cx,.504,0,5.76,5.76,wax);
 const label=print(0,.02,0,2.02,2.02,map(2,2,()=>{}),platter);
 let old='';
 function updateLabel(name,color){
  const tex=map(512,512,(g,w)=>{
   g.translate(256,256);g.beginPath();g.arc(0,0,254,0,pi*2);g.clip();g.fillStyle=color;g.fillRect(-256,-256,512,512);
   g.fillStyle='#faedcb';g.beginPath();g.arc(0,0,243,0,2*pi);g.strokeStyle='#f9ebc8';g.lineWidth=2;g.stroke();
   for(let i=0;i<15;i++)g.fillRect(-256,53+i*9,512,3.5);
   g.fillStyle=color;g.fillRect(-132,59,264,139);
   g.textAlign='center';g.fillStyle='#fff4d7';g.font='bold italic 56px Georgia';g.fillText('MusicGenia',0,-102,364);
   g.font='bold 22px monospace';g.fillText('S T U D I O',0,-60);g.font='bold 17px monospace';g.fillText('MG • 01',-137,8);g.fillText('33 ⅓',146,8);
   g.font='bold 34px Arial';g.fillText(name.toUpperCase(),0,121,250);g.font='18px monospace';g.fillText('STEREO',0,153);
  });label.material.map.dispose();label.material.map=tex
 }
 drum(cx,.56,0,.1,.13,chrome);drum(cx,.636,0,.058,.022,steel);
 // Machined pivot, counterweight and offset headshell.
 const px=1.56,pz=-1.85;shadow(px,pz,2.3,2.3,.03);
 for(const [rad,y,h,m] of [[.81,.1,.13,ink],[.74,.19,.09,chrome],[.69,.255,.08,ebony],[.62,.37,.14,steel],[.5,.51,.19,ink],[.435,.619,.06,chrome],[.36,.74,.18,steel]])drum(px,y,pz,rad,h,m);
 const arm=group(px,.825,pz);drum(0,.02,0,.285,.08,ebony,arm);
 const cast=group(px+.043,.518,pz+.066);
 const shade=new T.MeshBasicMaterial({color:0x05060a,transparent:true,opacity:.25,depthWrite:false});
 box(0,0,1.97,.16,.003,1.31,shade,cast);
 print(-.19,0,3.04,.36,1.45,shadowTexture,cast).rotation.z=-.49;
 const soft=print(-.785,0,3.94,.72,1.04,shadowTexture,cast);soft.rotation.z=-.63;
 segment(arm,[0,0,-.96],[0,0,2.62],.082,chrome);
 for(let i=0;i<6;i++)segment(arm,[0,0,-.92+i*.071],[0,0,-.86+i*.071],.26,i===5?chrome:ebony);
 segment(arm,[0,0,2.62],[-.37,0,3.33],.082,chrome);
 segment(arm,[-.37,0,3.33],[-.65,0,3.77],.105,steel);
 segment(arm,[-.49,0,3.51],[-.65,0,3.77],.14,ink);
 const cart=group(-.785,-.035,3.94,arm);cart.rotation.y=-.63;
 box(0,0,0,.36,.19,.63,ebony,cart);box(0,-.13,.09,.28,.1,.37,material(0xf04a1d),cart);
 box(.235,.092,-.04,.36,.026,.067,chrome,cart);box(.41,.148,-.04,.034,.14,.067,chrome,cart);
 for(let x of [-.088,.088])drum(x,.099,.05,.039,.025,chrome,cart);
 segment(cart,[0,-.165,.04],[0,-.277,.19],.015,brass);
 const rest=group(1.55,.31,.52);drum(0,0,0,.17,.55,steel,rest);box(0,.31,0,.44,.12,.19,ink,rest);
 // Stereo meters with calibrated, independent moving needles.
 const needles=[];
 for(let i=0;i<2;i++){
  const x=4.24,z=-1.08+i*1.45;
  box(x,.17,z,2.74,.135,1.39,ink);box(x,.244,z,2.57,.026,1.235,brass);
  const face=map(640,300,(g,w,h)=>{
   const a=g.createLinearGradient(0,0,0,h);a.addColorStop(0,'#ac8c55');a.addColorStop(.15,'#f9e5af');a.addColorStop(.8,'#ffefcc');a.addColorStop(1,'#e5c692');
   g.fillStyle=a;g.fillRect(0,0,w,h);g.textAlign='center';g.font='bold 20px Arial';
   for(let j=0;j<=32;j++){
    const angle=(j-16)*.0417;g.save();g.translate(320,480);g.rotate(angle);g.fillStyle=j>=23?'#ca3722':'#21211d';
    g.fillRect(-1.75,-412,3.5,j%4?19:31);if(j>=23)g.fillRect(-9,-412,18,7);
    if(!(j%4))g.fillText(['−20','−10','−7','−5','−3','−1','0','+2','+3'][j/4],0,-422);g.restore()
   }
   g.fillStyle='#28251c';g.font='bold 32px Georgia';g.fillText('VU',320,192);
   g.font='bold 18px monospace';g.fillText(i?'R':'L',71,252);g.fillText('dB',565,252)
  });print(x,.263,z,2.49,1.19,face);
  const needle=group(x,.283,z+.68);box(0,0,-.54,.015,.013,1.08,flat(0x301b10),needle);needles.push(needle);
  box(x,.29,z+.628,2.6,.089,.129,ink);
 }
 text(4.24,.125,-2.27,2.42,.35,'MusicGenia',103,'#ede6d7','italic Georgia');
 text(4.24,.124,1.37,2.46,.28,'L E V E L       •       S T E R E O',51);
 const caps=[];
 for(let j=0;j<3;j++){
  const x=3.26+j*.98,z=2.066;shadow(x,z,1.12,1,.135);
  drum(x,.18,z,.39,.129,ink);drum(x,.293,z,.346,.2,steel,scene,64,.96);
  drum(x,.396,z,.323,.012,chrome);drum(x,.408,z,.306,.018,light);
  const cap=group(x,.43,z);box(0,0,-.211,.022,.013,.147,ink,cap);caps.push(cap)
 }
 for(let x of [-5.59,2.235,2.828,5.674])for(let z of [-2.73,2.73]){
  const y=x>2.5?.14:.042;drum(x,y,z,.067,.017,steel,scene,20);box(x,y+.012,z,.084,.013,.017,ink).rotation.y=x*z
 }
 for(let j=0;j<4;j++){const x=.581+j*.405;box(x,.134,2.42,.35,.218,.5,ink);box(x,.25,2.42,.331,.056,.47,j===0?material(0xef491d):light)}
 text(1.18,.042,1.95,1.8,.22,'33      45      78      STOP',65);
 let size=0,t0=performance.now(),last=0,phase=0,tilt=0,offset=0,zoom=false,focus=0,dirty=true;
 const resize=()=>{const w=el.clientWidth,h=el.clientHeight;if(!w||!h)return;r.setSize(w,h,false);size=w/h;dirty=true};
 new ResizeObserver(resize).observe(el);resize();
 window.addEventListener('deckchange',()=>{dirty=true});
 less.addEventListener('change',()=>{offset=0;dirty=true});
 r.domElement.addEventListener('webglcontextlost',()=>{el.classList.add('stillDeck')});
 r.domElement.addEventListener('webglcontextrestored',()=>{el.classList.remove('stillDeck');dirty=true});
 // Reverse the orthographic projection so a full turn always cues exactly 1.8 s.
 const ray=new T.Raycaster(),surface=new T.Plane(new T.Vector3(0,1,0),-.51);
 function hit(ev){
  const b=el.getBoundingClientRect();
  ray.setFromCamera({x:2*(ev.clientX-b.left)/b.width-1,y:1-2*(ev.clientY-b.top)/b.height},camera);
  const p=ray.ray.intersectPlane(surface,new T.Vector3());
  if(!p)return null;
  const d=Math.hypot(p.x-cx,p.z);
  return {d,angle:Math.atan2(p.z,p.x-cx)}
 }
 let drag=null,suppress=false;
 el.title='Arrastra el vinilo para buscar un instante. Un giro equivale a 1,8 s.';
 el.addEventListener('pointerdown',ev=>{
  suppress=false;
  if(!ev.isPrimary||ev.button!==0||!st||busy)return;
  const p=hit(ev);if(!p||p.d>2.88||p.d<.2)return;
  drag={id:ev.pointerId,startX:ev.clientX,startY:ev.clientY,angle:p.angle,resume:false};
  el.setPointerCapture(ev.pointerId)
 });
 el.addEventListener('pointermove',ev=>{
  if(drag&&drag.id===ev.pointerId){
   if(!suppress){
    if(Math.hypot(ev.clientX-drag.startX,ev.clientY-drag.startY)<5)return;
    suppress=true;drag.resume=active;pause();el.style.cursor='grabbing'
   }
   const p=hit(ev);if(!p||p.d<.12)return;
   const a=p.angle-drag.angle;
   seek(now+Math.atan2(Math.sin(a),Math.cos(a))*1.8/(2*pi));drag.angle=p.angle;dirty=true;
   return
  }
  if(ev.pointerType==='touch')return;
  const p=hit(ev);el.style.cursor=p&&p.d>.2&&p.d<2.88?'grab':'pointer';
  if(!less.matches){const b=el.getBoundingClientRect();offset=(ev.clientX-b.left)/b.width-.5;dirty=true}
 });
 function release(ev){
  if(!drag||drag.id!==ev.pointerId)return;
  const resume=drag.resume;drag=null;el.style.cursor='';if(resume)play()
 }
 for(const name of ['pointerup','pointercancel','lostpointercapture'])el.addEventListener(name,release);
 el.addEventListener('click',ev=>{if(suppress){ev.stopPropagation();suppress=false}});
 el.addEventListener('pointerleave',()=>{offset=0;dirty=true});
 document.getElementById('angle').onclick=e=>{e.stopPropagation();zoom=!zoom;dirty=true;e.currentTarget.setAttribute('aria-pressed',String(zoom))};
 const palette={car:'#1538cb',radio:'#ae471e',travel:'#1b674c',sport:'#d04019',trailer:'#553389'};
 let previous=null;
 function render(ts){
  requestAnimationFrame(render);
  if(document.hidden||el.hidden||!size||el.classList.contains('stillDeck')){last=ts;return}
  const playing=typeof active!=='undefined'&&active;
  const s=typeof st==='object'?st:null,progress=s?now/s.duration:0;
  let intro=less.matches?1:Math.min(1,(ts-t0)/1800);
  if(!(dirty||playing||intro<1||Math.abs(tilt-offset)>.001||Math.abs(+zoom-focus)>.0005||previous!==progress||!old)&&phase<.0002){last=ts;return}
  if(ts-last<30&&!dirty)return;
  const dt=Math.max(.001,Math.min(.1,(ts-last)/1000));last=ts;
  dirty=false;previous=progress;tilt+=(offset-tilt)*Math.min(1,dt*6);
  focus+=(+zoom-focus)*(less.matches?1:1-Math.exp(-7*dt));
  const name=s?data.project.title:'Vértice';
  if(name!==old){updateLabel(name,palette[s?.key]||palette.car);old=name}
  phase+=((playing?1:0)-phase)*Math.min(1,dt*5);
  platter.rotation.y=less.matches?0:-(s?now:0)*2*pi/1.8+.51*(1-intro)**3;
  // Intersect the stylus arc with the shrinking groove, from lead-in to run-out.
  const radius=2.79-1.67*progress,reach=Math.hypot(.897,4.094),base=Math.hypot(px-cx,pz);
  arm.rotation.y=Math.acos((base*base+reach*reach-radius*radius)/(2*base*reach))-Math.atan2(px-cx,-pz)+Math.atan2(.897,4.094)+.14*(1-intro)**3;
  arm.rotation.x=.021*(phase-1);
  cast.rotation.y=arm.rotation.y;
  caps[0].rotation.y=-(s?.energy??65)/70;caps[1].rotation.y=.8-(s?.gain||0)*.05;caps[2].rotation.y=-.92-(s?.duck||0)*.04;
  for(let i=0;i<2;i++){
   const rms=playing&&s&&!muted?data[which].vu[i][Math.min(699,Math.floor(progress*700))]*audio.volume:0;
   const a=.67-1.33*Math.max(0,Math.min(1,(20*Math.log10(rms+1e-8)+36)/29));
   needles[i].rotation.y+=(a-needles[i].rotation.y)*Math.min(1,dt*18)}
  const w=Math.min(13.45,Math.max(7.4,size*5.73))*(1-.32*focus)*(1-.105*(1-intro)**3);
  const half=w/2;camera.left=-half;camera.right=half;camera.top=half/size;camera.bottom=-half/size;
  const aim=(1-focus)*Math.min(0,(size-2)*3.3)-1.35*focus;
  camera.position.set(aim+1.05+tilt*1.65-3.1*focus,11,5.7+focus*3.1+(1-intro)**3*1.7);camera.lookAt(aim,.22,.03);camera.updateProjectionMatrix();r.render(scene,camera)
 }
 requestAnimationFrame(render);
}
