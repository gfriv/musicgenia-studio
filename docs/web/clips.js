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
  const cfg={face:['print','lcd'].includes(q.face)?q.face:'basic',style:choices.includes(q.style)?q.style:choices[0],duration,
   aspect:Object.hasOwn(art.sizes,q.aspect)?q.aspect:'story',
   start:num(q.start,0,Math.max(0,d-duration),0),palette:Math.round(num(q.palette,0,art.colors.length-1,0)),
   y:num(q.y,20,78,68),focus:num(q.focus,0,100,50),spectrum:q.spectrum!==false,
   title:text(q.title,36),line:text(q.line,38),subs:q.subs!==false,pulse:q.pulse!==false};
  cfg.director=Sequence.clean(q.director,cfg,hasVideo);
  return cfg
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
  seq.draw(ctx,source,t,comparison?single():o,env,m.state.caption);
  trackScene()
  txt('clipTime',label(o.director.enabled?t-o.start:t));txt('clipTotal',' / '+seconds(o.director.enabled?o.duration:total));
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
  const g=wave.getContext('2d'),{wave:[accent,dim,cut],light}=StudioSkin.signals();
  const a=width*o.start/total,b=width*(o.start+o.duration)/total,mid=height/2;
  g.setTransform(r,0,0,r,0,0);g.clearRect(0,0,width,height);
  g.fillStyle=accent+'1c';g.fillRect(a,0,b-a,height);
  const n=Math.max(2,Math.floor(width/3)),energy=m.vu;
  for(let i=0;i<n;i++){
   const k=Math.floor(i*energy[0].length/n),x=width*i/n;
   const h=Math.max(1.6,(mid-5)*Math.min(1,Math.sqrt(Math.max(energy[0][k],energy[1][k])*4.8)));
   g.fillStyle=x>=a&&x<b?accent:dim;g.fillRect(Math.round(x*r)/r,mid-h,2,h*2)
  }
  g.fillStyle=cut;for(const t of m.shots||[])g.fillRect(Math.round(t/total*width*r)/r,0,1,6);
  g.strokeStyle=accent;g.lineWidth=1;g.strokeRect(a+.5,.5,b-a-1,height-1);
  if(o.duration<total){
   const handle=Math.min(7,(b-a)*.15);g.fillStyle=accent;
   g.fillRect(a,0,handle,height);g.fillRect(b-handle,0,handle,height);
   g.fillStyle='#101113';g.fillRect(a+handle/2,mid-6,1,12);g.fillRect(b-handle/2,mid-6,1,12)
  }
  const x=Math.round(clamp(position/total*width,1,width-1)*r)/r;
  g.fillStyle=light;g.fillRect(x-1,0,2,height);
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
   art.draw(g,source,position,{...sceneNow(),style},env,null,true)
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
  if(seq.needsVideo(o)||comparison&&art.isVideo(o.style))source?.play().catch(()=>{});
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
  stop();endCompare();checkpoint('offset');o.start=clamp(snap(t),0,total-o.duration);
  if(o.director.enabled){for(const x of seq.list(o))x.reason='Tramo desplazado';queueThumbs()}
  setRegion();jump(o.start);if(o.director.enabled)sceneUI()
 }
 function duration(length,initial=false){
  stop();endCompare();const old=o.duration;
  if(!initial)checkpoint();
  o.duration=length;seq.fit(o,old);
  moments=length<total-.001?window.Highlights.suggest(m,m.shots||[],length):[];
  if(!initial)o.start=moments[0]?.start||0;
  o.start=clamp(o.start,0,total-length);
  drawMoments();setRegion();jump(o.start);if(!initial&&o.director.enabled){renderRail();sceneUI()}
 }
 function visuals(){
  const [w,h]=art.sizes[o.aspect];
  const size=Math.max(w,h)/860;
  if(canvas.width!==Math.round(w/size)||canvas.height!==Math.round(h/size)){
   canvas.width=Math.round(w/size);canvas.height=Math.round(h/size)
  }
  canvas.style.aspectRatio=w+'/'+h;
  txt('clipSize',w+' × '+h);state('[data-aspect]','aspect',o.aspect);
  show($('clipSubsBlock'),!!m.state.caption?.subtitles?.items?.length);
  designUI();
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
   scene:x=>{stop();endCompare();checkpoint();sceneNow().style=x;align(position,false);visuals();sceneUI();renderRail()},
   swatch:x=>{stop();endCompare();checkpoint();sceneNow().palette=+x;visuals();drawTiles();renderRail()},
   aspect:x=>{endCompare();checkpoint();o.aspect=x;visuals()},
   length:x=>duration(+x),page:x=>{dialog.dataset.clipPage=x;state('[data-page]','page',x);$('clipOptions').scrollTop=0;$('clipArt').scrollTop=0}
  }))dialog.querySelectorAll('[data-'+attr+']').forEach(b=>b.onclick=()=>fn(b.dataset[attr]));
  for(const [id,key] of Object.entries({clipTitle:'title',clipLine:'line',clipFocus:'focus',clipY:'y',showSpectrum:'spectrum',typePulse:'pulse',clipSubs:'subs'})){
   const el=$(id),prop=el.type==='checkbox'?'checked':'value';
   el[prop]=o[key];
   el.oninput=()=>{
    stop();endCompare();checkpoint(id);
    const target=key==='focus'?sceneNow():key==='title'||key==='line'?textNow():o;
    target[key]=el.type==='range'?+el.value:el[prop];
    if(key==='title'||key==='line'){
     $('clipY').disabled=$('typePulse').disabled=$('clearClip').disabled=!target.title&&!target.line;paint()
    }else if(key==='focus'){drawTiles();queueThumbs();paint()}
    else paint()
   }
  }
  $('clearClip').onclick=()=>{stop();endCompare();checkpoint();textNow().title=textNow().line='';visuals()};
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
  for(const node of dialog.children)if(!['clipJob','clipBundle','clipTemplate'].includes(node.id))node.inert=on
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
  endCompare();
  if(seq.needsVideo(o)&&(!source||source.readyState<2||source.seeking))return message('Espera a que se vea el fotograma y vuelve a pulsar Paquete.');
  const block=$('bundleFormats');
  block.innerHTML=Object.entries(formats).map(([id,name])=>{
   const [w,h]=art.sizes[id];
   return '<label><canvas width="'+Math.round(132*w/Math.max(w,h))+'" height="'+Math.round(132*h/Math.max(w,h))+'"></canvas><span>'+name+'<small>'+w+' × '+h+'</small></span><input type="checkbox" value="'+id+'" '+(id===o.aspect||id==='story'||id==='square'?'checked':'')+'></label>'
  }).join('');
  freeze(true);$('clipBundle').hidden=false;
  for(const el of block.querySelectorAll('label')){
   const aspect=el.querySelector('input').value;
   seq.draw(el.querySelector('canvas').getContext('2d'),source,position,{...o,aspect},env,m.state.caption)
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
  endCompare();const useVideo=seq.needsVideo(o);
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
   if(document.fonts)await Promise.all([document.fonts.load('800 32px Barlow'),document.fonts.load('italic 590 32px Display'),document.fonts.load('700 32px Oxanium')]);
   if(signal.aborted)return;
   const files={};
   const wav=still?null:segment(await (await fetch(m.url,{signal})).arrayBuffer());
   for(const [i,aspect] of list.entries()){
    if(signal.aborted)return;
    const [width,height]=art.sizes[aspect];
    const basename=(o.director.enabled?'montaje':o.style)+'-'+width+'x'+height;
    const opts={...o,aspect},draw=(g,v,t)=>seq.draw(g,v,t,opts,env,m.state.caption);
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
    else {save(blob,'-'+(o.director.enabled?'montaje':o.style)+'.'+ext);message('Vídeo '+ext.toUpperCase()+' preparado · '+seconds(o.duration))}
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
    if(o.director.enabled){
     const rows=seq.list(o).map((scene,i)=>[two(i+1),scene.at.toFixed(2),seq.cut(o,i).toFixed(2),art.labels[scene.style],art.colors[scene.palette][3],
      i?({cut:'Corte',mix:'Fundido',push:'Barrido',iris:'Iris'})[scene.transition]:'Inicio'].join(','));
     files['escenas.csv']=fflate.strToU8('\ufeffEscena,Inicio (s),Fin (s),Estilo,Color,Entrada\r\n'+rows.join('\r\n')+'\r\n')
    }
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
  if(!$('clipTemplate').hidden){hideStyle();return}
  rememberDraft();stop();resetStrip();openToken++;
  former=null;undoCuts=[];redoCuts=[];dragCut=null;comparison=false;dialog.classList.remove('comparing');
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
  position=o.start;activeScene=-2;repeating=true;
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
  build();viewPanel('mix');before(false);duration(o.duration,!!previous);
  if(location.hash==='#montaje'&&directEntry){
   directEntry=false;
   if(!o.director.scenes.length)seq.applyPlan(o,m);
   o.director.enabled=true
  }
  updateDeck();
  if(document.fonts)Promise.allSettled([document.fonts.ready,document.fonts.load('700 32px Oxanium')]).then(()=>{if(token===openToken)paint()});
  if(m.stats.lufs<=-75)message('La mezcla está en silencio. Revisa las pistas antes de exportar.');
  else if(muted)message('El monitor está silenciado en la mesa. La exportación conserva el audio.');
  else if(m.state.solo)message('Solo se exportará la pista que has aislado.');
  $('leaveClips').focus({preventScroll:true})
 }
 let directEntry=true;
 // Scene editor. Commands are local to the visual design, never to the audio undo stack.
 const seq=Sequence;
 let undoCuts=[],redoCuts=[],activeScene=-2,priorKey='',priorTime=0,comparison=false;
 let stripVideo,stripJob=0,dragCut,quietTimer;
 const two=k=>String(k).padStart(2,'0');
 const single=()=>({...o,director:null});
 function checkpoint(key=''){
  if(!o.director.enabled)return;
  const stamp=performance.now();
  if(!key||key!==priorKey||stamp-priorTime>700){
   undoCuts.push(copy(o));if(undoCuts.length>35)undoCuts.shift()
  }
  priorTime=stamp;priorKey=key;redoCuts.length=0;historyUI()
 }
 function historyUI(){
  $('backCut').disabled=!undoCuts.length;
  $('redoCut').disabled=!redoCuts.length
 }
 function restore(from,to){
  if(!from.length||!o.director.enabled)return;
  stop();before(false);to.push(copy(o));o=from.pop();priorKey='';
  $('clipY').value=o.y;$('typePulse').checked=o.pulse;$('showSpectrum').checked=o.spectrum;$('clipSubs').checked=o.subs;
  state('[data-face]','face',o.face);
  moments=o.duration<total-.001?window.Highlights.suggest(m,m.shots||[],o.duration):[];
  drawMoments();setRegion();updateDeck();jump(position);historyUI()
 }
 function before(value){
  comparison=!!value;
  $('compareCut').setAttribute('aria-pressed',String(comparison));
  $('compareCut').querySelector('span').textContent=comparison?'Volver al montaje':'Ver antes';
  dialog.classList.toggle('comparing',comparison);
  if(running&&source&&comparison&&art.isVideo(o.style))source.play().catch(()=>{});
  if(m)paint()
 }
 function endCompare(){
  if(comparison)before(false)
 }
 const sceneNow=()=>seq.get(o,position);
 function textNow(){
  const local=sceneNow();
  return local.words||o
 }
 function setText(){
  const target=textNow();
  $('clipTitle').value=target.title;$('clipLine').value=target.line;
  $('customScene').checked=!!sceneNow().words;
  $('clipY').disabled=!target.title&&!target.line;
  $('typePulse').disabled=$('clearClip').disabled=$('clipY').disabled
 }
 function designUI(){
  const entry=sceneNow();
  $('clipFocus').value=entry.focus;
  show($('clipFocusBlock'),art.isVideo(entry.style));
  txt('colorName',art.colors[entry.palette][3]);
  state('[data-scene]','scene',entry.style);
  state('[data-swatch]','swatch',entry.palette);
  setText()
 }
 function sceneUI(){
  const i=seq.index(o,position),list=seq.list(o),x=list[i];
  txt('designName',x?'Escena '+two(i+1):'Escena');
  if(!x)return;
  const e=seq.cut(o,i),len=e-x.at;
  txt('sceneNumber',two(i+1));
  txt('sceneName',art.labels[x.style]+' · '+seconds(len));txt('sceneReason',x.reason);
  txt('sceneAt',seconds(x.at));
  $('sceneEarlier').disabled=i===0||x.at-list[i-1].at<seq.gap+.039;
  $('sceneLater').disabled=i===0||len<seq.gap+.039;
  $('transition').value=i?x.transition:'cut';$('transition').disabled=i===0;
  $('removeScene').disabled=list.length<=1;
  $('splitScene').disabled=list.length>=12||len<2*seq.gap-.0001;
  $('customScene').checked=!!x.words;
  state('[data-piece]','piece',i);

 }
 function trackScene(){
  const i=seq.index(o,position);
  if(i>=0)$('railHead').style.left=((position-o.start)/o.duration*100)+'%';
  if(i===activeScene)return;
  activeScene=i;
  designUI();sceneUI()
 }
 function viewPanel(panel){
  dialog.dataset.inspector=panel;
  state('[data-panel]','panel',panel);
  $('clipOptions').scrollTop=0
 }
 function updateDeck(){
  const yes=o.director.enabled;
  dialog.classList.toggle('directorOn',yes);
  $('autoCut').setAttribute('aria-pressed',String(yes));
  $('oneScene').setAttribute('aria-pressed',String(!yes));
  $('cutRail').hidden=$('compareCut').hidden=!yes;
  state('[data-pace]','pace',o.director.pace);
  state('[data-face]','face',o.face);
  if(!yes&&dialog.dataset.clipPage==='mix')dialog.querySelector('[data-page=art]').click();
  activeScene=-2;historyUI();renderRail();visuals();drawTiles()
 }
 function montage(makeNew=false,pace){
  stop();endCompare();
  const d=o.director;
  if(makeNew||!d.scenes.length){
   checkpoint();
   if(pace)d.pace=pace;else if(makeNew)d.seed=(d.seed+1)%10000;
   seq.applyPlan(o,m)
  }
  d.enabled=true;viewPanel('mix');
  position=o.start;updateDeck();jump(position)
 }
 function previous(){
  stop();endCompare();o.director.enabled=false;
  updateDeck();jump(position)
 }
 function goScene(i){
  const list=seq.list(o),x=list[i];
  if(!x)return;
  stop();endCompare();
  // Show the incoming design after its transition instead of the previous image.
  const dur=seq.cut(o,i)-x.at,offset=i&&x.transition!=='cut'?Math.min(.36,dur*.45):.04;
  jump(o.start+seq.grid(x.at+offset));viewPanel('mix')
 }
 function nudge(i,t,snapToMusic=false){
  const list=seq.list(o),item=list[i];
  if(!i||!item)return false;
  const lo=seq.grid(list[i-1].at+seq.gap);
  const hi=Math.floor((seq.cut(o,i)-seq.gap+.00001)*fps)/fps;
  const marked=snapToMusic?Arrange.nearest(m,o.start+t,o.start+lo,o.start+hi)-o.start:t;
  const next=clamp(seq.grid(marked),lo,hi);
  if(item.at===next)return false;
  item.at=next;item.reason=snapToMusic?'Ajuste con imán':'Edición manual';
  return true
 }
 function moveBoundary(steps){
  if(activeScene<1)return;
  stop();endCompare();checkpoint('nudge');
  const i=activeScene;
  nudge(i,seq.list(o)[i].at+steps/fps);
  renderRail();goScene(i);sceneUI()
 }
 function divide(){
  if(!o.director.enabled||$('splitScene').disabled)return;
  stop();endCompare();checkpoint();
  const i=seq.index(o,position),parts=seq.list(o),x=parts[i],end=seq.cut(o,i);
  const lo=seq.grid(x.at+seq.gap),hi=Math.floor((end-seq.gap+.00001)*fps)/fps;
  let t=position-o.start;
  if(t<lo||t>hi)t=(x.at+end)/2;
  if($('cutMagnet').checked)t=Arrange.nearest(m,o.start+t,o.start+lo,o.start+hi)-o.start;
  const choices=art.styles(!!m.video),idx=choices.indexOf(x.style);
  const style=choices.slice(idx+1).concat(choices).find(a=>a!==parts[i+1]?.style&&a!==x.style);
  parts.splice(i+1,0,{...copy(x),at:clamp(seq.grid(t),lo,hi),style,reason:'División manual',transition:'cut'});
  renderRail();goScene(i+1);sceneUI()
 }
 function remove(){
  const list=seq.list(o),i=activeScene;
  if(i<0||list.length<2)return;
  stop();endCompare();checkpoint();
  list.splice(i,1);list[0].at=0;list[0].reason='Inicio';
  activeScene=-2;renderRail();goScene(Math.min(i,list.length-1))
 }
 function resetStrip(){
  stripJob++;clearTimeout(quietTimer);
  if(stripVideo){
   stripVideo.onloadeddata=stripVideo.onseeked=stripVideo.onerror=null;
   stripVideo.removeAttribute('src');stripVideo.load();stripVideo=null
  }
 }
 function stripThumbnails(){
  if(!o?.director.enabled||!m?.video)return;
  const tag=++stripJob,queue=seq.list(o).map((scene,i)=>({scene,i})).filter(v=>art.isVideo(v.scene.style));
  if(!queue.length)return;
  const create=!stripVideo;
  const v=stripVideo||document.createElement('video');stripVideo=v;
  v.muted=true;v.playsInline=true;v.preload='auto';
  const next=()=>{
   if(tag!==stripJob||!o||!queue.length)return;
   const {i,scene}=queue.shift();
   const t=o.start+scene.at+Math.min(.38,(seq.cut(o,i)-scene.at)*.5);
   const target=Math.min(timeFor(t),Math.max(0,v.duration-.001));
   const done=()=>{
    if(tag!==stripJob||v.readyState<2||v.seeking)return;
    v.onseeked=null;
    const c=dialog.querySelector('[data-piece="'+i+'"] canvas');
    if(c)art.draw(c.getContext('2d'),v,t,scene,env,null,true);
    next()
   };
   v.onseeked=done;
   if(v.readyState>=2&&!v.seeking&&Math.abs(v.currentTime-target)<.0001)done();
   else v.currentTime=target
  };
  v.onseeked=null;v.onloadeddata=()=>{v.onloadeddata=null;next()};
  if(create)v.src=m.video;
  else if(v.readyState>=1){v.onloadeddata=null;next()}
 }
 function queueThumbs(){
  ++stripJob;clearTimeout(quietTimer);
  quietTimer=setTimeout(stripThumbnails,180)
 }
 function railShape(){
  const list=seq.list(o);
  dialog.querySelectorAll('[data-piece]').forEach((b,i)=>{
   const start=list[i].at/o.duration*100,size=(seq.cut(o,i)-list[i].at)/o.duration*100;
   b.style.left=start+'%';b.style.width=size+'%';
   b.querySelector('time').textContent=seconds(list[i].at);
   const grip=$('cutGrip'+i);if(grip)grip.style.left=start+'%'
  })
 }
 function renderRail(){
  const list=seq.list(o);
  const host=$('cutCells');
  host.innerHTML='';
  if(!list.length){resetStrip();return}
  txt('cutCount',list.length+(list.length===1?' escena':' escenas'));
  host.innerHTML=list.map((x,i)=>'<button data-piece="'+i+'" title="'+two(i+1)+' · '+art.labels[x.style]+'"><canvas width="144" height="82"></canvas><span><b>'+two(i+1)+' · '+art.labels[x.style]+'</b><time></time></span></button>'+
   (i?'<div id="cutGrip'+i+'" class="cutGrip" data-grip="'+i+'" title="Arrastra para mover el corte"></div>':'')).join('');
  railShape();
  host.querySelectorAll('button').forEach((b,i)=>{
   const scene=list[i],t=o.start+scene.at+.08,c=b.querySelector('canvas'),g=c.getContext('2d',{alpha:false});
   art.draw(g,source,t,scene,env,null,true);
   b.onclick=()=>goScene(i)
  });
  state('[data-piece]','piece',seq.index(o,position));queueThumbs()
 }
 function attachDirector(){
  $('oneScene').onclick=previous;
  $('autoCut').onclick=()=>{if(!o.director.enabled)montage()};
  $('newTake').onclick=()=>montage(true);
  $('backCut').onclick=()=>restore(undoCuts,redoCuts);
  $('redoCut').onclick=()=>restore(redoCuts,undoCuts);
  $('sceneEarlier').onclick=()=>moveBoundary(-1);
  $('sceneLater').onclick=()=>moveBoundary(1);
  $('splitScene').onclick=divide;$('removeScene').onclick=remove;
  $('compareCut').onclick=()=>before(!comparison);
  $('transition').onchange=e=>{
   stop();endCompare();checkpoint();
   const i=seq.index(o,position);
   sceneNow().transition=e.target.value;
   jump(o.start+seq.list(o)[i].at+.12)
  };
  $('customScene').onchange=e=>{
   stop();endCompare();checkpoint();
   if(e.target.checked)sceneNow().words={title:o.title,line:o.line};else delete sceneNow().words;
   setText();paint()
  };
  dialog.querySelectorAll('[data-pace]').forEach(b=>b.onclick=()=>{
   if(o.director.pace!==b.dataset.pace)montage(true,b.dataset.pace)
  });
  dialog.querySelectorAll('[data-panel]').forEach(b=>b.onclick=()=>viewPanel(b.dataset.panel));
  dialog.querySelectorAll('[data-face]').forEach(b=>b.onclick=()=>{
   stop();endCompare();checkpoint();o.face=b.dataset.face;state('[data-face]','face',o.face);paint()
  });
  const host=$('cutCells');
  host.onpointerdown=e=>{
   const grip=e.target.closest('[data-grip]');if(!grip||e.button!==0)return;
   stop();endCompare();checkpoint();
   const i=+grip.dataset.grip,x=seq.list(o)[i];
   dragCut={i,id:e.pointerId,x:e.clientX,at:x.at};
   host.setPointerCapture(e.pointerId);e.preventDefault()
  };
  host.onpointermove=e=>{
   if(!dragCut||dragCut.id!==e.pointerId)return;
   const {i,x,at}=dragCut;
   const t=at+(e.clientX-x)*o.duration/host.clientWidth;
   if(nudge(i,t,$('cutMagnet').checked&&!e.altKey)){
    railShape();jump(o.start+seq.list(o)[i].at+.04);sceneUI()
   }
  };
  host.onlostpointercapture=()=>{
   if(!dragCut||!o)return;
   const {i}=dragCut;dragCut=null;
   goScene(i);queueThumbs()
  };
 }
 function arrangeKeys(e){
  if(e.target.matches('input,textarea,select')||!o?.director.enabled)return false;
  const key=e.key.toLowerCase(),ctrl=e.ctrlKey||e.metaKey;
  if(ctrl&&['z','y'].includes(key)){
   e.preventDefault();if(key==='y'||e.shiftKey)restore(redoCuts,undoCuts);else restore(undoCuts,redoCuts);
   return true
  }
  if(ctrl||e.altKey||e.repeat)return false;
  if(key==='s')divide();
  else if(key==='delete')remove();
  else if(key==='[')goScene(activeScene-1);
  else if(key===']')goScene(activeScene+1);
  else return false;
  e.preventDefault();return true
 }
 attachDirector();


 let former=null;
 function selectDesign(next){
  stop();endCompare();o=next;priorKey='';
  $('clipY').value=o.y;$('typePulse').checked=o.pulse;$('showSpectrum').checked=o.spectrum;$('clipSubs').checked=o.subs;
  viewPanel('mix');updateDeck();jump(o.start)
 }
 function showStyle(){
  stop();endCompare();freeze(true);
  $('clipTemplate').hidden=false;
  $('templateWords').checked=false;
  $('templateSync').checked=true;
  $('undoTemplate').hidden=!former;
  txt('templateStatus','');$('templateClose').focus({preventScroll:true})
 }
 function hideStyle(){
  $('clipTemplate').hidden=true;freeze(false);
  $('styleFile').focus({preventScroll:true})
 }
 function saveStyle(){
  const include=$('templateWords').checked;
  const cfg=copy(o);
  delete cfg.subs;delete cfg.start;
  if(!cfg.director.enabled)cfg.director.scenes=[];
  if(!include){
   delete cfg.title;delete cfg.line;
   for(const scene of cfg.director.scenes)delete scene.words
  }
  const doc={format:'musicgenia.clip.1',include,design:cfg};
  const u=URL.createObjectURL(new Blob([JSON.stringify(doc,null,2)],{type:'application/json'}));
  download(u,'MusicGenia-'+(cfg.director.enabled?'montaje':cfg.style)+'.json');
  setTimeout(()=>URL.revokeObjectURL(u),60000);
  txt('templateStatus',include?'Plantilla preparada con los textos.':'Plantilla preparada sin textos.')
 }
 function parseTemplate(doc){
  const cfg=doc?.design;
  if(doc?.format!=='musicgenia.clip.1'||!cfg||!Number.isFinite(cfg.duration)||cfg.duration<1||cfg.duration>60||
     !Object.hasOwn(art.labels,cfg.style)||!Array.isArray(cfg.director?.scenes)||cfg.director.scenes.length>12)
   throw Error('Selecciona un JSON de plantilla de MusicGenia.');
  const template=copy(cfg);
  if(!m.video){
   const fallback={cover:'vinyl',film:'tape',echo:'orbit',split:'drive'};
   const replace=x=>{if(x&&typeof x.style==='string'&&Object.hasOwn(fallback,x.style))x.style=fallback[x.style]};
   replace(template);template.director.scenes.forEach(replace)
  }
  const data=sanitize(template,template.duration,!!m.video);
  if(doc.include!==true){
   data.title=o.title;data.line=o.line;
   for(const scene of data.director.scenes)delete scene.words
  }
  data.subs=o.subs;data.start=o.start;data.duration=o.duration;
  seq.fit(data,cfg.duration);
  const a=seq.list(data);
  for(let i=1;i<a.length;i++){
   if(!$('templateSync').checked){a[i].reason='Plantilla';continue}
   const lo=seq.grid(a[i-1].at+seq.gap);
   const hi=Math.floor((seq.cut(data,i)-seq.gap+.00001)*25)/25;
   const near=Arrange.nearest(m,data.start+a[i].at,data.start+lo,data.start+hi);
   a[i].at=clamp(seq.grid(near-data.start),lo,hi);a[i].reason='Plantilla adaptada'
  }
  return data
 }
 function bindStyle(){
  $('styleFile').onclick=showStyle;$('templateClose').onclick=hideStyle;
  $('saveTemplate').onclick=saveStyle;
  $('readTemplate').onclick=()=>{$('templateInput').value='';$('templateInput').click()};
  $('templateInput').onchange=async e=>{
   const f=e.target.files[0],token=openToken;if(!f)return;
   try{
    if(f.size>64000)throw Error('Esta plantilla supera los 64 kB.');
    const body=await f.text();
    if(token!==openToken||$('clipTemplate').hidden)return;
    const next=parseTemplate(JSON.parse(body));
    former=copy(o);undoCuts=[];redoCuts=[];hideStyle();selectDesign(next);
    message('Plantilla aplicada. En Plantilla puedes volver al diseño anterior.')
   }catch(error){txt('templateStatus',error instanceof SyntaxError?'No se reconoce el archivo de plantilla.':error.message)}
  };
  $('undoTemplate').onclick=()=>{
   if(!former)return;
   const last=former;former=null;undoCuts=[];redoCuts=[];hideStyle();
   selectDesign(last);drawMomentsForCurrent();message('Diseño anterior recuperado.')
  }
 }
 function drawMomentsForCurrent(){
  moments=o.duration<total-.001?window.Highlights.suggest(m,m.shots||[],o.duration):[];
  drawMoments();setRegion()
 }
 bindStyle();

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
  if(controller||!$('clipBundle').hidden||!$('clipTemplate').hidden)return;
  if(arrangeKeys(e)||e.target.matches('input,textarea,select'))return;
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
 return {open,sanitize,pause:stop}
})();
