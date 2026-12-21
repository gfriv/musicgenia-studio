// Editor corto. Sólo se solicitan al servidor el ejemplo opcional y las pistas propias.
(() => {
 'use strict';
 const $=id=>document.getElementById(id);
 const video=$('srcVideo'), picture=$('picture'), out=$('out');
 const ctx=picture.getContext('2d',{alpha:false}), wave=$('wave').getContext('2d');
 const clamp=(n,lo,hi)=>Math.max(lo,Math.min(n,hi));
 const sec=t=>t.toFixed(1).replace('.',',')+' s';
 const label=t=>t.toFixed(1).replace('.',',').padStart(4,'0');
 const edit=()=>$('editor').hidden===false;
 const opts=()=>({style:'brava',title:'',duration:0,start:0,focus:.5,square:false,level:0});
 let cut=opts(), clipURL, track, original, total, audio, player, action, saved, savedURL;
 let raf, playId=0, playing=false, time=0, comparing=false, peaks=[], toastId, draft, fromSample;
 function page(name){
  for(const s of document.querySelectorAll('.view'))s.hidden=s.id!==name;
  document.body.dataset.view=name;
  window.scrollTo(0,0)
 }
 function toast(text){
  clearTimeout(toastId);$('toast').hidden=!text;$('toast').textContent=text;
  if(text)toastId=setTimeout(()=>toast(''),3600)
 }
 function warn(title,message,yes,fn){
  $('warningTitle').textContent=title;
  $('message').textContent=message;
  $('proceed').hidden=!yes;
  $('proceed').textContent=yes||'';
  $('proceed').onclick=()=>{$('warning').close();fn?.()};
  $('warning').showModal()
 }
 function begin(title,note){
  toast('');
  const controller=action=new AbortController();
  $('doing').textContent=title;$('step').textContent=note;
  $('bar').removeAttribute('value');
  $('progress').showModal();
  return controller.signal
 }
 function finish(signal){
  if(action?.signal!==signal)return;
  action=null;$('progress').close()
 }
 function cancel(){action?.abort()}
 function check(signal){
  if(signal.aborted)throw new DOMException('Cancelado','AbortError')
 }
 $('cancel').onclick=cancel;
 $('progress').oncancel=e=>{e.preventDefault();cancel()};
 $('help').onclick=()=>$('tips').showModal();
 document.querySelectorAll('[data-close]').forEach(b=>b.onclick=()=>b.closest('dialog').close());
 function resetMedia(m){
  m.pause();m.removeAttribute('src');m.load()
 }
 function discardResult(){
  resetMedia(out);$('download').removeAttribute('href');
  if(savedURL)URL.revokeObjectURL(savedURL);
  savedURL=saved=null
 }
 function home(){
  pause();discardResult();resetMedia(video);
  if(clipURL?.startsWith('blob:'))URL.revokeObjectURL(clipURL);
  clipURL=track=original=draft=null;
  total=time=0;peaks=[];cut=opts();toast('');page('home')
 }
 $('back').onclick=()=>{
  pause();warn('¿Salir del montaje?','Se perderán los ajustes de este clip. El vídeo original no cambia.','Salir',home)
 };
 $('again').onclick=()=>{
  out.pause();warn('¿Otro vídeo?','Descarga o comparte tu clip antes de empezar uno nuevo.','Empezar otro',home)
 };
 $('edit').onclick=()=>{discardResult();page('editor');position(0)};

 // iOS puede exigir un nuevo toque después de volver de la cámara.
 function unlock(){
  try{
   if(!audio||audio.state==='closed')audio=new (window.AudioContext||window.webkitAudioContext)();
   if(audio.state!=='running')audio.resume().catch(()=>{});
  }catch(_){}
 }
 function feed(){
  if(player){try{player.stop()}catch(_){}player.disconnect();player=null}
 }
 function pause(){
  playId++;playing=false;cancelAnimationFrame(raf);video.pause();feed();transport()
 }
 function transport(){
  $('editor').classList.toggle('playing',playing);
  $('playCue').hidden=playing;
  $('transportIcon').setAttribute('href',playing?'#pause':'#play');
  $('listen').setAttribute('aria-label',playing?'Pausar':'Reproducir');
  $('stage').setAttribute('aria-label',playing?'Pausar montaje':'Reproducir montaje')
 }
 function waveform(){
  const samples=track.buffer.getChannelData(0);
  peaks=Array.from({length:92},(_,i)=>{
   let max=0;
   for(let j=Math.floor(i*samples.length/92);j<(i+1)*samples.length/92;j+=21)max=Math.max(max,Math.abs(samples[j]));
   return 4+Math.round(Math.sqrt(max)*47)
  })
 }
 function meter(){
  const p=clamp(time/cut.duration,0,1);
  $('seek').value=time;$('clock').textContent=label(time)+' / '+label(cut.duration)+' s';
  const w=wave.canvas.width;wave.clearRect(0,0,w,64);
  const color={brava:'#ff794e',ultramar:'#71c5ea','luz-baja':'#eac48d'}[cut.style];
  peaks.forEach((v,i)=>{
   wave.fillStyle=i/peaks.length<p?color:'#7c7d82';
   wave.fillRect(i*w/peaks.length,32-v/2,3.8,v)
  });
  wave.fillStyle='#fff';wave.fillRect(clamp(w*p,0,w-4),2,4,60)
 }
 function draw(){
  if(!edit()||!track||video.readyState<2||video.seeking)return;
  if(!comparing)MobileArt.draw(ctx,video,time,cut);
  else{
   const w=picture.width,h=picture.height,k=Math.min(w/video.videoWidth,h/video.videoHeight);
   const a=k*video.videoWidth,b=k*video.videoHeight;
   ctx.fillStyle='#080808';ctx.fillRect(0,0,w,h);ctx.drawImage(video,(w-a)/2,(h-b)/2,a,b)
  }
 }
 function position(value){
  time=clamp(value,0,Math.max(0,cut.duration-.001));
  if(Math.abs(video.currentTime-cut.start-time)>.005)video.currentTime=cut.start+time;
  meter();draw()
 }
 function compare(enabled){
  comparing=enabled;
  $('compare').setAttribute('aria-pressed',String(enabled));
  $('compare').querySelector('span').textContent=enabled?'Después':'Antes';
  $('original').hidden=!enabled;
  draw()
 }
 function playSound(){
  feed();
  if(!audio||audio.state!=='running')return;
  const buffer=comparing?original:track.buffer;
  const offset=comparing?cut.start+time:time;
  if(!buffer||offset>=buffer.duration)return;
  player=audio.createBufferSource();player.buffer=buffer;
  player.connect(audio.destination);player.start(0,offset,Math.min(buffer.duration-offset,cut.duration-time))
 }
 async function play(){
  if(action||!track||!edit()||document.hidden)return;
  pause();unlock();
  if(time>cut.duration-.09||video.ended)position(0);
  const id=playId;
  try{
   await video.play();
   if(id!==playId)return;
   if(!audio||audio.state!=='running')throw Error('audio');
   playing=true;transport();
   time=clamp(video.currentTime-cut.start,0,cut.duration);
   playSound();
   let prev=0,lastSync=audio.currentTime,base=time;
   function frame(ms){
    if(id!==playId)return;
    const t=video.currentTime-cut.start;
    if(t>=cut.duration-.012||video.ended){pause();time=cut.duration;meter();return}
    if(ms-prev>=31&&!video.seeking){
     time=clamp(t,0,cut.duration);prev=ms;
     if(Math.abs(audio.currentTime-lastSync+base-time)>.145){
      playSound();lastSync=audio.currentTime;base=time
     }
     draw();meter()
    }
    raf=requestAnimationFrame(frame)
   }
   raf=requestAnimationFrame(frame)
  }catch(_){
   if(id===playId){pause();toast('Toca el vídeo para reproducirlo con sonido.')}
  }
 }
 $('stage').onclick=$('listen').onclick=()=>playing?pause():play();
 $('seek').oninput=e=>{pause();position(Number(e.target.value))};
 $('compare').onclick=()=>{
  const resume=playing;pause();compare(!comparing);
  if(resume)play()
 };
 function update(){
  picture.width=360;picture.height=cut.square?360:640;
  $('stage').classList.toggle('square',cut.square);
  $('seek').max=cut.duration;
  for(const b of document.querySelectorAll('[data-style]'))b.setAttribute('aria-pressed',String(cut.style===b.dataset.style));
  waveform();compare(false);position(0)
 }
 function loadFrame(node,url,signal){
  return new Promise((ok,fail)=>{
   const timer=setTimeout(()=>end(Error('No se pudo abrir el vídeo a tiempo. Prueba con un MP4 corto.')),18000);
   const abort=()=>end(new DOMException('Cancelado','AbortError'));
   const error=()=>end(Error('Este navegador no puede leer el archivo. Prueba con un vídeo MP4 en H.264 o graba otra toma.'));
   function ready(){if(node.readyState>=2&&node.videoWidth)end()}
   function end(err){
    clearTimeout(timer);
    signal.removeEventListener('abort',abort);
    node.removeEventListener('error',error);
    for(const ev of ['loadeddata','canplay','timeupdate'])node.removeEventListener(ev,ready);
    if(err)fail(err);else ok()
   }
   signal.addEventListener('abort',abort,{once:true});
   node.addEventListener('error',error);
   for(const ev of ['loadeddata','canplay','timeupdate'])node.addEventListener(ev,ready);
   node.src=url;node.load();
   if(node===video){
    // Algunos teléfonos ignoran preload si están ahorrando datos.
    node.play().then(()=>{if(action?.signal===signal)node.pause()}).catch(()=>{})
   }
   ready()
  })
 }
 async function prepare(file){
  if(action)return;
  if(!(window.AudioContext||window.webkitAudioContext)||!(window.OfflineAudioContext||window.webkitOfflineAudioContext)){
   warn('Este navegador no permite mezclar audio','Abre este enlace directamente en una versión reciente de Safari o Chrome.');
   return
  }
  unlock();fromSample=!file;
  const signal=begin(fromSample?'Abriendo el ejemplo':'Preparando tu clip','Buscando el ritmo de la música…');
  try{
   if(file&&!file.size)throw Error('La cámara no ha guardado vídeo. Graba de nuevo o elige otra toma.');
   clipURL=file?URL.createObjectURL(file):'media/ritmo.mp4';
   const [,src]=await Promise.all([loadFrame(video,clipURL,signal),file?MobileSound.source(file):null]);
   check(signal);
   total=video.duration;
   if(!Number.isFinite(total)||total<.5)throw Error('Elige un vídeo con al menos medio segundo de duración definida.');
   original=src;
   cut={...opts(),duration:Math.min(total,fromSample?8:15),level:original ? .8 : 0};
   track=await MobileSound.mix({...cut,source:original,signal});
   check(signal);cut.beats=track.beats;
   finish(signal);page('editor');update();
   if(file&&!original)toast('Sólo música. El sonido de cámara no está disponible.');
   play()
  }catch(e){
   finish(signal);home();
   if(!signal.aborted)warn('No se pudo montar',e.message,'Elegir otro vídeo',()=>$('galleryInput').click())
  }
 }
 $('sample').onclick=()=>prepare(null);
 for(const [button,input] of [['record','cameraInput'],['gallery','galleryInput']]){
  $(button).onclick=()=>{unlock();$(input).click()};
  $(input).onchange=e=>{
   const f=e.target.files?.[0];e.target.value='';
   if(f)prepare(f)
  }
 }
 async function change(next){
  pause();unlock();
  const signal=begin('Mezclando el clip','Ajustando la música al fragmento…');
  try{
   const mix=await MobileSound.mix({...next,source:original,signal});
   check(signal);
   track=mix;cut={...next,beats:mix.beats};
   finish(signal);update();play()
  }catch(e){
   finish(signal);position(time);
   if(!signal.aborted)warn('No se pudo aplicar',e.message)
  }
 }
 for(const b of document.querySelectorAll('[data-style]')){
  b.onclick=()=>change({...cut,style:b.dataset.style})
 }
 function still(){
  if(!draft||!$('settings').open||video.seeking||video.readyState<2)return;
  const c=$('still');c.height=draft.square?144:256;
  MobileArt.draw(c.getContext('2d'),video,0,draft)
 }
 video.onseeked=()=>{if($('settings').open)still();else draw()};
 $('adjust').onclick=()=>{
  pause();toast('');draft={...cut};
  $('titleText').value=cut.title;
  $('format').value=cut.square?'square':'vertical';
  $('length').max=Math.min(total,15);
  $('length').min=Math.min(total,1);
  $('length').value=cut.duration;
  $('offset').max=Math.max(0,total-cut.duration);
  $('offset').value=cut.start;
  $('focus').value=cut.focus;
  $('level').value=cut.level;$('level').disabled=!original;
  $('audioTip').textContent=original?'Al subir el sonido de cámara, la música baja cuando se oye tu grabación.':
   fromSample?'El vídeo de ejemplo no tiene sonido original.':'Sólo música. Para mezclar voz, usa un vídeo con audio compatible de hasta 32 MB y 90 s.';
  $('settings').showModal();refreshDraft()
 };
 function refreshDraft(e){
  if(e?.target===$('length'))draft.duration=Number($('length').value);
  $('offset').max=Math.max(0,total-draft.duration);
  $('offset').disabled=Number($('offset').max)<.05;
  draft.start=clamp(Number($('offset').value),0,total-draft.duration);
  draft.title=$('titleText').value.trim();
  draft.square=$('format').value==='square';
  draft.focus=Number($('focus').value);draft.level=Number($('level').value);
  $('seconds').textContent=sec(draft.duration);
  $('at').textContent=sec(draft.start);
  $('position').textContent=draft.focus===.5?'Centro':Math.round(draft.focus*100)+' %';
  $('audioValue').textContent=draft.level?Math.round(draft.level*100)+' %':'Sólo música';
  // Evitar que el fundido inicial de la cámara deje la miniatura en negro.
  const poster=draft.start+Math.min(.33,draft.duration*.25);
  if(Math.abs(video.currentTime-poster)>.015)video.currentTime=poster;
  still()
 }
 $('settings').oninput=refreshDraft;
 $('format').onchange=refreshDraft;
 $('settings').onclose=()=>{if(draft){draft=null;position(time)}};
 $('apply').onclick=()=>{
  const next=draft;draft=null;$('settings').close();change(next)
 };
 $('titleText').onkeydown=e=>{if(e.key==='Enter')$('titleText').blur()};

 // La descarga y el menú nativo usan el mismo archivo local ya comprobado.
 let interrupted=false;
 async function render(low=false){
  if(action||!track)return;
  pause();compare(false);interrupted=false;
  const width=low?360:540,height=cut.square?width:(low?640:960);
  const signal=begin('Creando tu vídeo','Mantén esta página abierta y la pantalla encendida.');
  try{
   const realtime=!!(window.MediaRecorder&&window.MediaStream&&picture.captureStream);
   const precise=!!(window.VideoEncoder&&window.AudioEncoder&&window.AudioDecoder&&window.VideoFrame&&window.AudioData);
   if(!realtime&&!precise){
    finish(signal);
    warn('Este navegador no graba vídeo','Abre el enlace directamente en una versión reciente de Safari o Chrome y elige de nuevo el vídeo.');
    return
   }
   const scene={width,height,total,start:cut.start,realtime,buffer:track.buffer,
    draw:(g,v,t)=>MobileArt.draw(g,v,t-cut.start,cut)};
   const result=await makeMovie(clipURL,total,cut.duration,track.wav,p=>{
    $('bar').value=p;$('doing').textContent='Creando tu vídeo · '+Math.round(p*100)+' %'
   },null,signal,scene);
   check(signal);
   if(!result.size||!/^video\/(mp4|webm)/.test(result.type))throw Error('El teléfono no ha devuelto un vídeo válido.');
   const ext=result.type.includes('mp4')?'mp4':'webm';
   saved=new File([result],'MusicGenia-'+cut.style+'-'+Date.now()+'.'+ext,{type:result.type});
   savedURL=URL.createObjectURL(saved);
   $('doing').textContent='Comprobando el archivo';
   await loadFrame(out,savedURL,signal);
   check(signal);
   if(Number.isFinite(out.duration)&&out.duration>0&&out.duration<cut.duration-.4)
    throw Error('El vídeo se interrumpió antes de tiempo.');
   $('fileInfo').textContent=ext.toUpperCase()+' · '+out.videoWidth+' × '+out.videoHeight+' · '+sec(cut.duration)+' · '+(saved.size/1e6).toFixed(1).replace('.',',')+' MB';
   $('download').href=savedURL;$('download').download=saved.name;
   let shareable=false;
   try{shareable=!!(navigator.share&&navigator.canShare?.({files:[saved]}))}catch(_){}
   $('share').hidden=!shareable;
   $('saveTip').textContent=shareable?'Elige Compartir para enviar el clip a otra aplicación.':'Descarga el archivo para compartirlo desde tu dispositivo.';
   finish(signal);page('done')
  }catch(e){
   discardResult();finish(signal);
   if(signal.aborted&&!interrupted){toast('Exportación cancelada. Conservas el montaje.');return}
   const message=interrupted?'Se ha interrumpido la grabación. Mantén la pantalla encendida y la página visible.':e.message;
   if(!low||interrupted)warn('No se pudo terminar',message,interrupted?'Reintentar':'Probar con menos resolución',()=>render(interrupted?low:true));
   else warn('No se pudo guardar',message+' Prueba con un vídeo más corto en Safari o Chrome actualizado.')
  }
 }
 $('render').onclick=()=>render();
 $('share').onclick=async()=>{
  out.pause();
  try{await navigator.share({files:[saved]})}
  catch(e){if(e.name!=='AbortError')warn('No se ha podido compartir','Descarga el vídeo y compártelo desde tus archivos.')}
 };
 function interrupt(){
  pause();out.pause();
  if(action&&edit()&&$('bar').hasAttribute('value')){interrupted=true;cancel()}
 }
 document.addEventListener('visibilitychange',()=>{if(document.hidden)interrupt()});
 window.addEventListener('pagehide',interrupt);
 page('home')
})();
