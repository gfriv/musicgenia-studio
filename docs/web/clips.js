/* Clip editor. Plays a separate copy of the chosen master, leaving the main timeline untouched. */
'use strict';
window.Clips=(()=>{
 const art=window.ClipArt,dialog=$('clips'),canvas=$('clipCanvas'),wave=$('clipWave');
 const ctx=canvas.getContext('2d',{alpha:false}),fps=25;
 let o,m,source,sound,env,total,position,moments=[],raf,drag,controller,noticeTimer;
 let openToken=0,repeating=true,running=false,stamp=0,stills=false;
 const seconds=t=>Math.max(0,t).toFixed(2).replace('.',',')+' s';
 const snap=x=>Math.round(x*fps)/fps;
 const label=t=>(t<10?'0':'')+Math.max(0,t).toFixed(2).replace('.',',');
 const prefix=()=>data.project.title.replace(/[^A-Z0-9À-ÿ_-]/gi,'_')+'-'+which+'-'+o.aspect+'-'+o.start.toFixed(2)+'s';
 function sanitize(q,d,hasVideo){
  const num=(n,a,b,def)=>Number.isFinite(n)?clamp(n,a,b):def;
  const text=(x,n)=>typeof x==='string'?x.slice(0,n):'';
  const choices=art.styles(hasVideo);
  const duration=num(q.duration,1,d,Math.min(6,d));
  return {style:choices.includes(q.style)?q.style:choices[0],duration,
   aspect:Object.hasOwn(art.sizes,q.aspect)?q.aspect:'story',
   start:num(q.start,0,Math.max(0,d-duration),0),palette:Math.round(num(q.palette,0,art.colors.length-1,0)),
   y:num(q.y,20,78,68),focus:num(q.focus,0,100,50),spectrum:q.spectrum!==false,
   title:text(q.title,36),line:text(q.line,38),subs:q.subs!==false,pulse:q.pulse!==false}
 }
 function rememberDraft(){
  if(which!=='B'||!o||m!==data.B)return;
  st.clip=copy(o);m.state.clip=copy(o);remember()
 }
 function message(text){
  txt('clipNotice',text);$('clipNotice').hidden=false;
  clearTimeout(noticeTimer);noticeTimer=setTimeout(()=>$('clipNotice').hidden=true,4100)
 }
 function show(el,yes){el.hidden=!yes}
 function state(selector,attribute,value){
  dialog.querySelectorAll(selector).forEach(b=>b.setAttribute('aria-pressed',String(b.dataset[attribute]===String(value))))
 }
 function setIcons(){icons()}
 function paint(t=position){
  if(!dialog.open||!m||!env)return;
  art.draw(ctx,source,t,o,env,m.state.caption);
  txt('clipTime',label(t));txt('clipTotal',' / '+seconds(total));
  wave.setAttribute('aria-valuenow',t.toFixed(2));
  drawWave()
 }
 function drawWave(){
  if(!dialog.open||!m)return;
  const r=Math.min(2,devicePixelRatio||1),width=wave.clientWidth,height=wave.clientHeight;
  if(!width||!height)return;
  if(wave.width!==Math.round(r*width)||wave.height!==Math.round(r*height)){
   wave.width=Math.round(width*r);wave.height=Math.round(height*r)
  }
  const g=wave.getContext('2d'),accent=document.body.dataset.skin==='retro'?'#78ffbc':'#f8ff21';
  const a=width*o.start/total,b=width*(o.start+o.duration)/total,mid=height/2;
  g.setTransform(r,0,0,r,0,0);g.clearRect(0,0,width,height);
  g.fillStyle=accent+'12';g.fillRect(a,0,b-a,height);
  const n=Math.max(2,Math.floor(width/3)),energy=m.vu;
  for(let i=0;i<n;i++){
   const k=Math.floor(i*energy[0].length/n),x=width*i/n;
   const h=Math.max(1.6,(mid-5)*Math.min(1,Math.sqrt(Math.max(energy[0][k],energy[1][k])*4.8)));
   g.fillStyle=x>=a&&x<b?accent:'#757471';g.fillRect(x,mid-h,2,h*2)
  }
  for(const t of m.shots||[]){g.fillStyle='#fffc';g.fillRect(t/total*width,0,1,6)}
  g.strokeStyle=accent;g.lineWidth=1;g.strokeRect(a+.5,.5,b-a-1,height-1);
  if(o.duration<total){
   const handle=Math.min(7,(b-a)*.15);g.fillStyle=accent;
   g.fillRect(a,0,handle,height);g.fillRect(b-handle,0,handle,height);
   g.fillStyle='#222';g.fillRect(a+handle/2,mid-6,1,12);g.fillRect(b-handle/2,mid-6,1,12)
  }
  const x=clamp(position/total*width,1,width-1);
  g.fillStyle='#fff';g.fillRect(x-1,0,2,height);
  g.beginPath();g.moveTo(x-5,0);g.lineTo(x+5,0);g.lineTo(x,7);g.fill()
 }
 function timeFor(t){return Math.max(0,StudioWeb.time(t,total,data.project.duration))}
 function align(t,force){
  if(!source||!source.readyState)return;
  const at=Math.min(timeFor(t),Math.max(0,source.duration-.001));
  if(force||(!source.seeking&&Math.abs(source.currentTime-at)>.085))source.currentTime=at
 }
 function jump(t){
  position=clamp(t,o.start,o.start+o.duration-.0001);
  sound.currentTime=position;align(position,true);paint()
 }
 function drawTiles(){
  if(!dialog.open||!m||!env)return;
  dialog.querySelectorAll('[data-scene]').forEach(b=>{
   const style=b.dataset.scene,c=b.querySelector('canvas'),g=c.getContext('2d',{alpha:false});
   art.draw(g,source,position,{...o,style},env,null,true)
  })
 }
 function setRunning(v){
  running=v;
  $('clipPlay').innerHTML=icon(v?'pause':'play');
  $('clipPlay').setAttribute('aria-label',v?'Pausar':'Reproducir');
  setIcons()
 }
 function stop(){
  cancelAnimationFrame(raf);sound?.pause();source?.pause();
  if(running)setRunning(false)
 }
 function tick(ms){
  if(!running||!dialog.open)return;
  if(sound.ended||sound.currentTime>=o.start+o.duration-.006){
   stop();
   if(repeating){jump(o.start);start()}else jump(o.start+o.duration-.04);
   return
  }
  if(ms-stamp>=1000/30-1){
   position=sound.currentTime;align(position,false);paint();stamp=ms
  }
  raf=requestAnimationFrame(tick)
 }
 function start(){
  if(controller||!sound||running)return;
  if(position>=o.start+o.duration-.045||position<o.start)jump(o.start);
  const token=openToken;
  setRunning(true);align(position,false);
  if(art.isVideo(o.style))source?.play().catch(()=>{});
  sound.play().catch(e=>{if(token===openToken&&e.name!=='AbortError'){stop();message('Pulsa reproducir de nuevo para escuchar el clip.')}});
  raf=requestAnimationFrame(tick)
 }
 function toggle(){if(running)stop();else start()}
 function drawMoments(){
  const target=$('clipMoments');
  if(o.duration>=total-.001){target.innerHTML='';return}
  target.innerHTML=moments.length?'<div class="clipNote">Momentos sugeridos</div>'+moments.map((r,i)=>
   '<button data-moment="'+i+'" title="'+esc(r.reason)+'"><b>0'+(i+1)+'</b><span><strong>'+esc(r.label)+'</strong><span>'+esc(r.reason)+'</span></span><time>'+label(r.start)+'</time></button>').join(''):
   '<p>Arrastra la selección sobre la onda para elegir el inicio.</p>';
  target.querySelectorAll('button').forEach((b,i)=>b.onclick=()=>shift(moments[i].start));
  setRegion()
 }
 function setRegion(){
  txt('clipStart',seconds(o.start));txt('clipLen',seconds(o.duration));
  show($('clipOffset'),o.duration<total-.001);
  $('clipBack').disabled=o.start<.001;
  $('clipForward').disabled=o.start+o.duration>=total-.001;
  $('clipTip').textContent=o.duration<total-.001?'Arrastra la selección o toca la onda para cambiar de punto':'Toca la onda para cambiar de punto';
  dialog.querySelectorAll('[data-moment]').forEach((b,i)=>b.setAttribute('aria-pressed',String(Math.abs(o.start-moments[i].start)<.002)));
  state('[data-length]','length',o.duration)
 }
 function shift(t){
  stop();o.start=clamp(snap(t),0,total-o.duration);
  setRegion();jump(o.start)
 }
 function duration(length,initial=false){
  stop();o.duration=length;
  moments=length<total-.001?window.Highlights.suggest(m,m.shots||[],length):[];
  if(!initial)o.start=moments[0]?.start||0;
  o.start=clamp(o.start,0,total-length);
  drawMoments();setRegion();jump(o.start)
 }
 function visuals(){
  const [w,h]=art.sizes[o.aspect];
  const size=Math.max(w,h)/860;
  if(canvas.width!==Math.round(w/size)||canvas.height!==Math.round(h/size)){
   canvas.width=Math.round(w/size);canvas.height=Math.round(h/size)
  }
  canvas.style.aspectRatio=w+'/'+h;
  txt('clipSize',w+' × '+h);txt('colorName',art.colors[o.palette][3]);
  state('[data-aspect]','aspect',o.aspect);state('[data-scene]','scene',o.style);state('[data-swatch]','swatch',o.palette);
  show($('clipFocusBlock'),art.isVideo(o.style));
  show($('clipSubsBlock'),!!m.state.caption?.subtitles?.items?.length);
  $('clipY').disabled=!o.title&&!o.line;
  $('typePulse').disabled=$('clearClip').disabled=$('clipY').disabled;
  paint()
 }
 function build(){
  $('clipScenes').innerHTML=art.styles(!!m.video).map(style=>'<button data-scene="'+style+'"><canvas width="268" height="180"></canvas><span>'+art.labels[style]+'</span></button>').join('');
  $('clipColors').innerHTML=art.colors.map((p,i)=>'<button data-swatch="'+i+'" title="'+p[3]+'" aria-label="'+p[3]+'"><i style="background:linear-gradient(123deg,'+p[1]+' 65%,'+p[2]+' 65%)"></i></button>').join('');
  const times=[6,10,15,30].filter(d=>d<total-.001);
  if(o.duration<total-.001&&!times.includes(o.duration))times.push(o.duration);
  times.push(total);
  $('clipLengths').innerHTML=times.map(d=>'<button data-length="'+d+'">'+(d===total?'Todo':d+' s')+'</button>').join('');
  for(const [attr,fn] of Object.entries({
   scene:x=>{o.style=x;stop();align(position,true);visuals()},
   swatch:x=>{o.palette=+x;visuals();drawTiles()},
   aspect:x=>{o.aspect=x;visuals()},
   length:x=>duration(+x),page:x=>{dialog.dataset.clipPage=x;state('[data-page]','page',x);$('clipOptions').scrollTop=0;$('clipArt').scrollTop=0}
  }))dialog.querySelectorAll('[data-'+attr+']').forEach(b=>b.onclick=()=>fn(b.dataset[attr]));
  for(const [id,key] of Object.entries({clipTitle:'title',clipLine:'line',clipFocus:'focus',clipY:'y',showSpectrum:'spectrum',typePulse:'pulse',clipSubs:'subs'})){
   const el=$(id),prop=el.type==='checkbox'?'checked':'value';
   el[prop]=o[key];
   el.oninput=()=>{o[key]=el.type==='range'?+el.value:el[prop];visuals();if(key==='focus')drawTiles()}
  }
  $('clearClip').onclick=()=>{$('clipTitle').value=$('clipLine').value=o.title=o.line='';visuals()};
  $('clipBack').onclick=()=>shift(o.start-.04);
  $('clipForward').onclick=()=>shift(o.start+.04);
  $('clipPlay').onclick=$('clipDisplay').onclick=toggle;
  $('clipLoop').onclick=()=>{repeating=!repeating;$('clipLoop').setAttribute('aria-pressed',String(repeating))};
  $('clipLoop').setAttribute('aria-pressed',String(repeating));
  wave.setAttribute('aria-valuemax',total);
  $('clipBundle').hidden=$('clipNotice').hidden=$('clipJob').hidden=true;
  $('clipOptions').scrollTop=$('clipArt').scrollTop=0;
  setIcons()
 }
 function segment(buffer){
  // Masters in this app are always stereo 16-bit PCM WAV with a 44-byte header.
  const input=new DataView(buffer);
  if(input.getUint32(24,true)!==48000||input.getUint16(32,true)!==4)throw Error('La mezcla no tiene el formato esperado.');
  const n=Math.round(o.duration*48000);
  const a=Math.max(0,Math.min(Math.round(o.start*48000),Math.floor((buffer.byteLength-44)/4)-n));
  const result=buffer.slice(44+4*a,44+4*(a+n));
  const head=buffer.slice(0,44),out=new DataView(head);
  out.setUint32(4,36+result.byteLength,true);out.setUint32(40,result.byteLength,true);
  return new Blob([head,result],{type:'audio/wav'})
 }
 function save(blob,name){
  if(!blob?.size)throw Error('El navegador no ha generado ningún archivo.');
  const url=URL.createObjectURL(blob);
  download(url,prefix()+name);
  setTimeout(()=>URL.revokeObjectURL(url),90000)
 }
 function freeze(on){
  for(const node of dialog.children)if(!['clipJob','clipBundle'].includes(node.id))node.inert=on
 }
 const formats={story:'9:16 · Reels y Shorts',post:'4:5 · Muro',square:'1:1 · Cuadrado',wide:'16:9 · Panorámico'};
 const picked=()=>Array.from($('bundleFormats').querySelectorAll('input:checked'),el=>el.value);
 function hideBundle(){
  $('clipBundle').hidden=true;freeze(false);
  $('packClips').focus({preventScroll:true})
 }
 function subsForClip(){
  const cues=o.subs&&m.state.caption?.subtitles?.items||[];
  return {items:cues.filter(i=>i.start<o.start+o.duration&&i.end>o.start).map(i=>({
   start:Math.max(0,i.start-o.start),end:Math.min(o.duration,i.end-o.start),text:i.text
  })).filter(i=>i.end-i.start>=.001)}
 }
 function showBundle(){
  if(controller)return;
  stop();
  if(art.isVideo(o.style)&&(!source||source.readyState<2||source.seeking))return message('Espera a que se vea el fotograma y vuelve a pulsar Paquete.');
  const block=$('bundleFormats');
  block.innerHTML=Object.entries(formats).map(([id,name])=>{
   const [w,h]=art.sizes[id];
   return '<label><canvas width="'+Math.round(132*w/Math.max(w,h))+'" height="'+Math.round(132*h/Math.max(w,h))+'"></canvas><span>'+name+'<small>'+w+' × '+h+'</small></span><input type="checkbox" value="'+id+'" '+(id===o.aspect||id==='story'||id==='square'?'checked':'')+'></label>'
  }).join('');
  freeze(true);$('clipBundle').hidden=false;
  for(const el of block.querySelectorAll('label')){
   const aspect=el.querySelector('input').value;
   art.draw(el.querySelector('canvas').getContext('2d'),source,position,{...o,aspect},env,m.state.caption)
  }
  block.onchange=()=>{
   const n=picked().length;
   $('runBundle').disabled=!n;
   txt('bundleNote',n?seconds(o.duration)+' por vídeo · '+n*2+' archivos multimedia'+(subsForClip().items.length?' · SRT y VTT del tramo':'')+'. Se crean uno a uno en este dispositivo.':'Selecciona al menos un formato.')
  };
  block.onchange();$('closeBundle').focus({preventScroll:true})
 }
 async function exportFile(kind){
  if(controller||!m)return;
  stop();rememberDraft();
  const useVideo=art.isVideo(o.style);
  const batch=kind==='pack',still=kind==='poster';
  if((still||batch)&&useVideo&&(!source||source.readyState<2||source.seeking))return message('Espera a que se vea el fotograma y vuelve a intentarlo.');
  const list=batch?picked():[o.aspect];
  if(!list.length)return;
  if(batch)hideBundle();
  controller=new AbortController();
  const {signal}=controller;
  const progress=$('clipProgress');progress.value=0;
  txt('clipMessage',still?'Preparando portada':'Preparando la mezcla');
  freeze(true);$('clipJob').hidden=false;$('abortClip').focus({preventScroll:true});
  try{
   if(document.fonts)await Promise.all([document.fonts.load('800 32px Barlow'),document.fonts.load('italic 590 32px Display')]);
   if(signal.aborted)return;
   const files={};
   const wav=still?null:segment(await (await fetch(m.url,{signal})).arrayBuffer());
   for(const [i,aspect] of list.entries()){
    if(signal.aborted)return;
    const [width,height]=art.sizes[aspect];
    const basename=o.style+'-'+width+'x'+height;
    const opts={...o,aspect},draw=(g,v,t)=>art.draw(g,v,t,opts,env,m.state.caption);
    if(still||batch){
     const c=document.createElement('canvas');c.width=width;c.height=height;
     draw(c.getContext('2d',{alpha:false}),source,position);
     const png=await new Promise(r=>c.toBlob(r,'image/png'));
     c.width=c.height=0;
     if(signal.aborted)return;
     if(still){save(png,'-portada.png');message('Portada PNG preparada · '+width+' × '+height);return}
     if(!png)throw Error('No se pudo crear la portada.');
     files[basename+'.png']=new Uint8Array(await png.arrayBuffer())
    }
    const update=(x,mode)=>{
     if(signal.aborted)return;
     progress.value=(i+x)/list.length;
     txt('clipMessage',(batch?'Vídeo '+(i+1)+' de '+list.length+' · ':'')+(mode==='realtime'?'Grabando en tiempo real':'Creando MP4')+' · '+Math.round(x*100)+' %')
    };
    const blob=await makeMovie(useVideo?m.video:null,data.project.duration,o.duration,wav,update,null,signal,{width,height,start:o.start,total,draw});
    if(signal.aborted)return;
    const ext=blob.type.includes('mp4')?'mp4':'webm';
    if(batch)files[basename+'.'+ext]=new Uint8Array(await blob.arrayBuffer());
    else {save(blob,'-'+o.style+'.'+ext);message('Vídeo '+ext.toUpperCase()+' preparado · '+seconds(o.duration))}
   }
   if(batch&&!signal.aborted){
    const sub=subsForClip();
    if(sub.items.length)for(const ext of ['srt','vtt'])files['subtitulos.'+ext]=fflate.strToU8(Subtitles.serialize(sub,ext));
    if(useVideo&&(data.project.mode==='demo'||data.project.key==='azotea')){
     const cr=await fetch('media/'+(data.project.key==='azotea'?'ritmo-credits.md':'credits.md'),{signal});
     if(!cr.ok)throw Error('No se pudieron incluir los créditos del material de ejemplo.');
     files['creditos.md']=new Uint8Array(await cr.arrayBuffer())
    }
    if(signal.aborted)return;
    save(new Blob([fflate.zipSync(files,{level:0})],{type:'application/zip'}),'-redes.zip');
    message('ZIP preparado · '+list.length+(list.length===1?' formato':' formatos'))
   }
  }catch(e){if(!signal.aborted)message(e.message||'No se ha podido crear el archivo.')}
  finally{
   $('clipJob').hidden=true;freeze(false);
   if(signal.aborted)message('Exportación cancelada. El clip sigue abierto.');
   controller=null;
   $(still?'coverPNG':batch?'packClips':'saveClip').focus({preventScroll:true})
  }
 }
 function close(){
  if(controller){controller.abort();return}
  if(!$('clipBundle').hidden){hideBundle();return}
  rememberDraft();stop();openToken++;
  clearTimeout(noticeTimer);
  for(const node of [source,sound]){
   if(!node)continue;
   node.onseeked=node.onloadeddata=node.onloadedmetadata=node.onerror=null;
   node.removeAttribute('src');node.load()
  }
  dialog.close();drag=env=source=sound=m=o=null;
  $('openClips').focus({preventScroll:true})
 }
 function open(){
  if(!st||busy||dialog.open)return;
  toggleShelf(false);pause();
  const token=++openToken;
  m=data[which];total=m.state.duration;
  const title=m.state.caption;
  const previous=which==='B'?st.clip:null;
  const hasSubs=!!title?.subtitles?.items?.length;
  o=sanitize(previous||{
   title:title?.enabled?title.main:data.project.title.replace(/\.[a-z0-9]{2,5}$/i,''),
   line:title?.enabled?title.line:'',y:hasSubs&&title.subtitles.position!=='top'?30:68,
   palette:m.video?0:4,focus:title?.focus,duration:Math.min(6,total),
   spectrum:!hasSubs,subs:true
  },total,!!m.video);
  position=o.start;repeating=true;
  txt('clipProject',data.project.title+'  /  '+({A:'Referencia A',B:'Montaje B',C:'Toma C'})[which]);
  env=window.Highlights.envelope(m);
  sound=new Audio(m.url);sound.preload='auto';
  sound.volume=audio.volume;sound.muted=muted;
  if(m.video){
   source=document.createElement('video');source.playsInline=true;source.muted=true;
   source.preload='auto';source.onloadedmetadata=()=>{if(token===openToken)align(position,true)};
   source.onseeked=source.onloadeddata=()=>{
    if(token!==openToken)return;
    paint();if(!running||!stills){drawTiles();stills=true}
   };
   source.onerror=()=>{if(token===openToken)message('No se puede leer el vídeo. Puedes usar Vinilo u Órbita con el audio.')};
   source.src=m.video
  }
  dialog.dataset.clipPage='art';state('[data-page]','page','art');
  dialog.showModal();stills=false;
  build();visuals();duration(o.duration,!!previous);drawTiles();
  if(document.fonts)document.fonts.ready.then(()=>{if(token===openToken)paint()});
  if(m.stats.lufs<=-75)message('La mezcla está en silencio. Revisa las pistas antes de exportar.');
  else if(muted)message('El monitor está silenciado en la mesa. La exportación conserva el audio.');
  else if(m.state.solo)message('Solo se exportará la pista que has aislado.');
  $('leaveClips').focus({preventScroll:true})
 }
 const point=e=>{
  const box=wave.getBoundingClientRect();return clamp((e.clientX-box.left)/box.width,0,1)*total
 };
 wave.onpointerdown=e=>{
  if(e.button!==0||controller)return;
  stop();wave.setPointerCapture(e.pointerId);
  const t=point(e);drag={x:e.clientX,at:t,start:o.start,move:false};
  wave.focus({preventScroll:true})
 };
 wave.onpointermove=e=>{
  if(!drag||!wave.hasPointerCapture(e.pointerId))return;
  if(Math.abs(e.clientX-drag.x)<3&&!drag.move)return;
  drag.move=true;
  if(o.duration===total)jump(point(e));else shift(drag.start+point(e)-drag.at)
 };
 wave.onpointerup=e=>{
  if(!drag)return;
  const t=point(e);
  if(!drag.move){
   if(t<o.start||t>o.start+o.duration)shift(t-o.duration/2);
   jump(snap(t))
  }
  drag=null
 };
 wave.onlostpointercapture=()=>drag=null;
 dialog.addEventListener('keydown',e=>{
  e.stopPropagation();
  if(controller||!$('clipBundle').hidden)return;
  if(e.target.matches('input,textarea,select'))return;
  if(e.code==='Space'&&!e.target.matches('button:not(#clipDisplay,#clipPlay)')){e.preventDefault();if(!e.repeat)toggle()}
  if(['ArrowLeft','ArrowRight'].includes(e.key)){
   e.preventDefault();stop();
   const delta=(e.key==='ArrowRight'?1:-1)*.04;
   if(e.shiftKey)shift(o.start+delta);else jump(snap(position+delta))
  }
 });
 dialog.addEventListener('cancel',e=>{e.preventDefault();close()});
 for(const type of ['dragover','drop'])dialog.addEventListener(type,e=>{e.preventDefault();e.stopPropagation()});
 new ResizeObserver(drawWave).observe(wave);
 document.addEventListener('visibilitychange',()=>{if(dialog.open&&document.hidden)stop()});
 $('coverPNG').onclick=()=>exportFile('poster');
 $('saveClip').onclick=()=>exportFile('video');
 $('packClips').onclick=showBundle;
 $('runBundle').onclick=()=>exportFile('pack');
 $('closeBundle').onclick=hideBundle;
 $('abortClip').onclick=()=>controller?.abort();
 $('leaveClips').onclick=close;
 $('openClips').onclick=open;
 return {open,sanitize}
})();
