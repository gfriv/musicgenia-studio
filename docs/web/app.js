'use strict';
const $=id=>document.getElementById(id), all=s=>[...document.querySelectorAll(s)], icon=n=>'<i data-lucide="'+n+'"></i>', icons=()=>lucide.createIcons(), click=(id,fn)=>$(id).onclick=fn, txt=(id,v)=>$(id).textContent=v, esc=x=>String(x).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;'), clamp=(v,l,h)=>Math.max(l,Math.min(v,h)), copy=x=>JSON.parse(JSON.stringify(x));
const titles={car:'Vértice',travel:'Extremadura',sport:'Impulso',radio:'Café Bruma',trailer:'El umbral'},genres={car:'Automoción',travel:'Turismo',sport:'Deporte',radio:'Radio',trailer:'Tráiler'}, tracks=['music','voice','fx'], labels=['Música','Voz','Efectos'], video=$('film');
const getStore=(k,d)=>{try{return JSON.parse(localStorage.getItem('MG-'+k))||d}catch{return d}}, store=(k,v)=>{try{localStorage.setItem('MG-'+k,JSON.stringify(v))}catch{}};
let library=Object.keys(titles).map(key=>({key,title:titles[key],style:key,duration:30,mode:'demo',video:key!=='radio'}));
let redoStack=[],onDeck=false,snapping=false,draftMix={},session={}, history=[], st, data, lab, which='B', audio, players={}, active=false,busy=false,now=0,looping=false,muted=false,toastTimer,waiting=0,started=Date.now(),waited=0,lastTime=0;
function note(msg){txt('toast',msg);$('toast').hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').hidden=true,2650)}
async function post(name,obj){
 if(name==='render')return StudioWeb.render(obj);
 if(name==='lab')return StudioWeb.labReport();
 if(name==='upload')return StudioWeb.localFile(obj);
 throw Error('Acción no disponible');
}
async function job(label,fn){
 if(busy)return;busy=true;document.body.setAttribute('aria-busy','true');pause();$('busy').hidden=false;txt('operation',label);txt('elapsed','En este equipo');$('dialog').close();
 const begin=Date.now(), timer=setInterval(()=>txt('elapsed','En este equipo · '+Math.floor((Date.now()-begin)/1000)+' s'),500);
 try{return await fn()}catch(e){note(e.message);console.warn(e.message)}finally{waited+=Date.now()-begin;clearInterval(timer);busy=false;document.body.removeAttribute('aria-busy');$('busy').hidden=true;if(st)showStats()}
}
function projects(){
 $('projects').innerHTML=library.map(p=>'<button data-proj="'+p.key+'" class="'+(p.key===(st?.key||'car')?'active':'')+'">'+(p.video&&(p.mode==='demo'||p.key==='azotea')?'<img alt="" class="thumb" src="'+('media/'+p.key+'.jpg')+'">':'<div class="thumb soundthumb"></div>')+'<div class="projectText"><b>'+esc(p.title)+'</b><span>'+genres[p.style]+' · '+p.duration+' s</span></div></button>').join('');
 txt('count',String(library.length).padStart(2,'0'));all('[data-proj]').forEach(b=>b.onclick=()=>{toggleShelf(false);loadProject(b.dataset.proj)})
}
function snapshot(){return {st:copy(st),history:history.slice(-15),redo:redoStack.slice(-15)}}
function remember(){session[st.key]=snapshot();if(titles[st.key]||st.key==='azotea')store(st.key,session[st.key])}
async function loadProject(key){
 if(busy)return;
 let prev=session[key]||getStore(key,{});started=Date.now();waited=0;
 await job('Preparando pistas',async()=>{let r=await post('render',prev.st||Ritmo.initial(key)); history=prev.history||[];redoStack=prev.redo||[];now=0;looping=false;$('loop').classList.remove('activeIcon');setState(r,true);tab('compose');Ritmo.opened();
 txt('reply',r.project.separated?'MRX ha separado el audio. Revisa voz y efectos en Exportar.':r.project.mode!=='demo'?'Material local preparado. '+(r.project.original>60?'Trabajas con los primeros 60 segundos.':'Selecciona un tramo para recomponer.'):hints[key]);});
}
const hints={car:'Prueba «Versión de 15 s» y compara cómo termina el motivo de marca.',travel:'Selecciona el paso a la ciudad en la línea de tiempo y cambia la intensidad.',radio:'Cambia la toma del eslogan y escucha cómo se adapta la música bajo la voz.',sport:'Marca el tramo de la caída y haz que la música crezca justo ahí.',trailer:'Cambia el desenlace sin tocar la música del comienzo.'}
function setState(r,isNew=false){
 data=r;which='B';st=copy(r.B.state);lab=null;
 const p=r.project;txt('title',p.title);txt('genre',(p.key==='azotea'?'Redes':genres[p.style])+'  /  '+(p.video?'Vídeo':'Audio'));txt('audiotitle',p.title);txt('length',format(st.duration));$('undo').disabled=!history.length;$('redo').disabled=!redoStack.length;draftMix={};
 const next=r.B.video||'';if(next!==video.getAttribute('src')){
  video.pause();if((p.mode==='demo'||p.key==='azotea')&&p.video)video.poster='media/'+p.key+'.jpg';else video.removeAttribute('poster');
  if(next)video.src=next;else video.removeAttribute('src');video.load();
 }
 if(isNew)onDeck=!next&&document.body.dataset.mode==='studio';
 displayView();
 if(now>=st.duration-.04)now=0;
 for(const old of Object.values(players)){old.onended=null;old.pause();old.removeAttribute('src');old.load()}
 players={};for(const k of ['A','B'])players[k]=player(data[k].url);
 $('pickC').hidden=true;projects();engine();chips();sliders();research();desk();select('B');remember();icons();
}
function player(url){let a=new Audio(url);a.preload='auto';a.onended=()=>{if(a===audio){pause();seek(looping?st.start:0);if(looping)play()}};return a}
function showStats(){
 const v=data[which],s=v.stats;
 txt('stats',which+'   '+s.lufs.toFixed(1)+' LUFS   ·   '+s.peak.toFixed(1)+' dBFS'+(s.gap==null?'':'   ·   Voz '+(s.gap>0?'+':'')+s.gap.toFixed(1)+' dB'));
 txt('status',(v.video?v.shots.length+' tramos visuales':'Solo audio')+'   ·   '+(which==='A'?'Referencia con ajuste fijo':which==='C'?'Toma JEPA seleccionada':$('engineName').textContent)+'   ·   Espera acumulada '+(waited/1000).toFixed(1)+' s');
}
function engine(){txt('engineName',st.engine==='score'?(st.seed===51&&st.energy===65&&titles[st.key]&&!st.styleOverride&&!st.tempo&&!st.swing&&st.texture==='original'?'Composición de estudio':'Síntesis en navegador'):st.engine==='track'?'Música importada':st.engine==='ace'?'ACE-Step · Vértice':'ACE-Step · Nueva toma')}
function chips(){
 let opts=[['timer',st.duration>15?'Versión de 15 s':'Duración original',st.duration>15?'short':'long'],['mic','Voz más clara','voice'],['trending-up','Más intensidad','rise'],['wand-sparkles','Otro final','final']];
 if(!data.A.peaks[1].some(v=>v>0))opts[1]=['drum','Golpe aquí','hit'];
 if(data.project.duration<=15)opts.shift();
 if(st.key==='radio')opts[opts.length-1]=['audio-lines',st.alt?'Primera voz':'Segunda voz','alternate'];
 $('chips').innerHTML=opts.map(([i,l,v])=>'<button data-cmd="'+v+'">'+icon(i)+l+'</button>').join('');
 all('[data-cmd]').forEach(b=>b.onclick=()=>b.dataset.cmd==='hit'?Ritmo.order('golpe aqui'):commands([b.dataset.cmd],''));
}
async function edit(next,msg,back=false){
 if(busy||!st)return;
 return job(next.edits?.length?'Montando la selección':'Preparando la mezcla',async()=>{
  let t=Date.now();let r=await post('render',next);if(back==='undo'){history.pop();redoStack.push(copy(st))}
  else{if(back==='redo')redoStack.pop();else redoStack=[];history.push(copy(st))}
  if(history.length>25)history.shift();if(st.duration!==r.B.state.duration){now=0;$('still').hidden=true}
  setState(r);txt('reply',msg+' · '+((Date.now()-t)/1000).toFixed(1)+' s');note(msg);
 })
}
function undo(){if(history.length)edit(copy(history.at(-1)),'Cambio deshecho','undo')}
function redo(){if(redoStack.length)edit(copy(redoStack.at(-1)),'Cambio recuperado','redo')}
function reset(){edit(Ritmo.initial(st.key),'Proyecto restaurado')}
function format(t){return String(Math.floor(t/60)).padStart(2,'0')+':'+String(Math.floor(t)%60).padStart(2,'0')+'.'+Math.floor((t-Math.floor(t))*10+1e-6)%10}
function volume(){
 if(!audio)return;const ref=Math.min(...Object.keys(players).map(k=>data[k].stats.lufs));
 audio.volume=clamp(Number($('master').value)/100*10**((ref-data[which].stats.lufs)/20),0,1);audio.muted=muted;
}
function select(k){
 if(!data||!players[k])return;
 const was=active;pause();which=k;audio=players[k];volume();seek(now,false);
 for(const l of 'ABC')$('pick'+l).classList.toggle('on',l===which);
 trackNames();showStats();draw();Ritmo.refresh();if(was)play();
}
function seek(t,uncover=true){
 if(!audio)return;now=clamp(t,0,st.duration);audio.currentTime=now;if(uncover)$('still').hidden=true;
 if(!onDeck&&data[which].video)video.currentTime=StudioWeb.time(now,st.duration,data.project.duration);updateClock();
}
function pause(){
 if(audio)audio.pause();video.pause();active=false;document.body.classList.remove('playing');if(st)Ritmo.clock(true);$('play').innerHTML=icon('play');icons()
}
async function play(){
 if(!audio||busy)return;
 if(now>st.duration-.04||looping&&(now<st.start||now>=st.end))seek(looping?st.start:0);
 $('still').hidden=true;active=true;document.body.classList.add('playing');$('play').innerHTML=icon('pause');icons();
 try{if(!onDeck&&data[which].video){video.muted=true;video.currentTime=StudioWeb.time(now,st.duration,data.project.duration);video.play().catch(()=>{})}await audio.play()}catch(e){if(e.name!=='AbortError'){pause();note('Pulsa reproducir de nuevo para iniciar el audio.')}}
}
function updateClock(){txt('at',format(now));$('head').style.left=100*now/st.duration+'%';if(!onDeck&&!data[which].video)meter();Ritmo.clock()}
function tick(){
 if(active&&audio){now=audio.currentTime;if(looping&&now>=st.end-.02)seek(st.start);if(!onDeck&&data[which].video&&Math.abs(video.currentTime-StudioWeb.time(now,st.duration,data.project.duration))>.12&&video.readyState>=2&&!video.seeking)video.currentTime=StudioWeb.time(now,st.duration,data.project.duration);updateClock()}
 requestAnimationFrame(tick)
}
function meter(){const c=$('meter'),ctx=c.getContext('2d');ctx.clearRect(0,0,c.width,c.height);ctx.fillStyle=StudioSkin.palette()[0];for(let i=0;i<60;i++){let h=2+data[which].peaks[0][(i+Math.floor(now*16))%700]*.58;ctx.fillRect(i*6,31-h/2,4,h)}}
function trackNames(){
 const colors=StudioSkin.signals().tracks;
 $('names').innerHTML='<div class="micro timeLabel">TIEMPO</div><button id="lookFilm" class="laneName" title="Ver imagen">'+icon(data.project.video?'film':'disc-3')+(data.project.video?'Imagen':'Carátula')+'</button>'+tracks.map((k,i)=>'<div class="laneName"><span class="ink" style="background:'+colors[i]+'"></span>'+labels[i]+'<span class="space"></span><button class="trackKey" data-solo="'+k+'" title="Escuchar solo '+labels[i]+'" aria-pressed="'+(st.solo===k)+'">S</button><button class="trackKey" title="Silenciar '+labels[i]+'" data-mute="'+k+'Off" aria-pressed="'+!!st[k+'Off']+'">M</button></div>').join('');
 all('[data-mute]').forEach(b=>b.onclick=()=>{const key=b.dataset.mute;edit({...st,solo:'',[key]:!st[key]},!st[key]?'Pista silenciada':'Pista activada')});
 all('[data-solo]').forEach(b=>b.onclick=()=>{const k=b.dataset.solo;edit({...st,solo:st.solo===k?'':k},st.solo===k?'Mezcla completa':'Escucha individual')});
 click('lookFilm',()=>{onDeck=false;displayView()});icons();
}
function draw(){
 if(!st)return;let c=$('waves'),w=c.clientWidth,h=c.clientHeight;if(!w||!h)return;
 const {tracks:colors,light}=StudioSkin.signals();
 all('#names .ink').forEach((el,i)=>el.style.backgroundColor=colors[i]);
 const scale=Math.max(2,window.devicePixelRatio);c.width=w*scale;c.height=h*scale;let ctx=c.getContext('2d');ctx.scale(scale,scale);
 const p=data[which].peaks,H=h/3,d=st.duration;let ruler='',unit=d/Math.min(10,Math.max(3,Math.floor(w/85)));
 unit=[.5,1,2,2.5,3,5,10,15,20,30].find(t=>t>=unit)||30;
 for(let t=0;t<d-.1;t+=unit){let x=w*t/d;if(x>w-27)break;ruler+='<span style="left:'+x+'px">'+format(t).slice(0,t%1?7:5)+'</span>'}
 $('ruler').innerHTML=ruler;
 p.forEach((v,i)=>{
  let y=H*(i+.5);ctx.fillStyle=colors[i]+'1d';ctx.beginPath();ctx.roundRect(0,i*H+1,w,H-2,2);ctx.fill();ctx.fillStyle=colors[i]+'70';ctx.fillRect(0,y,w,.6);
  ctx.fillStyle=colors[i];
  for(let x=0;x<w;x+=1.95){let j=Math.floor(x/w*v.length),q=v[j];if(q<1)continue;let a=Math.max(1,q*.0042*H);ctx.fillRect(x,y-a,1.45,2*a)}
 });
 for(const [a,b,g] of data[which].state.automation||[]){ctx.fillStyle=g>0?colors[0]:colors[2];ctx.fillRect(a/d*w,2,(b-a)/d*w,2)}
 const at=t=>Math.round(t/d*w*scale)/scale;
 ctx.fillStyle=light+'85';for(const t of data[which].shots){if(t<=0)continue;ctx.fillRect(at(t),1,1,h-2)}
 for(const e of lab?.report?.emphasis||[]){ctx.fillStyle=colors[1];ctx.fillRect(at(e),0,2,9)}
 strip();region();updateClock()
}
function region(){
 $('region').style.left=st.start/st.duration*100+'%';$('region').style.width=(st.end-st.start)/st.duration*100+'%';$('in').value=+st.start.toFixed(2);$('out').value=+st.end.toFixed(2);
}
function range(a,b){if(!st)return;st.start=clamp(+a,0,st.duration-.25);st.end=clamp(+b,st.start+.25,st.duration);region();const u=$('slift');if(u){u.value=valueAt(st);txt('vallift',u.value+' dB');delete draftMix.lift}}
let anchor=null;
function moment(e){let r=$('editor').getBoundingClientRect();let v=clamp((e.clientX-r.left)/r.width,0,1)*st.duration;if(snapping){const t=[...data.B.shots,...(st.markers||[]),st.duration].find(x=>Math.abs(x-v)<Math.max(.14,st.duration*10/r.width));if(t!=null)return t}return Math.round(v*10)/10}
$('editor').onpointerdown=e=>{if(!st||busy||e.target.closest('button'))return;anchor=moment(e);$('editor').setPointerCapture(e.pointerId)};
$('editor').onpointermove=e=>{if(anchor==null)return;let b=moment(e);if(Math.abs(anchor-b)>=.25)range(Math.min(anchor,b),Math.max(anchor,b))};
$('editor').onpointerup=e=>{if(anchor==null)return;let b=moment(e);if(Math.abs(anchor-b)<.25){seek(b);if(e.target.id==='editor'&&e.clientY>=$('frames').getBoundingClientRect().top&&e.clientY<=$('frames').getBoundingClientRect().bottom&&data.project.video){onDeck=false;displayView()}}else seek(st.start);anchor=null;remember()};
$('editor').onpointercancel=()=>anchor=null;
for(const i of ['in','out'])$(i).onchange=()=>range($('in').value,$('out').value);
new ResizeObserver(draw).observe($('editor'));
function tab(v){all('[data-tab]').forEach(b=>{b.classList.toggle('current',b.dataset.tab===v);$(b.dataset.tab).hidden=b.dataset.tab!==v});if(v==='ai'&&st){research();if(lab)all('[data-take]').forEach(b=>b.classList.toggle('activeIcon',+b.dataset.take===data.C?.id))}}
all('[data-tab]').forEach(b=>b.onclick=()=>tab(b.dataset.tab));
function valueAt(n){return n.automation?.findLast(x=>x[0]<=n.start&&x[1]>=n.end)?.[2]||0}
function mark(n,g){
 const zones=[];
 for(const [a,b,v] of n.automation||[]){
  if(a>=n.end||b<=n.start)zones.push([a,b,v]);
  else{if(a<n.start)zones.push([a,n.start,v]);if(b>n.end)zones.push([n.end,b,v])}
 }
 if(g)zones.push([n.start,n.end,g]);n.automation=zones.sort((x,y)=>x[0]-y[0]);n.lift=g;
}
function sliders(){
 const spec=[['gain','Música',-24,8,' dB'],['voiceGain','Voz',-24,8,' dB'],['fxGain','Efectos',-24,8,' dB'],['duck','Bajo la voz',0,24,' dB'],['lift','Selección',-18,8,' dB'],['fadeIn','Entrada',0,5,' s'],['fadeOut','Salida',0,5,' s'],['warmth','Calidez',0,100,' %'],['width','Estéreo',0,100,' %']];
 const current=k=>draftMix[k]??(k==='lift'?valueAt(st):st[k]||0);
 $('sliders').innerHTML=spec.map(([k,n,min,max,u])=>'<label>'+n+'<input id="s'+k+'" type="range" min="'+min+'" step="'+(k.startsWith('fade')?.1:1)+'" max="'+max+'" value="'+current(k)+'"><b id="val'+k+'">'+current(k)+u+'</b></label>').join('');
 spec.forEach(([k,n,min,max,u])=>$('s'+k).oninput=e=>{draftMix[k]=+e.target.value;txt('val'+k,e.target.value+u)});
 click('applyMix',()=>{let next={...copy(st),...draftMix};if('lift' in draftMix)mark(next,draftMix.lift);edit(next,'Mezcla aplicada')})
}
function accents(report){
 if(!report.emphasis?.length)return '';
 return '<div class="chips">'+report.emphasis.map(x=>'<button data-mark="'+x+'" title="Seleccionar acento visual">'+icon('locate-fixed')+Number(x).toFixed(1)+' s</button>').join('')+'</div>';
}
function research(){
 const r=$('research'),p=data.project;
 if(LiveJepa.panel())return;
 $('analyze').hidden=!!lab;
 if(!lab){
  const n=Object.keys(p.trackNames||{}).length,canPreview=StudioWeb.compatible(st);
  const own=st.engine==='track';
  const explain=n>1?'Compara '+n+' canciones'+(n===2?' y una variación sintetizada':'')+' sobre el montaje.':
   (own?'Compara tu música':'Compara la música de B')+' con dos variaciones de la selección. Se analiza la pieza entera.';
  r.innerHTML='<div class="jeTag">'+icon('cpu')+' Inferencia en este navegador</div><b>'+(p.video?'V-JEPA 2 + Audio-JEPA':'Audio-JEPA')+'</b>'+
   '<p>'+explain+'</p><p>Primera descarga · '+(p.video?'1,56 GB con vídeo o 342 MB solo música':'342 MB para música')+'. Tus archivos se quedan aquí.</p>'+
   (canPreview?'<button class="outline" id="catalogDemo">'+icon('history')+'Escuchar análisis precalculado</button>':'');
  if(canPreview)click('catalogDemo',()=>job('Abriendo ejemplo precalculado',async()=>{
   lab=await post('lab',st);research();take(lab.report.best,false);note('Análisis previo del estudio de escritorio.')
  }));
  icons();return
 }
 const t=lab.report,hi=Math.max(...t.scores),tie=hi-[...t.scores].sort((a,b)=>b-a)[1]<.002;
 const names=lab.names||['Actual','Ascendente','Íntima'];
 const stamp=t.live?'En este navegador · '+t.windows+' ventanas · '+t.seconds.wall.toFixed(1)+' s':'Precalculado en escritorio · '+t.seconds.total.toFixed(1)+' s';
 r.innerHTML='<div class="row jeSummary"><b>'+(tie?'Resultado muy ajustado':'Mayor afinidad · Toma '+(t.best+1))+'</b><button id="jeReport" class="plain">Informe</button></div>'+
  '<p>'+stamp+'</p>'+t.scores.map((s,i)=>'<button data-take="'+i+'" class="outline" title="'+esc(names[i])+'">'+icon('headphones')+'<span class="jeName">'+(i+1)+' · '+esc(names[i])+'</span><span class="mono">'+s.toFixed(4)+'</span></button>').join('')+
  accents(t)+'<p class="jeListen">Afinidad experimental. Decide por oído.</p><div class="row jeActions"><button id="jeAgain" class="outline" title="Volver a analizar">'+icon('rotate-cw')+'Repetir</button><button id="commitTake" class="outline">Aplicar toma C</button></div>';
 all('[data-take]').forEach(b=>b.onclick=()=>take(+b.dataset.take,true));
 all('[data-mark]').forEach(b=>b.onclick=()=>{let time=+b.dataset.mark;pause();range(Math.max(0,time-1.25),Math.min(st.duration,time+1.25));seek(time);Ritmo.propose(time)});
 click('jeReport',()=>{
  modal('Informe JEPA','<b>'+esc(t.method)+'</b><p>'+stamp+'</p>'+
   '<p>'+esc(t.live?t.input:'Análisis previo de los instrumentos originales de la demo de 30 segundos.')+'.</p>'+
   (t.live?'<p>'+t.layers.audio+' capas de audio · '+t.layers.video+' capas de vídeo · '+t.video_windows*8+' fotogramas. Región comparada de '+t.region[0].toFixed(2)+' a '+t.region[1].toFixed(2)+' s.</p>':'')+
   (t.live?'<p>Ventanas nuevas · '+t.encoded.a+' de audio y '+t.encoded.v+' de vídeo. Reutilizadas en esta pestaña · '+(t.reused.a+t.reused.v)+'.</p>':'')+
   '<table><tr><th>Toma</th><th>Afinidad</th>'+(t.video_windows&&t.live?'<th>Solo audio</th>':'')+'</tr>'+names.map((name,i)=>'<tr><td>'+esc(name)+'</td><td>'+t.scores[i].toFixed(5)+'</td>'+(t.video_windows&&t.live?'<td>'+t.audio_only_scores[i].toFixed(5)+'</td>':'')+'</tr>').join('')+'</table>'+
   '<p>La puntuación estima la continuidad del sonido y, con vídeo, su relación con la imagen. El predictor se ajustó con secuencias sintéticas. La cifra no mide calidad artística.</p><button class="primary" id="saveReport">Descargar informe JSON</button>');
  click('saveReport',()=>{let u=URL.createObjectURL(new Blob([JSON.stringify({...t,labels:names},null,2)],{type:'application/json'}));download(u,'musicgenia-jepa.json');setTimeout(()=>URL.revokeObjectURL(u),60000)})
 });
 click('jeAgain',LiveJepa.setup);
 click('commitTake',()=>{
  const i=lab.versions.findIndex(v=>v.id===data.C?.id);
  if(i<0){return note('Elige una toma para escucharla antes de aplicarla.')}if(i===0){select('B');return note('La toma actual ya coincide con B.')}
  edit(copy(lab.versions[i].state),'Toma incorporada a la mezcla')
 });
 icons()
}
function take(i,hear){
 if(players.C){players.C.onended=null;players.C.pause();players.C.removeAttribute('src');players.C.load()}
 data.C=lab.versions[i];players.C=player(data.C.url);$('pickC').hidden=false;select('C');
 if(hear){pause();seek(Math.max(0,(lab.start??data.C.state.start)-.8));play()}
 all('[data-take]').forEach(b=>b.classList.toggle('activeIcon',+b.dataset.take===i))
}
click('analyze',LiveJepa.setup);
function direct(s){
 let a=[];
 if(/deshaz|deshacer|anterior|vuelve atras/.test(s))return ['undo'];
 if(/restaur|reinici|empezar de nuevo/.test(s))return ['reset'];
 if(/15\s*(?:seg|s\b)|quince|recorta|acorta|mas cort|mitad/.test(s))a.push('short');
 if(/30\s*(?:seg|s\b)|treinta|duracion original/.test(s))a.push('long');
 if(/(otra|segunda|cambia|alarga).{0,14}(voz|toma|eslogan|locucion)/.test(s))a.push('alternate');
 if(/voz|locucion|ent[i]?end|dialog|clara|narra|palabras/.test(s)&&!a.includes('alternate'))a.push('voice');
 if(/(otro|cambia|rehaz|distint|modifica|tens|potente|drama|nuevo|recomp).{0,24}(final|remate|cierre|ultim|desenlace)|(?:final|cierre|desenlace).{0,15}(?:tens|distint|potente|nuevo)/.test(s))a.push('final');
 if(/crezc|crecer|crece|mas (?:fuert|intens|ritmo|accion|energ|vida|poten)|acelera|realza|impulso|enfasis|sub[ei]/.test(s))a.push(/toda|global|general/.test(s)?'louder':'rise');
 if(/menos (?:ritmo|energ|intens|poten|fuer)|suave|intim|tranquil|baja|reduc|atenua/.test(s))a.push(/toda|global|volumen|general/.test(s)?'quieter':'soft');
 if(!a.length&&/recomp|rehaz|cambia|otra version|varia/.test(s)&&/tramo|zona|selecci|compas|musica|arregl/.test(s))a.push('section');
 return a;
}
function commands(actions,s,smart=false){
 if(!actions.length||actions.includes('unknown')){txt('reply','Prueba «Baja 3 dB del segundo 4 al 9», «Cambia el final» o «Dale espacio a la voz».');return}
 if(actions.includes('undo'))return undo();if(actions.includes('reset'))return reset();
 let n=copy(st),msg=[];
 const digits=s.match(/(?:del?|desde|entre)\s*(?:el\s*)?(?:segundo\s*)?(\d+(?:[.,]\d+)?)\s*(?:s|segundos)?\s*(?:al?|hasta|y|–|-)\s*(?:el\s*)?(?:segundo\s*)?(\d+(?:[.,]\d+)?)/);
 const gain=clamp(parseFloat(s.match(/(\d+(?:[.,]\d+)?)\s*db/)?.[1]?.replace(',','.'))||3,1,18);
 if(actions.includes('short')||actions.includes('long')){
  let d=actions.includes('short')?Math.min(data.project.duration,15):data.project.duration;
  if(n.duration!==d){resizeCut(n,d);msg.push('Versión de '+d+' s')}
 }
 if(digits){actions=actions.map(a=>a==='quieter'?'soft':a==='louder'?'rise':a);n.start=clamp(+digits[1].replace(',','.'),0,n.duration-.25);n.end=clamp(+digits[2].replace(',','.'),n.start+.25,n.duration)}
 else if(/apare|acelera|coche|salto|caida/.test(s)){let center=st.key==='car'?Math.min(n.duration-1,2.4):lab?.report?.emphasis?.[0]??n.duration*.42;n.start=Math.max(0,+(center-1.6).toFixed(1));n.end=Math.min(n.duration,+(center+1.6).toFixed(1))}
 for(let a of actions){
  if(a==='alternate'){
   if(st.key!=='radio'){note('La segunda toma está disponible en Café Bruma.');continue}
   n.alt=!n.alt;msg.push(n.alt?'Segunda locución':'Primera locución')
  }
  if(a==='voice'){n.duck=clamp(n.duck+4,0,24);n.voiceOff=false;msg.push('Música bajo voz −'+n.duck+' dB')}
  if(a==='rise'||a==='soft'){
   mark(n,clamp((valueAt(n)||0)+(a==='rise'?gain:-gain),-18,8));
   msg.push((n.lift>0?'+':'')+n.lift+' dB entre '+n.start+' y '+n.end+' s')
  }
  if(a==='quieter'||a==='louder'){n.gain=clamp(n.gain+(a==='louder'?gain:-gain),-24,8);msg.push('Música a '+n.gain+' dB')}
  if(a==='section'||a==='final'){
   let begin=a==='section'?n.start:Math.max(0,n.duration-(/compas/.test(s)?2:Math.min(7,n.duration*.34))),end=a==='section'?n.end:n.duration;
   let idx=/intim|suave|tranquil/.test(s)?2:/poten|percusi|tens/.test(s)?3:n.edits.length%3+1;
   n.edits.push([begin,end,idx]);n.start=begin;n.end=end;msg.push('Nuevo arreglo de '+begin.toFixed(1)+' a '+end.toFixed(1)+' s')
  }
 }
 if(msg.length)return edit(n,(smart?'Granite · ':'')+msg.join(' · '));
 txt('reply','No he aplicado cambios. Comprueba la duración o prueba otra instrucción.')
}
$('chat').onsubmit=async e=>{
 e.preventDefault();if(!st||busy||$('send').disabled)return;let input=$('prompt').value.trim();if(!input)return;let s=input.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
 $('prompt').value='';
 if(window.Directors?.active()){
  const source=st;
  $('send').disabled=true;
  try{
   const change=await Directors.interpret(input,{width:st.width,warmth:st.warmth,gain:st.gain,voiceGain:st.voiceGain,fxGain:st.fxGain,duck:st.duck,tempo:st.tempo||knobsState.tempo||defaultsBPM[st.styleOverride||st.style],energy:st.energy,swing:st.swing,fadeIn:st.fadeIn,fadeOut:st.fadeOut,style:st.styleOverride||st.style});
   if(source!==st||busy){note('Ha cambiado el montaje. Vuelve a enviar tu petición.');return}
   if($('dialog').open){note('Vuelve a enviar tu petición al cerrar el diálogo.');return}
   if(change!==null){
    if(Object.keys(change).length)Ritmo.review(change);
    return
   }
   note('Se usará el intérprete de órdenes rápidas.')
  }catch{note('Modelo no disponible. Se usarán las órdenes rápidas.')}
  finally{$('send').disabled=false}
 }
 if(!Ritmo.order(s))commands(direct(s),s)
};
$('prompt').onkeydown=e=>{if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();$('chat').requestSubmit()}};
click('model',()=>modal('Órdenes rápidas','<p>El modo inmediato usa reglas en español. Los modelos opcionales interpretan peticiones de mezcla en este dispositivo. Escribe una orden o combina varias.</p><p>«Haz una versión de 15 segundos y aclara la voz».<br>«Baja 3 dB del segundo 4 al 9».<br>«Haz un final más tenso».<br>«Recompón la selección».</p><p>También puedes escribir «Golpe en 6,5 s», «Adelanta 3 fotogramas» o «Subida aquí».</p>'));
function modal(title,html){if(busy)return;toggleShelf(false);txt('dialogtitle',title);$('content').innerHTML=html;icons();$('dialog').showModal()}
function importDialog(){
 if(busy)return;pause();
 modal('Importar material','<button id="resumeFile" class="outline">'+icon('folder-open')+'Abrir proyecto .ritmo</button><form id="upload"><p>Elige archivos o suéltalos en la ventana. Admite piezas de 5 a 60 s. Tus archivos se procesan aquí. Máximo de 150 MB por archivo de audio.</p>'+
 '<label>Vídeo o audio principal<input type="file" name="source" accept="audio/*,video/*"></label>'+
 '<label>Tratamiento del audio principal<select name="mode"><option value="clean">Conservar voz y ambiente</option><option value="music">Analizar como música</option><option value="stems">Ignorar y usar pistas separadas</option></select></label>'+
 '<label>Música para el montaje · opcional<input type="file" name="track" accept="audio/*"></label>'+
 '<details><summary>Comparar más canciones con JEPA</summary><p>Usa canciones de la misma duración que el vídeo. En Secuencia puedes extender una canción corta para evitar silencios.</p>'+
 ['track2','track3'].map((k,i)=>'<label>Alternativa '+(i+1)+'<input type="file" name="'+k+'" accept="audio/*"></label>').join('')+'</details>'+
 '<details><summary>Locución y efectos por separado</summary>'+['voice','fx'].map((k,i)=>'<label>'+['Locución','Efectos'][i]+'<input type="file" name="'+k+'" accept="audio/*"></label>').join('')+'</details>'+
 '<label>Carácter de la composición<select name="style">'+Object.keys(genres).map(k=>'<option value="'+k+'">'+genres[k]+'</option>').join('')+'</select></label>'+
 '<button class="primary">Abrir en el estudio</button></form>');
 click('resumeFile',ProjectFile.pick);
 const formInputs=$('upload').elements;
 formInputs.source.onchange=()=>{
  const f=formInputs.source.files[0];
  formInputs.mode.value=f?.type.startsWith('audio/')?(formInputs.track.files.length?'stems':'music'):'clean'
 };
 formInputs.track.onchange=()=>{if(formInputs.track.files.length&&formInputs.mode.value==='music')formInputs.mode.value='stems'};
 $('upload').onsubmit=async e=>{e.preventDefault();let form=new FormData(e.target);
 if(form.get('mode')==='music'&&form.get('track')?.size){formInputs.mode.setCustomValidity('Para analizar la música integrada, quita la pista musical externa.');formInputs.mode.reportValidity();formInputs.mode.setCustomValidity('');return}
 if(![...form.values()].some(f=>f.size>0)){e.target.querySelector('input').click();return}
 let p=await job('Importando y analizando el material',()=>post('upload',form));
 if(p){library.unshift(p);projects();await loadProject(p.key);if(st?.key===p.key){Ritmo.mode(p.video?'seq':'keys');if(p.shortMusic)note('Para cubrir el vídeo con la canción, abre Extender.');else if(p.noVoice)note('No se pudo leer el audio principal. Se conservará solo la imagen.')}}
 }
}
function engineDialog(){
 modal('Motor musical','<p>Elige una toma del proyecto o compón otra en tu navegador. Cambiar de motor reinicia los arreglos de todos los tramos de esta duración.</p>'+
 (titles[st.key]?'<button class="outline" id="fast">'+icon('music-2')+'Restaurar composición de estudio</button>':'')+
 (data.sample?'<button class="outline" id="sample">'+icon('headphones')+'Escuchar ACE-Step · Vértice</button>':'')+
 (data.project.track?'<button class="outline" id="useTrack">'+icon('disc')+'Usar música importada</button>':'')+
 '<button class="primary" id="generate">'+icon('sparkles')+'Componer otra pista</button>'+
 '<p>La síntesis musical del navegador usa ritmo, armonía y timbres programados. La toma de ACE-Step se generó previamente en el estudio de escritorio.</p>');
 const change=(e,t,seed=51)=>edit({...st,engine:e,trackKey:'track',seed,songStart:0,energy:65,styleOverride:'',tempo:0,texture:'original',swing:0,edits:[],musicOff:false,solo:''},t);
 if($('fast'))click('fast',()=>change('score','Composición restaurada'));
 if($('sample'))click('sample',async()=>{await change('ace','Toma de ACE-Step cargada');seek(0);play()});
 if($('useTrack'))click('useTrack',()=>change('track','Pista importada cargada'));
 click('generate',async()=>{await change('score','Composición nueva',100+Math.floor(Math.random()*90000));seek(0);play()})
}
function download(url,name){let link=document.createElement('a');link.href=url;link.download=name;document.body.append(link);link.click();link.remove()}
function exportDialog(){
 if(!st||busy)return;
 pause();
 const p=data.project,m=data[which],n=p.title.replace(/[^A-Za-z0-9À-ÿ_-]/g,'_')+'-'+which+'-'+st.duration+'s';
 const caption=m.state.caption;
 const tracksOn=[st.solo?'Escucha individual activada':'',m.stats.lufs<=-75?'La mezcla está en silencio':''].filter(Boolean);
 const ratio=p.video?$('ratio').textContent:'';
 const cut=caption?.subtitles?.items?.length||0;
 modal('Exportar '+({A:'original',B:'montaje',C:'toma JEPA'})[which],'<div class="fileSummary">'+icon(p.video?'clapperboard':'headphones')+
  '<div><b>'+esc(p.title)+'</b><p>'+[st.duration+' s',ratio,m.stats.lufs+' LUFS','48 kHz',cut?cut+' subtítulos':''].filter(Boolean).join(' · ')+'</p></div></div>'+
  (tracksOn.length?'<p class="trackCaution">'+tracksOn.join(' · ')+'</p>':'')+
  (p.video?'<button data-file="video" class="primary">'+icon('film')+'Exportar vídeo</button>':'')+
  '<button id="exportClips" class="outline">'+icon('clapperboard')+(p.video?'Crear un clip para redes':'Crear vídeo a partir del audio')+'</button>'+
  '<button data-file="audio" class="outline">'+icon('audio-lines')+'Mezcla WAV · 16 bits</button><button data-file="stems" class="outline">'+icon('layers')+'Pistas WAV y datos de montaje · ZIP</button>'+
  '<button id="exportProject" class="outline">'+icon('save')+'Guardar proyecto editable · .ritmo</button>'+
  (p.key==='azotea'?'<p>Ejemplo de uso creativo · <a href="media/ritmo-credits.md" download>Créditos del vídeo y la música</a>.</p>':'')+
  (p.mode==='demo'?'<p>Maqueta con voz sintética. Conserva los <a href="media/credits.md" download>créditos del material</a>.</p>':'')+
  (p.video?'<p>El editor intentará crear un MP4 a 25 fps. Si tu navegador no lo admite, grabará en tiempo real en MP4 o WebM. Mantén la pestaña visible hasta terminar.</p>':''));
 click('exportClips',()=>{$('dialog').close();window.Clips.open()});
 click('exportProject',ProjectFile.confirmSave);
 all('[data-file]').forEach(b=>b.onclick=async()=>{
  const kind=b.dataset.file;
  if(kind==='audio'){download(m.url,n+'.wav');$('dialog').close();return}
  const controller=new AbortController(),cancel=$('cancelMovie'),progress=$('encodingBar');
  const blob=await job(kind==='video'?'Preparando vídeo':'Preparando pistas',async()=>{
   if(kind==='stems')return StudioWeb.zip(m);
   try{
    cancel.hidden=progress.hidden=false;progress.value=0;
    cancel.onclick=e=>{e.stopPropagation();controller.abort();cancel.disabled=true;txt('operation','Cancelando…')};
    const sound=await (await fetch(m.url)).blob();
    const update=(x,mode)=>{
     if(controller.signal.aborted)return;
     progress.value=x;
     txt('operation',(mode==='realtime'?'Grabando en tiempo real':'Creando MP4')+' · '+Math.round(x*100)+' %')
    };
    return await makeMovie(m.video,p.duration,st.duration,sound,update,caption,controller.signal);
   }catch(e){if(!controller.signal.aborted)throw e;note('Exportación cancelada. El montaje sigue abierto.')}
   finally{cancel.hidden=progress.hidden=true;cancel.disabled=false;cancel.onclick=null}
  });
  if(blob&&!controller.signal.aborted){
   const u=URL.createObjectURL(blob);
   download(u,n+(kind==='stems'?'.zip':blob.type.includes('mp4')?'.mp4':'.webm'));
   setTimeout(()=>URL.revokeObjectURL(u),60000);
   note(kind==='stems'?'ZIP preparado':blob.exportMode==='webcodecs'?'MP4 exportado · 25 fps · 48 kHz':'Vídeo exportado en tiempo real. Comprueba el final.')
  }
 })
}
function compareDialog(){
 let vs=Object.keys(players);
 let metrics='<table><tr><th>Indicador</th>'+vs.map(k=>'<th>'+k+'</th>').join('')+'</tr>'+[['lufs','LUFS integrados'],['gap','Voz sobre música · dB'],['peak','Pico · dBFS']].map(([key,title])=>'<tr><td>'+title+'</td>'+vs.map(k=>'<td>'+(data[k].stats[key]??'—')+'</td>').join('')+'</tr>').join('')+'</table>';
 modal('Comparar versiones','<p>A usa un recorte con fundido y reducción fija de hasta 4 dB bajo la voz. B es la edición del estudio.'+(vs.length===3?' C es la toma elegida en JEPA.':' Activa JEPA para añadir C.')+'</p>'+metrics+'<p>El monitor iguala sonoridad. Los archivos conservan sus niveles. El margen de voz estima la diferencia de energía durante la locución.</p><button id="blind" class="primary">'+icon('headphones')+'Escucha a ciegas</button><p>Tiempo de sesión '+Math.round((Date.now()-started)/1000)+' s · Espera de procesos '+Math.round(waited/1000)+' s</p>');
 click('blind',()=>{
  let mix=vs.slice();for(let i=mix.length-1;i>0;i--){let j=Math.floor(Math.random()*(i+1));[mix[i],mix[j]]=[mix[j],mix[i]]}
  let initial=now>st.duration-1?0:now;pause();txt('dialogtitle','Escucha a ciegas');$('content').innerHTML='<p>Las tomas empiezan en '+format(initial)+' y suenan a igual sonoridad. El orden cambia en cada prueba.</p><div class="pair">'+mix.map((k,i)=>'<button data-blind="'+i+'" class="outline">'+icon('play')+'Toma '+(i+1)+'</button>').join('')+'</div><button class="plain" id="stopblind">Pausar</button><button id="reveal" class="primary">Revelar el orden</button><p id="revealText"></p>';icons();
  all('[data-blind]').forEach(b=>b.onclick=()=>{pause();select(mix[+b.dataset.blind]);seek(initial);play()});
  click('stopblind',pause);click('reveal',()=>txt('revealText',mix.map((k,i)=>'Toma '+(i+1)+' = '+k).join('     ·     ')));
 })
}
function help(){
 modal('Guía rápida','<p><b>Diseño.</b> Pulsa el logotipo para cambiar entre Ritmo y Onda 98. Se conservan el montaje y el punto de escucha.</p><p><b>Secuencia.</b> Elige el instante en la regla superior de la onda. Arrastra la onda para mover el sonido en pasos de 40 ms o pulsa Al pulso para acercar el golpe más próximo. Aplicar sale del bucle. Sincronizar busca el ajuste que mejor acerca los golpes a todos los cortes. En Fragmento puedes elegir dónde empieza la canción o extenderla si se queda corta.</p><p><b>Teclas.</b> Marca un golpe, una subida, una pausa musical o el cierre con las teclas 1 a 4. A, B y C junto a la carátula cambian la canción. En Secuencia, usa Formato para el rótulo y el encuadre. En Subtítulos puedes escribir, abrir un SRT o VTT o transcribir la voz.</p><p><b>Clips.</b> Elige el momento, cambia el formato y descarga el vídeo o la portada. Vinilo y Órbita funcionan también con una canción sin imágenes. Si estás escuchando B, el proyecto conserva el diseño.</p><p><b>Estudio.</b> Aquí A es la referencia, B es el montaje y C la propuesta de JEPA.</p><p><b>1. Escucha.</b> Elige un proyecto o importa material. Pulsa espacio para reproducir. Arrastra el vinilo para buscar un instante o pulsa Vídeo para revisar el montaje. Alterna A y B a igual sonoridad.</p><p><b>2. Dirige.</b> Arrastra sobre las ondas para seleccionar una zona. Pulsa el icono de repetición y prueba «Sube 3 dB del segundo 4 al 9». Recomponer sustituye solo el tramo. Ctrl + Z deshace.</p><p><b>3. Compón.</b> Elige el estilo y la textura. Arrastra los mandos arriba o abajo y pulsa Componer. Guarda tu versión en Tomas.</p><p><b>4. Prueba los modelos.</b> En Vértice puedes elegir una toma ya generada con ACE-Step. JEPA analiza tus archivos con modelos descargados en el navegador. Si solo quieres probar la escucha, elige el análisis precalculado de una demo original de 30 s. La composición en vivo usa síntesis musical.</p><p><b>5. Entrega.</b> Exporta la versión que escuchas. Para seguir editando otro día, pulsa Ctrl o Cmd + S y guarda un .ritmo. Incluye los archivos importados completos. Ábrelo con Ctrl o Cmd + O. Las voces de ejemplo son sintéticas y el predictor es experimental. <a href="media/credits.md" download>Créditos</a>.</p><button class="primary" id="got">Entendido</button>');click('got',()=>$('dialog').close())
}
click('prev',()=>seek(0));click('play',()=>active?pause():play());click('monitor',()=>active?pause():play());click('loop',()=>{looping=!looping;$('loop').classList.toggle('activeIcon',looping);if(looping)seek(st.start)});
click('full',async()=>{try{if(document.fullscreenElement)await document.exitFullscreen();else await $('monitor').requestFullscreen()}catch{note('Este navegador no permite ampliar el monitor.')}});
click('volume',()=>{muted=!muted;volume();$('volume').innerHTML=icon(muted?'volume-x':'volume-2');icons()});$('master').oninput=volume;
for(const k of 'ABC')click('pick'+k,()=>{if(!busy)select(k)});
click('undo',undo);click('rework',()=>commands(['section'],''));click('resetMix',()=>edit({...st,gain:0,voiceGain:0,fxGain:0,fadeIn:0,fadeOut:0,warmth:50,width:50,lift:0,duck:11,automation:[],solo:'',musicOff:false,voiceOff:false,fxOff:false},'Mezcla restaurada'));click('openEngine',engineDialog);click('import',importDialog);click('export',exportDialog);click('compare',compareDialog);click('help',help);click('close',()=>$('dialog').close());
document.addEventListener('keydown',e=>{if($('dialog').open||$('intro').open||busy||!st||e.target.matches('input,textarea,select'))return;
 if(e.target.id==='precision'&&e.key.startsWith('Arrow'))return;
 if(e.code==='Space'){e.preventDefault();active?pause():play()}else if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='z'){e.preventDefault();e.shiftKey?redo():undo()}else if(e.ctrlKey&&e.key==='y'){e.preventDefault();redo()}else if(e.key.toLowerCase()==='m'){e.preventDefault();addMarker()}else if(e.key==='ArrowRight'||e.key==='ArrowLeft'){e.preventDefault();pause();seek(now+(e.key==='ArrowRight'?1:-1)*(e.shiftKey?.04:1))}
});
