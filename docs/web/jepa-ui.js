/* JEPA runs only after a deliberate start. The worker receives pixel and
   sample arrays, never a file path or a user-supplied network location. */
const LiveJepa=(()=>{
 // Bounded, tab-only cache of latent vectors. No user-derived data in IndexedDB.
 let vectors=new Map();
 const modelSize=bytes=>bytes>=1e9?(bytes/1e9).toFixed(2).replace('.',',')+' GB':Math.ceil(bytes/1e6)+' MB';
 function call(args,signal,notify=()=>{}){
  return new Promise((resolve,reject)=>{
   signal?.throwIfAborted();
   const w=new Worker('web/jepa-worker.js');
   const stop=()=>{w.terminate();signal?.removeEventListener('abort',cancel)};
   const cancel=()=>{stop();reject(Error('Análisis cancelado. Se conservan las capas ya verificadas.'))};
   signal?.addEventListener('abort',cancel,{once:true});
   w.onerror=e=>{e.preventDefault();stop();reject(Error('No se pudo iniciar el motor JEPA. Recarga la página y usa un navegador actualizado.'))};
   w.onmessage=({data:m})=>{
    if(m.type==='progress'||m.type==='notice')return notify(m);
    stop();if(m.type==='error')reject(Error(m.label));else{
     if(m.vectors)vectors=m.vectors;
     if(args.type==='clear')vectors.clear();
     resolve(m.result)
    }
   };
   const transfers=args.type==='run'?[...args.songs.flat(),...(args.rgb||[])].map(a=>a.buffer):[];
   try{w.postMessage(args,transfers)}catch(err){stop();reject(err)}
  })
 }
 function waitMedia(v,event,signal,begin){
  return new Promise((ok,fail)=>{
   signal.throwIfAborted();
   const done=err=>{
    clearTimeout(id);v.removeEventListener('error',bad);v.removeEventListener(event,ready);
    signal.removeEventListener('abort',cancel);err?fail(err):ok()
   };
   const ready=()=>done(),cancel=()=>done(Error('Análisis cancelado.'));
   const bad=()=>done(Error('No se pudo leer la imagen. Prueba vídeo MP4 H.264 o el modo de solo música.'));
   const id=setTimeout(bad,18000);
   signal.addEventListener('abort',cancel,{once:true});v.addEventListener(event,ready);v.addEventListener('error',bad);
   try{begin()}catch{bad()}
  })
 }
 async function frames(signal){
  const v=document.createElement('video');v.muted=true;v.playsInline=true;v.preload='auto';
  const c=document.createElement('canvas');c.width=c.height=80;
  const g=c.getContext('2d',{willReadFrequently:true});
  const rgb=[],starts=[],d=st.duration,count=Math.ceil(d/2.5);
  try{
   await waitMedia(v,'loadeddata',signal,()=>{v.src=data.B.video});
   const side=Math.min(v.videoWidth,v.videoHeight);
   if(!side)throw Error('Vídeo sin imagen.');
   for(let i=0;i<count;i++){
    const start=i*(d-2.5)/(count-1),pixels=new Uint8Array(8*80*80*3);
    starts.push(start);
    for(let j=0;j<8;j++){
     const target=StudioWeb.time(start+(j+.5)*2.5/8,d,data.project.duration);
     await waitMedia(v,'seeked',signal,()=>{v.currentTime=Math.max(0,Math.min(v.duration-.01,target))});
     g.drawImage(v,(v.videoWidth-side)/2,(v.videoHeight-side)/2,side,side,0,0,80,80);
     const rgba=g.getImageData(0,0,80,80).data;
     for(let q=0,r=j*80*80*3;q<rgba.length;q+=4){pixels[r++]=rgba[q];pixels[r++]=rgba[q+1];pixels[r++]=rgba[q+2]}
     txt('jeStage','Leyendo vídeo · '+(8*i+j+1)+' de '+8*count+' fotogramas')
    }
    rgb.push(pixels)
   }
   return {rgb,starts}
  }finally{v.removeAttribute('src');v.load()}
 }
 function setup(){
  if(!st||busy)return;
  pause();
  const p=data.project,video=p.video,alts=p.files?.track2||p.files?.track3;
  const current=st.engine==='track'?p.trackNames?.[st.trackKey||'track']:'Música de la mesa';
  modal('Analizar el montaje','<div class="jeBrief"><b>'+esc(p.title)+' · '+st.duration+' s</b><p>Primera toma · '+esc(current||'Montaje B')+'</p>'+
   '<p>'+(alts?'Las pistas adicionales se comparan completas. Si falta una, se sintetiza una variante.':'Se comparará la música de B con dos variaciones sintetizadas entre '+st.start.toFixed(2)+' y '+st.end.toFixed(2)+' s. Cambia la selección en la mesa para probar otra zona.')+'</p>'+
   (p.shortMusic?'<p>Hay música más corta que el montaje. El tramo restante se completa con silencio.</p>':'')+'</div>'+
   (video?'<label>Qué quieres analizar<select id="jeMode"><option value="av">Vídeo y música · V-JEPA 2 + Audio-JEPA</option><option value="a">Solo música · Audio-JEPA</option></select></label>':'<b>Solo música · Audio-JEPA</b>')+
   '<p id="jeSize">Consultando la caché del navegador…</p>'+
   '<p>Se descargan pesos públicos de Hugging Face. El cálculo usa la CPU de este dispositivo y puede tardar varios minutos. Los archivos permanecen en la pestaña. Mantén la página abierta.</p>'+
   '<button id="beginJEPA" class="primary" disabled>Iniciar análisis</button><button id="eraseJEPA" class="plain" hidden></button>');
  const button=$('beginJEPA'),erase=$('eraseJEPA'),size=$('jeSize'),mode=$('jeMode');
  let info;
  const av=()=>!!video&&mode.value==='av';
  function refresh(){
   const total=info.totals.a+(av()?info.totals.v:0),cached=info.a+(av()?info.v:0);
   size.textContent=(total===cached?'Modelos en caché. Se verificarán antes de usarlos.':'Descarga pendiente · '+modelSize(total-cached)+' de '+modelSize(total)+'. Se guardará en este navegador si hay espacio.');
   button.textContent=total===cached?'Analizar ahora':'Descargar y analizar';
   button.disabled=false;erase.hidden=!(info.a+info.v);erase.textContent='Borrar pesos guardados · '+modelSize(info.a+info.v)
  }
  async function check(type){
   try{info=await call({type});refresh()}
   catch(e){size.textContent=e.message;button.disabled=true}
  }
  if(mode)mode.onchange=()=>{if(info)refresh()};
  erase.onclick=()=>{if(!erase.dataset.confirm){erase.dataset.confirm='yes';erase.textContent='Confirmar borrado de la caché JEPA';return}button.disabled=true;erase.hidden=true;check('clear')};
  button.onclick=()=>run(av());check('info')
 }
 function run(av){
  return job('Análisis JEPA',async()=>{
   const control=new AbortController(),signal=control.signal;
   const overlay=$('jeProgress'),bar=$('jeBar');
   $('jeStop').onclick=()=>control.abort();
   overlay.oncancel=e=>{e.preventDefault();control.abort()};
   txt('jeNotice','Los archivos se procesan en esta pestaña.');txt('jeStage','Preparando las tres tomas');
   bar.removeAttribute('value');overlay.showModal();
   const begin=performance.now();let candidates,success=false;
   try{
    await new Promise(resolve=>setTimeout(resolve,35));
    candidates=await StudioWeb.liveTakes();
    signal.throwIfAborted();
    const images=av?await frames(signal):{};
    const songs=candidates.versions.map(v=>v.stems[0].map(ch=>ch.slice()));
    const report=await call({type:'run',songs,vectors,...images},signal,m=>{
     if(m.type==='notice')txt('jeNotice',m.label);
     else{txt('jeStage',m.label);bar.max=m.total;bar.value=m.n}
    });
    report.seconds.wall=(performance.now()-begin)/1000;
    report.region=[candidates.start,candidates.end];report.duration=st.duration;
    lab={...candidates,report};
    StudioWeb.keepLive(lab.versions);success=true;research();take(report.best,false);
    note('Análisis completado en este navegador. Pulsa una toma para escucharla.')
   }catch(e){
    if(candidates&&!success)candidates.versions.forEach(v=>URL.revokeObjectURL(v.url));
    if(!signal.aborted){
     $('research').innerHTML='<b>El análisis no se completó</b><p>'+esc(e.message)+'</p><p>Puedes reintentarlo. Las capas ya verificadas se reutilizarán si siguen en caché.</p>';
     $('analyze').hidden=false
    }
    throw e
   }finally{overlay.close()}
  })
 }
 return {setup}
})();
