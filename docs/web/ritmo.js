/* Ritmo — frame-accurate gestures on the existing mix and transport. */
'use strict';
const Ritmo=(()=>{
 const body=document.body, panels=all('button[data-mode]'), fps=25;
 const padNames={hit:'Golpe',rise:'Subida',pause:'Pausa',end:'Cierre'};
 const music=['Brava','Ultramar','Luz baja'],files=['track','track2','track3'];
 const current=()=>body.dataset.mode;
 const initial=key=>key==='azotea'?{key,trackKey:'track',start:4.48,end:8.48,
  caption:{enabled:true,main:'Azotea',line:'club',style:'sun',position:72}}:{key};
 let tracksMenu=[],index=0,grid={beats:[],bpm:0},waves=[],gesture=null,reviewing=false;
 let lastData,lastState,lastThumb='',lastFrame=0,lastSync=0;
 const cuesLabel=k=>padNames[k]||'Acento';
 const fmt=v=>Math.abs(v)<.001?'0':(v>0?'+':'')+v;
 const sampleTime=()=>Math.min(st.duration-.04,Math.round(now*fps)/fps);
 function mode(view){
  if(!st||busy)return;
  body.dataset.mode=view;
  panels.forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.mode===view)));
  if(view!=='studio'&&onDeck){onDeck=false;displayView()}
  if(view==='studio'&&!window.deckLoaded){
   window.deckLoaded=true;
   import('./deck.js?v=4.0').catch(()=>{$('deck').classList.add('stillDeck')})
  }
  refresh();draw();clock(true);window.dispatchEvent(new Event('deckchange'));
  if(view==='studio'&&matchMedia('(max-width:800px)').matches)document.querySelector('aside').scrollIntoView({block:'nearest'});
  else window.scrollTo(0,0)
 }
 function opened(){
  if(!st)return;
  reviewing=false;toggleReview(false);
  if(st.key==='azotea'&&st.duration>7)seek(6.48);
  if(!data.project.video&&current()==='seq'){
   body.dataset.mode='keys';panels.forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.mode==='keys')))
  }
  if(data.project.video&&data.project.mode==='file'&&!data.project.shots)scan(data.project);
  refresh();clock(true)
 }
 async function scan(p){
  if(p.scanning||!StudioWeb.detectCuts)return;
  p.scanning=true;
  try{
   p.shots=await StudioWeb.detectCuts(p.source,p.duration,new AbortController().signal);
   while(p===data.project&&busy)await new Promise(r=>setTimeout(r,90));
   if(p!==data.project)return;
   const d=st.duration,cut=d*.52;
   const shots=p.shots.filter(t=>t<cut||t>=cut+p.duration-d).map(t=>t<cut?t:t-p.duration+d);
   if(p.duration>d)shots.push(cut);
   for(const k of Object.keys(players))data[k].shots=shots.sort((a,b)=>a-b);
   showStats();draw();clock(true);
   if(shots.length>1)note('Se han detectado '+shots.length+' planos. Usa las flechas para recorrerlos.')
  }catch{ /* Unsupported seeking does not prevent editing. */ }
  finally{p.scanning=false}
 }
 function toggleReview(on){
  reviewing=on;
  $('accept').hidden=!on;$('align').hidden=on;$('loop').classList.toggle('activeIcon',looping);
  body.classList.toggle('review',on)
 }
 function preview(t){
  if(!st||busy)return;
  range(Math.max(0,t-2),Math.min(st.duration,t+2));
  looping=true;toggleReview(true);seek(st.start);play()
 }
 function finish(){
  looping=false;toggleReview(false);remember();
  note('Ajuste guardado en el montaje. Ctrl + Z para deshacer.')
 }
 async function change(props,message,t=sampleTime()){
  if(busy||!st)return;
  const before=st;
  await edit({...st,...props},message);
  if(st!==before)preview(t)
 }
 async function offset(n,t=sampleTime()){
  if(!st||busy)return;
  const value=clamp(Math.round(n),-50,50);
  if(value===st.offsetFrames){preview(t);return}
  await change({offsetFrames:value},'Música '+fmt(value)+' fot. · '+fmt(value*40)+' ms',t)
 }
 function align(){
  if(!grid.beats.length)return note('No se distingue un pulso regular en esta toma. Arrastra la onda para ajustar de oído.');
  const t=sampleTime(),nearest=grid.beats.reduce((a,b)=>Math.abs(a-t)<Math.abs(b-t)?a:b);
  const target=st.offsetFrames+Math.round((t-nearest)*fps);
  if(Math.abs(target)>50||Math.abs(t-nearest)>2)return note('El pulso más próximo queda fuera del margen de dos segundos.');
  if(target===st.offsetFrames)note('El pulso ya coincide con este fotograma.');
  offset(target,t)
 }
 function pad(kind,at=sampleTime()){
  if(!st||busy)return;
  const t=clamp(Math.round(at*fps)/fps,0,st.duration-.04);
  const kept=(st.padHits||[]).filter(h=>Math.abs(h.time-t)>.035);
  if(kept.length>=48)return note('Hay 48 acentos. Elimina uno antes de continuar.');
  kept.push({kind,time:t});kept.sort((a,b)=>a.time-b.time);
  const b=document.querySelector('[data-pad="'+kind+'"]');
  b.classList.add('struck');setTimeout(()=>b.classList.remove('struck'),230);
  change({padHits:kept},cuesLabel(kind)+' · '+t.toFixed(2)+' s',t)
 }
 function cues(){
  const marks=st.padHits||[];
  modal('Acentos musicales','<p>El golpe y la subida culminan en la marca. La pausa abre un hueco breve y el cierre termina la música con una cola.</p>'+
   (marks.length?marks.map((h,i)=>'<div class="row"><button class="outline" data-hear="'+i+'">'+icon('play')+cuesLabel(h.kind)+' · '+h.time.toFixed(2)+' s</button><span class="space"></span><button data-rm="'+i+'" title="Borrar acento">'+icon('trash-2')+'Quitar</button></div>').join(''):'<p>Pulsa una tecla del 1 al 4 sobre el vídeo para crear el primer acento.</p>'));
  all('[data-hear]').forEach(b=>b.onclick=()=>{$('dialog').close();preview(marks[+b.dataset.hear].time)});
  all('[data-rm]').forEach(b=>b.onclick=()=>change({padHits:marks.filter((_,i)=>i!==+b.dataset.rm)},'Acento retirado',marks[+b.dataset.rm].time))
 }
 function propose(t){
  modal('Acento visual · '+t.toFixed(2)+' s','<p>Escucha la propuesta de JEPA. Puedes añadir un golpe a tu montaje en este instante o conservar la música tal como está.</p><button id="audJE" class="outline">'+icon('headphones')+'Escuchar el tramo</button><button id="hitJE" class="primary">'+icon('audio-lines')+'Añadir golpe a B</button><button id="skipJE" class="plain">Descartar marca</button>');
  click('audJE',()=>{$('dialog').close();preview(t)});
  click('hitJE',()=>pad('hit',t));
  click('skipJE',()=>{lab.report.emphasis=lab.report.emphasis.filter(x=>+x!==t);$('dialog').close();research();draw()})
 }
 async function blindSongs(){
  if(!st||busy)return;
  const point=reviewing?(st.start+st.end)/2:now;
  const from=clamp(point-2,0,st.duration-4),end=from+4;
  const prepared=await job('Igualando las tres tomas',()=>StudioWeb.liveTakes({...copy(st),start:from,end},data));
  if(!prepared)return;
  const order=[0,1,2],{names,versions}=prepared;
  for(let i=order.length-1;i>0;i--){
   const j=Math.floor(Math.random()*(i+1));[order[i],order[j]]=[order[j],order[i]]
  }
  modal('Escucha a ciegas','<p>Las tres tomas se repiten sobre cuatro segundos del montaje. Se iguala la sonoridad para escuchar. El orden cambia en cada prueba.</p>'+
   (data.project.video?'<video id="blindVideo" playsinline muted></video>':'')+
   '<div class="pair">'+order.map((_,i)=>'<button data-blind="'+i+'" class="outline">'+icon('play')+'Toma '+(i+1)+'</button>').join('')+'</div>'+
   '<div class="row"><button id="stopblind" class="plain">Pausar</button><span class="space"></span><button id="reveal" class="primary">Revelar el orden</button></div><div id="revealText"></div>');
  const movie=$('blindVideo'),dialog=$('dialog');
  const band=new Audio();let timer;
  const quiet=Math.min(...versions.map(v=>v.stats.lufs));
  const mapped=t=>StudioWeb.time(t,st.duration,data.project.duration);
  if(movie){
   movie.muted=true;movie.src=data.B.video;
   movie.onloadedmetadata=()=>{
    const rect=windowRect(movie,st.caption),focus=(st.caption?.focus??50)+'%';
    movie.style.aspectRatio=rect.w+'/'+rect.h;movie.style.objectPosition=focus+' '+focus;
    movie.currentTime=mapped(from)
   }
  }
  const stop=()=>{clearInterval(timer);band.pause();movie?.pause();all('[data-blind]').forEach(b=>b.setAttribute('aria-pressed','false'))};
  const loop=()=>{
   if(band.ended||band.currentTime>=end){
    band.currentTime=from;band.play().catch(stop);
    if(movie){movie.currentTime=mapped(from);movie.play().catch(()=>{})}
   }
   if(movie&&!movie.seeking&&Math.abs(movie.currentTime-mapped(band.currentTime))>.09)movie.currentTime=mapped(band.currentTime)
  };
  all('[data-blind]').forEach((b,i)=>b.onclick=()=>{
   stop();b.setAttribute('aria-pressed','true');
   const v=versions[order[i]];
   band.src=v.url;band.volume=clamp((+$('master').value/100)*10**((quiet-v.stats.lufs)/20),0,1);
   band.currentTime=from;
   if(movie){movie.currentTime=mapped(from);movie.play().catch(()=>{})}
   band.play().catch(e=>{if(e.name!=='AbortError')stop()});
   timer=setInterval(loop,35)
  });
  const clean=()=>{
   stop();band.removeAttribute('src');band.load();
   if(movie){movie.removeAttribute('src');movie.load()}
   versions.forEach(v=>URL.revokeObjectURL(v.url))
  };
  dialog.addEventListener('close',clean,{once:true});
  click('stopblind',stop);
  click('reveal',()=>{
   $('revealText').innerHTML=order.map((id,i)=>'<button class="outline" data-keep="'+id+'">Toma '+(i+1)+' · '+esc(names[id])+' '+icon('check')+'</button>').join('');
   all('[data-keep]').forEach(b=>b.onclick=()=>{
    dialog.close();
    if(+b.dataset.keep===0){select('B');preview(point)}
    else change(copy(versions[+b.dataset.keep].state),'Toma incorporada al montaje',point)
   });icons()
  })
 }
 function songDialog(){
  if(!st||busy||st.engine!=='track')return;
  pause();
  const p=data.project,track=st.trackKey||'track',src=p.files[track]||p.files.track;
  const length=src[0].length/48000,limit=Math.max(0,Math.floor((length-Math.min(st.duration,length))*100)/100);
  const title=p.trackNames[track]||p.trackNames.track;
  modal('Fragmento musical','<div class="row"><b class="trackTitle">'+esc(title)+'</b><span class="space"></span><small>'+length.toFixed(2)+' s</small></div>'+
   '<canvas id="songWindow" width="1000" height="154" aria-label="Forma de onda de la canción"></canvas>'+
   (limit>0?'<div class="row"><label for="songStart">Inicio de la música</label><span class="space"></span><output id="songAt"></output></div><input id="songStart" type="range" min="0" max="'+limit+'" step=".01" value="'+(st.songStart||0)+'"><button class="outline" id="energyPeak">'+icon('audio-lines')+'Buscar tramo más intenso</button>':'')+
   '<label class="inlineCheck"><input id="fitMusic" type="checkbox" '+(st.fitMusic||length<st.duration-.05?'checked':'')+'>Usar música continua</label>'+
   '<p id="loopHelp"></p>'+(st.edits.length?'<p>Aplicar un fragmento sustituye los arreglos de la música actual.</p>':'')+'<div class="row"><button id="audFit" class="outline">'+icon('headphones')+'Escuchar</button><span class="space"></span><button id="applyFit" class="primary">Aplicar</button></div>');
  const canvas=$('songWindow'),g=canvas.getContext('2d'),samples=src[0].length;
  const energy=new Float64Array(Math.ceil(samples/480)),bins=new Float32Array(250);
  for(let i=0;i<samples;i+=4){
   const sum=src[0][i]**2+src[1][i]**2;
   energy[Math.floor(i/480)]+=sum;const slot=Math.floor(i*250/samples);
   bins[slot]=Math.max(bins[slot],sum)
  }
  const max=Math.max(.0001,...bins);
  const value=()=>({fitMusic:$('fitMusic').checked,songStart:$('fitMusic').checked?+($('songStart')?.value||0):0});
  let test,link;
  const stop=()=>{
   if(test){test.pause();test.removeAttribute('src');test.load();URL.revokeObjectURL(link);test=null}
   if($('audFit'))$('audFit').textContent='Escuchar'
  };
  $('dialog').addEventListener('close',stop,{once:true});
  function paintExcerpt(){
   stop();
   const {songStart:start,fitMusic:fit}=value();
   if($('songAt'))txt('songAt',start.toFixed(2)+' s');
   const missing=length<st.duration-.05;
   txt('loopHelp',fit?(missing?'El editor repite un fragmento con fundidos cortos. Si detecta pulso, busca ciclos de compases completos.':'La música continúa sin saltos aunque acortes la imagen.'):
    (missing?'La música se completa con silencio.':'La música sigue el recorte central del vídeo.'));
   g.clearRect(0,0,1000,154);
   const [selected,dim]=StudioSkin.palette();
   for(let i=0;i<bins.length;i++){
    const t=i/bins.length*length,h=3+65*(bins[i]/max)**.32;
    const inside=fit?t>=start&&t<start+st.duration:(t<st.duration*.52||t>=p.duration-st.duration*.48&&t<p.duration);
    g.fillStyle=inside?selected:dim;g.fillRect(i*4,77-h,3,h*2)
   }
  }
  if($('songStart')){
   $('songStart').oninput=()=>{$('fitMusic').checked=true;paintExcerpt()};
   click('energyPeak',()=>{
    let best=-1,index=0,sum=0;
    const span=Math.round(st.duration*100);
    for(let i=0;i<energy.length;i++){
     sum+=energy[i]-(i>=span?energy[i-span]:0);
     if(i>=span-1&&sum>best){best=sum;index=i-span+1}
    }
    $('songStart').value=index/100;$('songStart').oninput()
   });
   canvas.onclick=e=>{
    const rect=canvas.getBoundingClientRect();
    $('songStart').value=clamp((e.clientX-rect.left)/rect.width*length-st.duration/2,0,limit);
    $('songStart').oninput()
   }
  }
  $('fitMusic').onchange=paintExcerpt;paintExcerpt();
  click('audFit',async()=>{
   if(test){stop();return}
   const state={...st,...value(),edits:[]};
   const v=StudioWeb.preview(state,data,StudioWeb.songSlice(state,p));
   link=v.url;test=new Audio(link);test.volume=+$('master').value/100;
   if(state.fitMusic&&length<st.duration-.05)test.currentTime=Math.max(0,length-2.5);
   test.onended=stop;txt('audFit','Pausar');
   try{await test.play()}catch{stop()}
  });
  click('applyFit',()=>{stop();change({...value(),edits:[]},'Fragmento aplicado',length<st.duration?Math.max(0,length-1):2)})
 }
 function choices(){
  const p=data.project;
  const items=files.filter(k=>p.trackNames?.[k]).map(k=>({name:p.trackNames[k],params:{engine:'track',trackKey:k}}));
  if(!items.length)items.push({name:p.title,params:{engine:'score',seed:51,energy:65}});
  if(items.length===1)items.push({name:'Contraluz',params:{engine:'score',seed:161,texture:'ambient',energy:54}});
  if(items.length===2)items.push({name:'Fuga',params:{engine:'score',seed:288,texture:'pulse',energy:82}});
  return items
 }
 function picked(s){
  return tracksMenu.findIndex(({params:p})=>s.engine===p.engine&&(p.engine==='track'?(s.trackKey||'track')===p.trackKey:s.seed===p.seed&&!s.styleOverride&&s.texture===(p.texture||'original')))
 }
 function choose(i){
  if(!st||busy)return;
  if(i===index&&which==='B'){preview(sampleTime());return}
  const choice=tracksMenu[i];
  change({songStart:0,texture:'original',swing:0,tempo:0,styleOverride:'',edits:[],musicOff:false,solo:'',...choice.params},'Canción · '+choice.name)
 }
 function refresh(){
  if(!st)return;
  const version=data[which],present=version.state;
  if(lastData!==data){
   lastData=data;tracksMenu=choices();
   grid=StudioWeb.pulse(data.ctx.song);
   if(!lab)$('toAI').classList.remove('ready');
  }
  if(lastState!==version){
   lastState=version;
   const samples=version.stems[0],n=samples[0].length;
   waves=new Float32Array(Math.ceil(n/240));let max=.02;
   for(let i=0;i<n;i+=240){
    let energy=0;
    for(let j=i;j<Math.min(n,i+240);j+=4)energy+=samples[0][j]**2+samples[1][j]**2;
    const value=waves[i/240]=Math.sqrt(energy/120);max=Math.max(value,max)
   }
   for(let i=0;i<waves.length;i++)waves[i]=(waves[i]/max)**.68
  }
  index=picked(present);
  const title=tracksMenu[index]?.name||(present.engine==='ace'?'ACE-Step':'Composición');
  const bpm=which==='B'?grid.bpm:StudioWeb.pulse(version.stems[0]).bpm;
  txt('projectName',data.project.title);
  StudioSkin.track(title,bpm,version);
  txt('recordNo',index<0?'Edición':'0'+(index+1)+' / 03');
  txt('numCues',st.padHits?.length||0);
  txt('cueTitle',st.padHits?.length?cuesLabel(st.padHits.at(-1).kind):'Acentos');
  if(current()==='seq')$('pictureTools').append($('typeBtn'));else $('toolbox').before($('typeBtn'));
  $('typeBtn').hidden=$('pictureTools').hidden=!version.video;
  $('typeBtn').classList.toggle('icon',current()!=='seq');
  $('autoSync').hidden=!version.video;
  $('fitTrack').hidden=st.engine!=='track'||!data.project.track;
  $('fitTrack').classList.toggle('configured',!!(st.songStart||st.fitMusic));
  $('subsBtn').classList.toggle('configured',!!st.caption?.subtitles?.items?.length);
  $('fitTrack').querySelector('span').textContent=data.project.shortMusic&&!st.fitMusic?'Extender':'Fragmento';
  body.classList.toggle('audioOnly',!version.video);
  if(st.engine==='track'&&grid.bpm&&$('knob-tempo')&&knobsState.style===st.style)updateKnob('tempo',grid.bpm);
  $('analyze').title='Analizar música e imagen de la toma B';
  $('scrub').max=st.duration;
  for(const el of all('.recordInfo')){
   el.innerHTML='<b>'+esc(title)+'</b><small>'+(bpm?bpm+' BPM':'Pulso libre')+'</small>';el.title=title
  }
  for(const el of all('.options')){
   el.innerHTML=tracksMenu.map((t,i)=>'<button data-song="'+i+'" title="'+esc(t.name)+'" aria-label="Canción '+String.fromCharCode(i+65)+' · '+esc(t.name)+'" aria-pressed="'+(i===index)+'">'+String.fromCharCode(i+65)+'</button>').join('');
   for(const b of el.children)b.onclick=()=>choose(+b.dataset.song)
  }
  for(const el of all('.balance')){
   const voice=data.A.peaks[1].some(v=>v>0),k=voice?'duck':'gain',name=voice?'Bajo la voz':'Música';
   el.innerHTML=icon(voice?'mic':'music-2')+'<span>'+name+'</span><input aria-label="'+name+'" type="range" min="'+(voice?0:-24)+'" max="'+(voice?24:8)+'" value="'+st[k]+'"><output></output>';
   const control=el.querySelector('input');
   control.oninput=()=>{el.querySelector('output').textContent=fmt(+control.value*(voice?-1:1))+' dB';control.style.setProperty('--at',(control.value-control.min)/(control.max-control.min)*100+'%')};
   control.onchange=()=>change({[k]:+control.value},name+' · '+el.querySelector('output').textContent);control.oninput()
  }
  $('thumbnail').className='cover art'+Math.max(0,index);
  const order=[0,1,2].sort((a,b)=>(a-index+3)%3-(b-index+3)%3);
  $('records').innerHTML=order.map((i,pos)=>'<button data-sleeve="'+i+'" title="Escuchar '+esc(tracksMenu[i].name)+'" class="sleeve layer'+pos+'"><i class="record"></i><span class="cover art'+i+'"><strong>'+esc(index<0&&!pos?title:tracksMenu[i].name)+'</strong><em>MG '+(i+1).toString().padStart(2,'0')+' &nbsp; / &nbsp; STEREO</em></span></button>').join('');
  all('[data-sleeve]').forEach(b=>b.onclick=()=>choose(+b.dataset.sleeve));
  if(!looping)toggleReview(false);
  displayOffset(st.offsetFrames);sides();frame();clock(true);icons()
 }
 function displayOffset(n){
  txt('frameOffset',fmt(n)+' fot.');
  $('precision').setAttribute('aria-valuenow',n);
  $('precision').setAttribute('aria-valuetext',n*40+' milisegundos')
 }
 function typeArt(canvas,s){
  const g=canvas.getContext('2d'),w=canvas.width,h=canvas.height;
  g.clearRect(0,0,w,h);if(!s?.enabled)return;
  const unit=Math.min(w,h*.86),x=w/2,y=h*s.position/100;
  const fit=(font,size,text,limit)=>{
   g.font=font(size);
   g.font=font(size*Math.min(1,limit/Math.max(1,g.measureText(text).width)))
  };
  const top=s.main.toUpperCase(),bottom=s.line,bright=s.style==='ice'?'#86f5eb':s.style==='fire'?'#ff6339':'#f9ff16';
  g.save();g.textAlign='center';g.fillStyle='#fffaf1';
  g.shadowColor='#21080194';g.shadowBlur=.025*unit;g.shadowOffsetY=.012*unit;
  fit(z=>'800 '+z+'px Barlow, sans-serif',.293*unit,top,.88*unit);
  g.fillText(top,x,y);
  fit(z=>'italic 590 '+z+'px Display, Georgia',.176*unit,bottom,.77*unit);
  g.fillText(bottom,x,y+unit*.144);
  g.strokeStyle=bright;g.lineWidth=.024*unit;g.lineCap='round';
  g.beginPath();const base=y+unit*(bottom?.238:.082);
  g.moveTo(x-.247*unit,base);g.quadraticCurveTo(x-.04*unit,base-.067*unit,x+.245*unit,base-.081*unit);g.stroke();g.restore()
 }
 function crop(width,height,ratio,focus=.5){
  const w=Math.min(width,height*ratio),h=Math.min(height,width/ratio);
  return {x:(width-w)*focus,y:(height-h)*focus,w,h}
 }
 function windowRect(v,settings){
  const ratio=({story:9/16,post:4/5,square:1,wide:16/9})[settings?.aspect]||v.videoWidth/v.videoHeight;
  return crop(v.videoWidth,v.videoHeight,ratio,(settings?.focus??50)/100)
 }
 function frame(){
  if(!st||!data.project.video||!video.videoWidth||onDeck){$('framing').hidden=true;return}
  const caption=data[which].state.caption;
  const {w,h}=windowRect(video,caption),a=w/h,box=$('monitor'),inner=$('framing');
  box.parentNode.style.setProperty('--aspect',a);
  inner.hidden=false;
  const width=Math.min(box.clientWidth,a*box.clientHeight);
  inner.style.width=width+'px';inner.style.height=width/a+'px';
  const focus=(caption?.focus??50)+'%';
  Object.assign(video.style,{width:width+'px',height:width/a+'px',margin:'auto',objectFit:'cover',objectPosition:focus+' '+focus});
  const ratios=[[9,16],[16,9],[4,5],[1,1],[4,3],[3,4]].find(([x,y])=>Math.abs(x/y-a)<.012);
  txt('ratio',ratios?ratios.join(':'):w+' × '+h);
  const c=$('caption');
  c.width=Math.round(Math.min(1080,w));c.height=Math.round(c.width/a);
  typeArt(c,caption);
  $('subLayer').width=c.width;$('subLayer').height=c.height;paintSubs(caption)
 }
 function paintSubs(caption){
  const c=$('subLayer'),ctx=c.getContext('2d');
  ctx.clearRect(0,0,c.width,c.height);
  if(caption?.subtitles)window.Subtitles?.draw(ctx,caption,now)
 }
 function captionDialog(){
  if(!st||busy)return;pause();
  const settings={enabled:false,main:'',line:'',position:72,style:'sun',...st.caption};
  modal('Formato y título','<form id="titleForm"><label>Formato<select id="aspect"><option value="original">Original</option><option value="story">9:16 · Reel / Shorts</option><option value="post">4:5 · Publicación</option><option value="square">1:1 · Cuadrado</option><option value="wide">16:9 · Horizontal</option></select></label><label>Centro del recorte<input id="focus" type="range" min="0" max="100" value="'+(settings.focus??50)+'"></label><label>Primera línea<input id="capOne" placeholder="Tu título" maxlength="30" value="'+esc(settings.main)+'"></label><label>Segunda línea<input id="capTwo" maxlength="32" value="'+esc(settings.line)+'"></label><label>Altura<input type="range" min="32" max="78" id="capPos" value="'+settings.position+'"></label><label>Trazo<select id="capStyle"><option value="sun">Limón</option><option value="ice">Menta</option><option value="fire">Coral</option></select></label><canvas id="sampleCap"></canvas><label class="safe"><input type="checkbox" id="guide" '+($('safety').hidden?'':'checked')+'>Guías para redes · solo en el visor</label><p>El recorte y el título se aplican al vídeo completo.</p><div class="row"><button id="noTitle" type="button" class="plain">Quitar título</button><span class="space"></span><button class="primary">Aplicar al vídeo</button></div></form>');
  $('aspect').value=settings.aspect||'original';$('capStyle').value=settings.style;
  const read=()=>({...settings,aspect:$('aspect').value,focus:+$('focus').value,enabled:!!($('capOne').value.trim()||$('capTwo').value.trim()),main:$('capOne').value.trim(),line:$('capTwo').value.trim(),style:$('capStyle').value,position:+$('capPos').value});
  const sample=$('sampleCap');
  $('titleForm').oninput=()=>{
   const value=read(),box=windowRect(video,value);
   $('focus').disabled=value.aspect==='original';
   sample.width=540;sample.height=Math.round(540*(box.h/box.w||16/9));
   typeArt(sample,value);
   const g=sample.getContext('2d');g.save();g.globalCompositeOperation='destination-over';
   if(video.readyState>=2)g.drawImage(video,box.x,box.y,box.w,box.h,0,0,sample.width,sample.height);
   g.restore()
  };
  $('titleForm').oninput();
  $('titleForm').onsubmit=e=>{e.preventDefault();$('safety').hidden=!$('guide').checked;edit({...st,caption:read()},'Título actualizado')};
  click('noTitle',()=>{$('capOne').value='';$('capTwo').value='';$('titleForm').oninput()})
 }
 // One decoder serves all adjacent frames, including 4K user footage.
 const readers=[];
 let decoder,serial=0,task=null;
 function paintNext(){
  if(!decoder||!decoder.videoWidth||task||current()!=='seq'||active)return;
  const item=readers.find(i=>!i.b.disabled&&i.b.offsetWidth&&i.rendered!==i.target);
  if(!item)return;
  task={item,at:item.target,serial};
  decoder.currentTime=task.at
 }
 function readyFrame(){
  if(!task||this!==decoder||decoder.readyState<2)return;
  const {item,at,serial:generation}=task;task=null;
  if(generation===serial){
   const c=item.v,g=c.getContext('2d',{alpha:false});
   c.width=360;c.height=640;
   const box=windowRect(decoder,st.caption);
   const area=crop(box.w,box.h,c.width/c.height,.5);
   g.drawImage(decoder,box.x+area.x,box.y+area.y,area.w,area.h,0,0,c.width,c.height);
   item.rendered=at;c.style.visibility='visible'
  }
  paintNext()
 }
 function sides(){
  const src=data[which].video,signature=[src,st.caption?.aspect,st.caption?.focus].join('|');
  if(lastThumb===signature)return;
  lastThumb=signature;serial++;task=null;
  if(decoder){decoder.onseeked=decoder.onloadedmetadata=null;decoder.removeAttribute('src');decoder.load();decoder=null}
  if(src){
   decoder=document.createElement('video');decoder.muted=true;decoder.playsInline=true;decoder.preload='auto';
   decoder.onseeked=readyFrame;decoder.onloadedmetadata=paintNext;decoder.src=src
  }
  readers.length=0;
  for(const box of all('.reel')){
   const past=box.classList.contains('past'),dir=past?-1:1;
   box.innerHTML='';
   if(!src)continue;
   for(const step of [1,2,3]){
    const b=document.createElement('button'),v=document.createElement('canvas');
    b.className='shot s'+step;b.title=past?'Fotograma anterior':'Fotograma siguiente';
    v.style.visibility='hidden';
    const label=document.createElement('time');
    b.append(v,label);box.append(b);
    const item={b,v,label,dir,step,target:0};
    readers.push(item);
    b.onclick=()=>{if(!busy){pause();seek(item.t);looping=false;toggleReview(false)}}
   }
   const next=document.createElement('button');next.className='skip';
   next.innerHTML=icon(past?'chevron-left':'chevron-right');
   next.title=past?'Plano anterior':'Plano siguiente';
   next.onclick=()=>stepShot(dir);box.append(next)
  }
 }
 function stepShot(dir){
  if(!st||busy)return;
  const shots=data.B.shots;looping=false;toggleReview(false);
  seek(shots.length>1?(dir<0?[...shots].reverse().find(x=>x<now-.08)??0:shots.find(x=>x>now+.08)??0):now+dir)
 }
 function updateShots(){
  if(!data.project.video)return;
  const orig=data.project.duration,d=st.duration;
  for(const item of readers){
   const {dir,step,v,label,b}=item;
   const t=Math.round((now+dir*[0,.36,1.64,2.52][step])*fps)/fps;
   item.t=clamp(t,0,d-.04);item.target=StudioWeb.time(item.t,d,orig);
   b.classList.toggle('outside',t<0||t>=d);
   b.disabled=t<0||t>=d;
   label.textContent=format(item.t).slice(0,3)+item.t.toFixed(2).padStart(5,'0');
   if(t<0||t>=d)label.textContent='';
  }
  paintNext()
 }
 const span=()=>innerWidth<620?2.45:4.46;
 function paint(canvas,mini=false,full=false){
  const w=canvas.clientWidth,h=canvas.clientHeight;if(!w||!h)return;
  const scale=Math.min(2,devicePixelRatio||1);
  if(canvas.width!==Math.round(w*scale)||canvas.height!==Math.round(h*scale)){
   canvas.width=Math.round(w*scale);canvas.height=Math.round(h*scale)
  }
  const g=canvas.getContext('2d');g.setTransform(scale,0,0,scale,0,0);g.clearRect(0,0,w,h);
  const mid=w*.5,range=full?st.duration:mini?4.1:span(),unit=w/range,t=full?range/2:now;
  const delta=gesture?.action==='slide'?(gesture.value-st.offsetFrames)/fps:0;
  const at=x=>mid+(x-t)*unit,y=full?h*.5:mini?h*.48:h*.535;
  const {wave:[accent,mutedColor,cutColor],light,pad}=StudioSkin.signals();
  const retro=body.dataset.skin==='retro',size=mini?12:w<600?14:18;
  function line(x,from,to,c,width=1){
   const pixels=Math.max(1,Math.round(width*scale));
   g.fillStyle=c;g.fillRect(Math.round(x*scale-pixels/2)/scale,from,pixels/scale,to-from)
  }
  if(!mini&&!full){
   g.font='600 '+size+'px '+(retro?'Oxanium':'DM')+', sans-serif';g.textAlign='center';
   for(let j=Math.max(0,Math.floor((t-range/2)*10));j<=Math.min(st.duration,t+range/2)*10;j++){
    const x=at(j/10),big=j%10===0,show=Math.abs(x-mid)>size*2.7;
    if(big&&show){g.fillStyle=light;g.fillText(String(j/10).padStart(2,'0')+' s',x,19)}
    line(x,h*.218-(big?12:j%5===0?7:2),h*.218,big?light:j%5===0?mutedColor:mutedColor+'aa',big?1.7:j%5===0?1.35:1)
   }
   for(const beat of grid.beats){
    const x=at(beat+delta);if(x<1||x>w)continue;
    g.beginPath();g.arc(x,h*.27,2.3,0,Math.PI*2);g.fillStyle=light+'cc';g.fill()
   }
   for(const shot of data.B.shots)if(shot>0)line(at(shot),h*.32,h*.78,cutColor,1.8);
   g.fillStyle=accent;g.fillText(now.toFixed(2).replace('.',',')+' s',mid,19)
  }
  const spacing=full?3:mini?3.5:w<600?3.3:4.25;
  g.lineCap='round';g.lineWidth=spacing*.56;
  for(let x=0;x<w;x+=spacing){
   const z=t+(x-mid)/unit-delta,start=Math.floor(z*200);
   if(start<0||start>=waves.length)continue;
   let a=waves[start];for(let j=1;j<200*spacing/unit&&start+j<waves.length;j++)a=Math.max(a,waves[start+j]);
   const radius=1+a**1.45*h*(full?.43:mini?.41:.242);
   g.strokeStyle=full?'#101113':Math.abs(x-mid)<unit*1.35?accent:mutedColor;
   g.beginPath();g.moveTo(x,y-radius);g.lineTo(x,y+radius);g.stroke()
  }
  if(full)return;
  for(const h0 of st.padHits||[]){
   const x=at(h0.time);line(x,h*.22,h*.87,pad,2.2);
   g.fillStyle=pad;g.beginPath();g.arc(x,h*.24,4.2,0,Math.PI*2);g.fill()
  }
  if(mini){line(mid,0,h,light,1.4);return}
  for(const k of [-1,1]){
   const x=mid+k*unit*1.35;line(x,h*.3,h*.775,accent,1.5);
   for(const f of [.3,.775]){
    g.strokeStyle=accent;g.fillStyle='#191a1d';g.beginPath();g.arc(x,h*f,4,0,Math.PI*2);g.fill();g.stroke()
   }
  }
  const shift=gesture?.value??st.offsetFrames;
  if(shift)line(mid-unit*shift/fps,h*.28,h*.83,cutColor,2.5);
  line(mid,24,h*.786,accent,2);g.translate(mid,y);g.rotate(Math.PI/4);
  g.fillStyle=accent;g.fillRect(-10,-10,20,20);g.strokeStyle='#101113';g.lineWidth=1.5;g.strokeRect(-10,-10,20,20)
 }
 function clock(force=false){
  if(!st||!data[which])return;
  const stamp=performance.now();
  if(!force&&active&&stamp-lastFrame<27)return;
  lastFrame=stamp;
  StudioSkin.clock();
  if(!onDeck&&data[which].state.caption?.subtitles)paintSubs(data[which].state.caption);
  if(current()==='seq'){
   if(!active||force||stamp-lastSync>530){updateShots();lastSync=stamp}
   paint($('precision'));$('scrub').value=now;
   $('scrub').style.setProperty('--at',now/st.duration*100+'%')
  }else if(current()==='keys'){
   txt('keyTime',now.toFixed(2)+' s');paint($('keyWave'),true);if(force)paint($('songPrint'),false,true)
  }
 }
 function order(s){
  const cue=s.match(/\b(golpe|subida|pausa|cierre)\b(?: en (?:el segundo )?(\d+(?:[.,]\d+)?))?/);
  if(cue&&!/final|nuevo|otra|cambia/.test(s)){
   pad(({golpe:'hit',subida:'rise',pausa:'pause',cierre:'end'})[cue[1]],cue[2]?+cue[2].replace(',','.'):sampleTime());return true
  }
  const n=s.match(/(adelanta|retrasa).*?(\d+)\s*(fot|frame)/);
  if(n){offset(st.offsetFrames+(n[1]==='adelanta'?-1:1)*+n[2]);return true}
  if(/ajusta.*pulso|sincroniza.*(musica|golpe)/.test(s)){align();return true}
  return false
 }
 function review(patch){
  const fields={texture:'Textura',gain:'Música · dB',voiceGain:'Voz · dB',fxGain:'Efectos · dB',duck:'Bajo la voz · dB',tempo:'Tempo · BPM',energy:'Energía',swing:'Swing',fadeIn:'Entrada · s',fadeOut:'Salida · s',width:'Estéreo',warmth:'Calidez'};
  const values=Object.entries(patch).filter(([k,v])=>Object.hasOwn(fields,k)&&(k==='texture'?['ambient','acoustic','minimal','pulse','original'].includes(v):Number.isFinite(v)));
  if(!values.length)return note('El modelo no ha propuesto un ajuste válido.');
  const show=value=>moods.find(([id])=>id===value)?.[1]??value;
  const compose=values.some(([k])=>['tempo','energy','swing','texture'].includes(k));
  modal('Propuesta del asistente','<table><tr><th>Parámetro</th><th>Actual</th><th>Propuesta</th></tr>'+values.map(([k,v])=>'<tr><td>'+fields[k]+'</td><td>'+(k==='tempo'?st.tempo||knobsState.tempo||defaultsBPM[st.styleOverride||st.style]:show(st[k]))+'</td><td>'+show(v)+'</td></tr>').join('')+'</table>'+
   (compose?'<p>Los cambios de composición sintetizan una pista nueva. Puedes recuperar la anterior con Deshacer.</p>':'')+'<button id="applyDirector" class="primary">Aplicar y escuchar</button><button id="cancelDirector" class="plain">Descartar</button>');
  click('applyDirector',()=>change({...Object.fromEntries(values),...(compose?{engine:'score',edits:[],seed:st.seed===51?151:st.seed}:{})},'Ajuste del asistente aplicado'));
  click('cancelDirector',()=>$('dialog').close())
 }
 function setup(){
  ProjectFile.attach();StudioSkin.init();
  click('autoSync',()=>!busy&&window.AutoSync?.open());
  click('subsBtn',()=>!busy&&window.Subtitles?.open());
  click('fitTrack',()=>songDialog());
  click('toolbox',()=>{
   if(!st||busy)return;
   const opts=[['autoSync','scan-line','Sincronizar montaje'],['fitTrack','audio-lines','Elegir fragmento musical'],['typeBtn','type','Formato y título'],['subsBtn','captions','Subtítulos'],['saves','bookmark','Tomas guardadas'],['saveProject','save','Guardar proyecto'],['help','circle-help','Guía rápida']];
   modal('Herramientas',opts.filter(([k])=>!$(k).hidden&&(data.project.video||!['typeBtn','subsBtn'].includes(k))).map(([k,i,label])=>'<button class="outline" data-tool="'+k+'">'+icon(i)+label+'</button>').join(''));
   all('[data-tool]').forEach(b=>b.onclick=()=>{$('dialog').close();$(b.dataset.tool).click()})
  });
  const dragOff=()=>$('dropTarget').hidden=true;
  document.addEventListener('dragleave',e=>{if(!e.relatedTarget)dragOff()});
  document.addEventListener('dragend',dragOff);
  document.addEventListener('drop',dragOff);
  document.addEventListener('dragover',e=>{
   if(!e.dataTransfer.types.includes('Files')||e.target.matches('input[type=file]'))return;
   e.preventDefault();e.dataTransfer.dropEffect='copy';if(!$('dialog').open&&!busy)$('dropTarget').hidden=false
  });
  document.addEventListener('drop',e=>{
   if(e.target.matches('input[type=file]')||!e.dataTransfer.files.length)return;
   e.preventDefault();if(busy)return;
   if($('intro').open)$('intro').close();
   const media=[...e.dataTransfer.files],movies=media.filter(f=>f.type.startsWith('video/')),audio=media.filter(f=>f.type.startsWith('audio/'));
   if(media.length===1&&/\.ritmo$/i.test(media[0].name)){ProjectFile.open(media[0]);return}
   if(movies.length>1||audio.length>3||movies.length+audio.length!==media.length)return note('Suelta un vídeo y hasta tres pistas de audio.');
   if($('dialog').open)$('dialog').close();
   importDialog();
   const form=$('upload').elements;
   const attach=(input,file)=>{const list=new DataTransfer();list.items.add(file);input.files=list.files};
   if(movies[0])attach(form.source,movies[0]);
   audio.forEach((f,i)=>attach(form[files[i]],f));
   if(audio.length&&!movies.length)form.mode.value='stems';
   if(audio.length>1)form.track2.closest('details').open=true
  });
  const c=$('precision');
  c.onpointerdown=e=>{
   if(!st||busy||gesture||e.button!==0)return;
   pause();if(which!=='B')select('B');
   const box=c.getBoundingClientRect();
   const action=e.clientY-box.top<box.height*.235?'seek':'slide';
   gesture={action,t:sampleTime(),x:e.clientX,first:st.offsetFrames,value:st.offsetFrames,box};
   c.setPointerCapture(e.pointerId);c.focus({preventScroll:true});c.onpointermove(e)
  };
  c.onpointermove=e=>{
   if(!gesture)return;
   const {box,action,t,x,first}=gesture;
   if(action==='seek'){seek(t+(e.clientX-box.left-box.width/2)*span()/box.width);return}
   gesture.value=clamp(first+Math.round((e.clientX-x)*fps*span()/box.width),-50,50);
   displayOffset(gesture.value);clock(true)
  };
  c.onpointerup=e=>{
   if(!gesture)return;
   c.onpointermove(e);const {value,t,action,first}=gesture;gesture=null;
   if(action==='slide'&&value!==first)offset(value,t)
  };
  c.onpointercancel=()=>{gesture=null;displayOffset(st.offsetFrames);clock(true)};
  c.onkeydown=e=>{
   if(!st||busy)return;
   if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();offset(st.offsetFrames+(e.key==='ArrowLeft'?-1:1))}
  };
  click('advance',()=>offset(st.offsetFrames-1));click('delay',()=>offset(st.offsetFrames+1));
  click('frameOffset',()=>offset(0));click('align',align);click('accept',finish);
  click('typeBtn',captionDialog);click('editCues',cues);
  $('scrub').oninput=e=>{if(!st||busy)return;pause();looping=false;toggleReview(false);seek(+e.target.value)};
  $('loop').addEventListener('click',()=>toggleReview(looping&&reviewing));
  $('prev').onclick=()=>{looping=false;toggleReview(false);seek(0)};
  $('nextScene').onclick=()=>stepShot(1);
  for(const b of panels)b.onclick=()=>mode(b.dataset.mode);
  for(const b of all('.audition'))b.onclick=blindSongs;
  for(const b of all('[data-pad]'))b.onclick=()=>pad(b.dataset.pad);
  document.querySelector('.prevDisc').onclick=()=>choose((index+2)%3);
  document.querySelector('.nextDisc').onclick=()=>choose((index+1)%3);
  click('toAI',()=>{if(!st||busy)return;mode('studio');tab('ai');$('toAI').classList.remove('ready');document.querySelector('aside').scrollTop=0});
  document.addEventListener('keydown',e=>{
   if(!st||busy||e.repeat||e.ctrlKey||e.altKey||e.metaKey||$('dialog').open||$('intro').open||e.target.matches('input,textarea,select'))return;
   if(/^[1234]$/.test(e.key)){pad(Object.keys(padNames)[+e.key-1]);return}
   if(current()!=='studio'&&/^[abc]$/i.test(e.key))choose(e.key.toUpperCase().charCodeAt(0)-65);
   if(e.key==='Escape'&&reviewing)finish()
  });
  const observer=new ResizeObserver(()=>{frame();clock(true)});
  for(const id of ['monitor','precision','keyWave'])observer.observe($(id));
  video.addEventListener('loadedmetadata',frame);window.addEventListener('deckchange',frame);
  Promise.all([document.fonts.load('800 64px Barlow'),document.fonts.load('italic 590 64px Display')]).then(frame).catch(()=>{});
  window.Directors?.mount()
 }
 async function start(){
  setup();
  const project=await job('Abriendo Azotea Club',async()=>{
   const form=new FormData();form.set('style','travel');form.set('mode','stems');
   await Promise.all(['ritmo.mp4','brava.mp3','ultramar.mp3','luz-baja.mp3'].map(async(f,i)=>{
    const r=await fetch('media/'+f);if(!r.ok)throw Error('No se pudo cargar el ejemplo vertical. Abriendo Vértice.');
    form.set(i?files[i-1]:'source',await r.blob(),i?music[i-1]+'.mp3':f)
   }));
   const p=await StudioWeb.localFile(form);
   p.key='azotea';p.title='Azotea Club';p.shots=[0,2,4,6,8,9,10,12,14];
   return p
  });
  if(project)library.unshift(project);
  await loadProject(project?.key||'car')
 }
 return {finishReview:()=>toggleReview(false),start,mode,initial,clock,refresh,opened,propose,cues,review,order,label:cuesLabel,typeArt,windowRect}
})();
Ritmo.start().then(()=>{
 window.MGAbout.start();
 if(!['#clips','#montaje'].includes(location.hash)||!st)return;
 const open=()=>{if($('intro').returnValue!=='about-action')window.Clips.open()};
 if($('intro').open)$('intro').addEventListener('close',open,{once:true});
 else open()
});
