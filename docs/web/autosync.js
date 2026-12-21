// Ajuste global a los cortes del montaje. Las marcas de imagen no se desplazan.
(() => {
 'use strict';
 const fps=25,rate=48000,mean=a=>a.reduce((s,x)=>s+x,0)/a.length;
 const ms=x=>Math.round(x*1000),time=t=>t.toFixed(2).replace('.',',')+' s';
 const frame=t=>Math.round(t*fps)/fps;

 // Medir la subida de energía y de altas frecuencias cada 5 ms, por canales.
 // El pulso puede reforzar un ataque presente, pero no crea notas en el silencio.
 function attacks(stereo){
  const [l,r]=stereo,n=l.length,hop=240,count=Math.ceil(n/hop);
  const level=new Float32Array(count),bright=new Float32Array(count);
  let energy=0,air=0,left=0,right=0;
  for(let j=0;j<count;j++){
   let a=0,b=0;
   for(let i=j*hop,end=Math.min(n,i+hop);i<end;i++){
    const x=l[i],y=r[i];
    a+=x*x+y*y;b+=(x-left)**2+(y-right)**2;left=x;right=y
   }
   energy+=a;air+=b;level[j]=Math.sqrt(a);bright[j]=Math.sqrt(b)
  }
  if(!(energy>n*1e-10))return [];
  const gain=1/Math.sqrt(energy/count),high=.58/Math.sqrt((air+.002*energy)/count);
  const novelty=new Float32Array(count);
  let slow=0,fast=0;
  for(let j=0;j<count;j++){
   const a=level[j]*gain,b=bright[j]*high;
   novelty[j]=Math.max(0,a-1.18*slow)+Math.max(0,b-1.24*fast);
   slow+=.13*(a-slow);fast+=.16*(b-fast)
  }
  const events=[];
  for(let j=0;j<count;j++){
   const value=novelty[j];
   if(value<.32)continue;
   let peak=true;
   for(let k=Math.max(0,j-14);k<Math.min(count,j+15);k++){
    if(novelty[k]>value||k<j&&novelty[k]===value){peak=false;break}
   }
   if(!peak)continue;
   let start=j;
   while(start>0&&start>j-5&&novelty[start-1]>.22*value)start--;
   events.push({time:start*hop/rate,strength:value})
  }
  const sorted=events.map(e=>e.strength).sort((a,b)=>a-b);
  const ref=sorted[Math.floor(sorted.length*.88)]||1;
  return events.filter(e=>e.strength>=.23*ref).map(e=>({time:e.time,strength:Math.min(1,e.strength/ref)}))
 }

 function anchors(shots,s){
  const out=[],marks=s.markers||[],pads=s.padHits||[];
  for(const t of [...shots,...marks].filter(Number.isFinite).sort((a,b)=>a-b)){
   if(t<.1||t>s.duration-.1||out.length&&t-out.at(-1).time<.075)continue;
   if(pads.some(h=>h.kind==='end'&&t>h.time+.09||h.kind==='pause'&&t>=h.time-.04&&t<h.time+.42))continue;
   const locked=pads.some(h=>Math.abs(h.time-t)<.65||h.kind==='rise'&&t<h.time&&h.time-t<1.3);
   out.push({time:t,weight:marks.some(m=>Math.abs(m-t)<.075)?1.45:1,locked})
  }
  return out
 }

 function evaluate(targets,events,s,offset,pads){
  const shift=offset/fps,combined=[];
  for(const e of events){
   const t=e.time+shift;
   if(t<0||t>=s.duration||pads.some(h=>h.kind==='end'&&t>h.time||h.kind==='pause'&&t>=h.time&&t<h.time+.3))continue;
   combined.push({time:t,strength:e.strength})
  }
  for(const p of pads)if(p.kind!=='pause')combined.push({time:p.time,strength:1});
  const rows=targets.map(target=>{
   let distance=Infinity,strength=0;
   for(const e of combined){
    const d=Math.abs(target.time-e.time);
    if(d<distance){distance=d;strength=e.strength}
   }
   return {...target,distance,strength}
  });
  const error=rows.length?mean(rows.map(r=>r.distance)):Infinity;
  // La pérdida es robusta a un corte aislado. La interfaz muestra la media
  // absoluta real de las distancias, sin recortar los valores extremos.
  const cost=mean(rows.map(r=>r.weight*(Math.min(.32,r.distance)+
   .15*Math.max(0,r.distance-.32)+.03*(1-r.strength))));
  return {offset,rows,error,cost}
 }

 function suggest(rows,s){
  const budget=Math.min(48-(s.padHits||[]).length,4,Math.ceil(rows.length/4),Math.ceil(s.duration/7));
  const chosen=[];
  const rank=r=>Math.min(.35,r.distance)+.14*(1-r.strength)+.08*(r.weight-1);
  for(const r of rows.slice().sort((a,b)=>rank(b)-rank(a))){
   if(chosen.length>=budget)break;
   const t=frame(r.time);
   if(r.locked||t<.35||t>s.duration-.45||chosen.some(h=>Math.abs(h.time-t)<2.1))continue;
   const clear=t>1.5&&!s.padHits?.some(h=>Math.abs(h.time-t)<1.5);
   const kind=clear&&chosen.length%2===1?'rise':'hit';
   chosen.push({time:t,kind})
  }
  return chosen.sort((a,b)=>a.time-b.time)
 }

 // Input en tiempo de la pista original, antes de offsetFrames y padHits.
 function analyze(stereo,shots,s,grid=StudioWeb.pulse(stereo)){
  const pads=s.padHits||[],initial=s.offsetFrames||0,targets=anchors(shots,s);
  const events=attacks(stereo);
  for(const e of events){
   if(!grid.beats.some(t=>Math.abs(e.time-t)<.045))e.strength*=.74
  }
  const measure=(offset,p=pads)=>evaluate(targets,events,s,offset,p);
  const before=measure(initial);
  let best=before,loss=before.cost;
  if(targets.length>=2&&events.length>=3){
   for(let step=-50;step<=50;step++){
    if(step===initial)continue;
    const candidate=measure(step);
    // Coste por alterar el ajuste manual y por perder más cabecera o cola.
    const move=Math.abs(step-initial)/fps,trim=Math.max(0,Math.abs(step)-Math.abs(initial))/fps;
    const cost=candidate.cost+.055*move+.03*trim+.02*trim*trim;
    const improved=candidate.rows.filter((r,i)=>r.distance<before.rows[i].distance-.005).length;
    if(cost<loss-.00001&&candidate.error<before.error-.008&&improved>=Math.ceil(targets.length*.4)){
     best=candidate;loss=cost
    }
   }
  }
  return {before,after:best,bpm:grid.bpm,attacks:events.length,suggested:suggest(best.rows,s),
   withAccents:added=>measure(best.offset,[...pads,...added])}
 }

 function transport(root,project,s,start){
  const q=id=>root.querySelector('#'+id),movie=q('asMovie'),canvas=q('asArt');
  const range=q('asPosition'),toggle=q('asPlay'),choices=[q('asCurrent'),q('asProposal')];
  const audio=[new Audio(),new Audio()];
  let side=0,position=start,live=false,tick=0,serial=0,closed=false,previous=-1;
  const mapped=t=>StudioWeb.time(t,s.duration,project.project.duration);
  function draw(){
   if(!canvas.width||!movie.videoWidth)return;
   const at=Math.round(position*fps);
   if(at===previous)return;
   previous=at;Ritmo.typeArt(canvas,s.caption);
   window.Subtitles?.draw(canvas.getContext('2d'),s.caption,position)
  }
  function layout(){
   if(closed||!movie.videoWidth)return;
   const {w,h}=Ritmo.windowRect(movie,s.caption),box=q('asScreen');
   const fit=Math.min(box.clientWidth/w,box.clientHeight/h);
   const surface=q('asSurface');
   surface.style.width=(w*fit)+'px';surface.style.height=(h*fit)+'px';
   const focus=(s.caption?.focus??50)+'%';
   movie.style.objectPosition=focus+' '+focus;
   canvas.width=540;canvas.height=Math.round(540*h/w);previous=-1;draw()
  }
  const resize=new ResizeObserver(layout);resize.observe(q('asScreen'));
  movie.muted=true;movie.playsInline=true;movie.preload='auto';
  movie.onloadedmetadata=()=>{layout();movie.currentTime=mapped(position)};
  movie.src=project.B.video;
  function update(force=false){
   range.value=position;range.style.setProperty('--pos',position/s.duration*100+'%');q('asCounter').textContent=time(position);
   if(movie.readyState>=1&&(force||!movie.seeking&&Math.abs(movie.currentTime-mapped(position))>.065))
    movie.currentTime=mapped(position);
   draw()
  }
  function stop(){
   serial++;live=false;cancelAnimationFrame(tick);
   for(const a of audio)a.pause();
   movie.pause();toggle.setAttribute('aria-label','Reproducir');toggle.dataset.playing='false'
  }
  function advance(){
   if(!live||closed)return;
   const a=audio[side];position=a.currentTime;update();
   if(a.ended||position>=s.duration-.005){stop();return}
   tick=requestAnimationFrame(advance)
  }
  function choose(i){
   side=i;choices.forEach((b,j)=>b.setAttribute('aria-pressed',String(i===j)))
  }
  function play(i=side){
   stop();choose(i);
   if(position>=s.duration-.06)position=0;
   const a=audio[i],token=serial;
   a.currentTime=position;update(true);
   a.muted=muted;a.volume=clamp(+$('master').value/100*Number(a.dataset.gain),0,1);
   live=true;toggle.setAttribute('aria-label','Pausar');toggle.dataset.playing='true';
   Promise.all([a.play(),movie.play()]).catch(()=>{
    if(!closed&&serial===token){stop();q('asHint').textContent='No se pudo reproducir la vista previa. Pulsa reproducir de nuevo.'}
   });
   tick=requestAnimationFrame(advance)
  }
  choices.forEach((b,i)=>b.onclick=()=>play(i));
  toggle.onclick=()=>live?stop():play();
  range.oninput=()=>{position=+range.value;audio[side].currentTime=position;update(true)};
  audio[0].src=project.B.url;
  return {
   stop,
   seek(t){position=Math.max(0,t-1.25);play()},
   set(proposal){
    stop();
    const mixes=[project.B,proposal||project.B];
    const quiet=Math.min(...mixes.map(x=>x.stats.lufs));
    audio.forEach((a,i)=>{a.dataset.gain=10**((quiet-mixes[i].stats.lufs)/20)});
    audio[1].src=mixes[1].url;choices[1].disabled=!proposal;
    choose(proposal?1:0);update(true)
   },
   close(){
    closed=true;stop();resize.disconnect();movie.onloadedmetadata=null;
    for(const a of [...audio,movie]){a.removeAttribute('src');a.load()}
   }
  }
 }

 function markup(s,plan){
  const rows=plan.before.rows,delta=plan.after.offset-plan.before.offset;
  const direction=delta>0?'Retrasar':'Adelantar';
  const motion=delta?direction+' '+Math.abs(delta*40)+' ms · '+Math.abs(delta)+' fot.':'Mantener la posición actual';
  const comparison=rows.map((r,i)=>
   '<div class="asCut"><button data-as-seek="'+i+'" title="Escuchar este corte">'+icon('play')+time(r.time)+'</button>'+
   '<span data-as-change="'+i+'"></span>'+
   (r.locked?'<small>Protegido</small>':'<select data-as-kind="'+i+'" aria-label="Acento en '+time(r.time)+'">'+
    '<option value="">Sin añadir</option><option value="hit">Golpe</option><option value="rise">Subida</option></select>')+'</div>').join('');
  return '<div class="asGrid"><div class="asMedia">'+
   '<div id="asScreen"><div id="asSurface"><video id="asMovie" muted playsinline></video><canvas id="asArt"></canvas></div></div>'+
   '<div class="asBar"><button id="asPlay" aria-label="Reproducir">'+icon('play')+icon('pause')+'</button>'+
   '<input id="asPosition" type="range" min="0" max="'+s.duration+'" step="0.01" aria-label="Posición de escucha"><output id="asCounter"></output></div>'+
   '<div class="asModes"><button id="asCurrent">A · Actual</button><button id="asProposal">B · Propuesta</button></div></div>'+
   '<div class="asInfo"><div class="asKicker">'+rows.length+' '+(rows.length===1?'punto':'puntos')+' de montaje · '+
   (plan.bpm?String(plan.bpm).replace('.',',')+' BPM':'Pulso libre')+'</div>'+
   '<div class="asMetric" aria-live="polite"><b id="asEarlier"></b>'+icon('arrow-right')+'<b id="asLater"></b></div>'+
   '<p>Distancia media al ataque o acento más cercano. Estimación en pasos de 5 ms.</p>'+
   '<strong>'+motion+'</strong>'+
   '<div class="asPick"><b id="asCount">Acentos</b><button id="asSuggest">'+icon('wand-sparkles')+'<span></span></button></div>'+
   '<div class="asRows">'+comparison+'</div></div></div>'+
   '<p id="asHint" role="status"></p><div class="asActions"><button id="asDiscard">Descartar</button>'+
   '<button class="primary" id="asApply">'+icon('check')+'Aplicar al montaje</button></div>'
 }

 async function open(){
  if(!st||busy||$('dialog').open)return;
  const d=data,s=copy(st),state=st,dialog=$('dialog');
  if(!d.B.video)return note('Elige un proyecto con vídeo para ajustar la música a la imagen.');
  if(s.solo?s.solo!=='music':s.musicOff)return note('Activa la pista musical para sincronizarla.');
  pause();
  modal('Sincronizar montaje','<section id="asSync"><p role="status">Buscando cortes y ataques musicales…</p></section>');
  const root=$('asSync'),q=id=>root.querySelector('#'+id);
  let player,proposal,next,closed=false;
  const valid=()=>!closed&&dialog.open&&root.isConnected&&state===st&&d===data;
  function release(){
   if(proposal)URL.revokeObjectURL(proposal.url);
   proposal=null
  }
  function clean(){closed=true;player?.close();release()}
  dialog.addEventListener('close',clean,{once:true});
  function empty(message){
   root.innerHTML='<p></p><button class="outline">Cerrar</button>';
   root.querySelector('p').textContent=message;
   root.querySelector('button').onclick=()=>dialog.close()
  }
  try{
   const started=performance.now();
   do{
    await new Promise(resolve=>setTimeout(resolve,d.project.scanning?150:30));
    if(!valid())return
   }while(d.project.scanning&&performance.now()-started<30000);
   const plan=analyze(d.ctx.dry,d.B.shots,s);
   if(!plan.before.rows.length)return empty(d.project.scanning?'El vídeo sigue en análisis. Vuelve a abrir el ajuste cuando termine.':
    'No hay cortes interiores utilizables. Añade marcas con M en los momentos que quieras destacar.');
   if(!d.B.peaks[0].some(x=>x>0))return empty('La música está en silencio. Revisa la pista y sus niveles.');
   root.innerHTML=markup(s,plan);icons();
   const before=plan.before,after=plan.after,delta=after.offset-before.offset;
   const controls=[...root.querySelectorAll('[data-as-kind]')],capacity=48-(s.padHits||[]).length;
   const focus=before.rows.reduce((best,r,i)=>r.distance-after.rows[i].distance>best.gain?
    {time:r.time,gain:r.distance-after.rows[i].distance}:best,{time:plan.suggested[0]?.time||before.rows[0].time,gain:.008});
   player=transport(root,d,s,Math.max(0,focus.time-1.25));
   const label=n=>Number.isFinite(n)?ms(n)+' ms':'—';
   const at=c=>frame(before.rows[+c.dataset.asKind].time);
   const added=()=>controls.filter(c=>c.value).map(c=>({time:at(c),kind:c.value}));
   function fill(on){
    for(const c of controls)c.value=on?plan.suggested.find(h=>h.time===at(c))?.kind||'':''
   }
   function update(){
    player.stop();release();
    const hits=added(),comparison=plan.withAccents(hits);
    next={...s,offsetFrames:after.offset,padHits:[...(s.padHits||[]),...hits].sort((a,b)=>a.time-b.time)};
    q('asEarlier').textContent=label(before.error);q('asLater').textContent=label(comparison.error);
    before.rows.forEach((r,i)=>{
     root.querySelector('[data-as-change="'+i+'"]').textContent=label(r.distance).replace(' ms','')+' → '+label(comparison.rows[i].distance)
    });
    for(const c of controls)c.disabled=!c.value&&hits.length>=capacity;
    q('asSuggest').disabled=!plan.suggested.length&&!hits.length;
    q('asCount').textContent=hits.length?'Acentos nuevos · '+hits.length:'Acentos';
    q('asSuggest').querySelector('span').textContent=hits.length?'Quitar nuevos':'Proponer';
    const changed=!!delta||hits.length>0;
    q('asApply').disabled=!changed;
    let message=after.offset?('El ajuste total deja '+Math.abs(after.offset*40)+' ms sin base al '+(after.offset>0?'inicio.':'final.')):
     delta?'Se recupera la posición original de la base.':'Mover la base no mejora el conjunto de forma clara.';
    if(!delta&&before.error<.021)message='La música ya encaja con los cortes. Los acentos son opcionales.';
    if(plan.attacks<3)message='Hay pocos ataques medibles. Puedes añadir acentos sin desplazar la música.';
    if(before.rows.length===1)message='Con un solo punto puedes añadir un acento. El ajuste global necesita al menos dos.';
    if(capacity<=0)message='Ya hay 48 acentos. Retira alguno para añadir otro.';
    q('asHint').textContent=message+' '+(changed?'Puedes deshacer el cambio.':'');
    try{
     if(changed)proposal=StudioWeb.preview(next,d);
     player.set(proposal)
    }catch{
     release();player.set(null);q('asApply').disabled=true;
     q('asHint').textContent='No se pudo preparar la escucha. El montaje se conserva sin cambios.'
    }
   }
   for(const c of controls)c.onchange=update;
   for(const b of root.querySelectorAll('[data-as-seek]'))b.onclick=()=>player.seek(before.rows[+b.dataset.asSeek].time);
   q('asSuggest').onclick=()=>{fill(!added().length);update()};
   q('asDiscard').onclick=()=>dialog.close();
   q('asApply').onclick=()=>{
    if(!valid()||!proposal)return;
    player.stop();dialog.close();
    edit(next,'Sincronización aplicada · Ctrl + Z para deshacer')
   };
   fill(!delta);update()
  }catch(e){
   if(!valid())return;
   player?.close();player=null;release();
   empty('No se pudo analizar la sincronización. '+e.message)
  }
 }
 window.AutoSync={open,analyze};
})();
