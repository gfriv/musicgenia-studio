'use strict';
const $=id=>document.getElementById(id), all=s=>[...document.querySelectorAll(s)], icon=n=>'<i data-lucide="'+n+'"></i>', icons=()=>lucide.createIcons(), click=(id,fn)=>$(id).onclick=fn, txt=(id,v)=>$(id).textContent=v, esc=x=>String(x).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;'), clamp=(v,l,h)=>Math.max(l,Math.min(v,h)), copy=x=>JSON.parse(JSON.stringify(x));
const titles={car:'Vértice',travel:'Extremadura',sport:'Impulso',radio:'Café Bruma',trailer:'El umbral'},genres={car:'Automoción',travel:'Turismo',sport:'Deporte',radio:'Radio',trailer:'Tráiler'}, colors=['#c5ee81','#79c7f5','#c6a0fa'], tracks=['music','voice','fx'], labels=['Música','Voz','Efectos'], video=$('film');
const getStore=(k,d)=>{try{return JSON.parse(localStorage.getItem('MG-'+k))||d}catch{return d}}, store=(k,v)=>{try{localStorage.setItem('MG-'+k,JSON.stringify(v))}catch{}};
let library=Object.keys(titles).map(key=>({key,title:titles[key],style:key,duration:30,mode:'demo',video:key!=='radio'})).concat(getStore('library',[]));
let session={}, history=[], st, data, lab, which='B', audio, players={}, active=false,busy=false,now=0,looping=false,muted=false,granite=false,toastTimer,waiting=0,started=Date.now(),waited=0,lastTime=0;
function note(msg){txt('toast',msg);$('toast').hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').hidden=true,5400)}
async function post(name,obj){
 const file=obj instanceof FormData;
 const r=await fetch('/api/'+name,{method:'POST',headers:{'X-Studio':'local',...(file?{}:{'Content-Type':'application/json'})},body:file?obj:JSON.stringify(obj)});
 const v=await r.json();if(!r.ok)throw Error(v.error||'Ha fallado la operación.');return v
}
async function job(label,fn){
 if(busy)return;busy=true;pause();$('busy').hidden=false;txt('operation',label);txt('elapsed','En este equipo');$('dialog').close();
 const begin=Date.now(), timer=setInterval(()=>txt('elapsed','En este equipo · '+Math.floor((Date.now()-begin)/1000)+' s'),500);
 try{return await fn()}catch(e){note(e.message);console.warn(e.message)}finally{waited+=Date.now()-begin;clearInterval(timer);busy=false;$('busy').hidden=true;if(st)showStats()}
}
function projects(){
 $('projects').innerHTML=library.map(p=>'<button data-proj="'+p.key+'" class="'+(p.key===(st?.key||'car')?'active':'')+'">'+(p.video?'<img alt="" class="thumb" src="'+(p.mode==='demo'?'/media/'+p.key+'.jpg':'/data/'+p.key+'/thumb.jpg')+'">':'<div class="thumb soundthumb"></div>')+'<div class="projectText"><b>'+esc(p.title)+'</b><span>'+genres[p.style]+' · '+p.duration+' s</span></div></button>').join('');
 txt('count',String(library.length).padStart(2,'0'));all('[data-proj]').forEach(b=>b.onclick=()=>loadProject(b.dataset.proj))
}
function snapshot(){return {st:copy(st),history:history.slice(-15)}}
function remember(){session[st.key]=snapshot();store(st.key,session[st.key])}
async function loadProject(key){
 if(busy)return;
 let prev=session[key]||getStore(key,{});started=Date.now();waited=0;
 await job('Preparando pistas',async()=>{let r=await post('render',prev.st||{key}); history=prev.history||[];now=0;looping=false;$('loop').classList.remove('activeIcon');setState(r,true);tab('direct');
 txt('reply',r.project.separated?'MRX ha separado el audio. Revisa voz y efectos en Exportar.':r.project.mode!=='demo'?'Material local preparado. '+(r.project.original>60?'Trabajas con los primeros 60 segundos.':'Selecciona un tramo para recomponer.'):hints[key]);});
}
const hints={car:'Prueba «Versión de 15 s» y compara cómo termina el motivo de marca.',travel:'Selecciona el paso a la ciudad en la línea de tiempo y cambia la intensidad.',radio:'Cambia la toma del eslogan y escucha cómo se adapta la música bajo la voz.',sport:'Marca el tramo de la caída y haz que la música crezca justo ahí.',trailer:'Cambia el desenlace sin tocar la música del comienzo.'}
function setState(r,isNew=false){
 data=r;st=copy(r.B.state);lab=null;
 const p=r.project;txt('title',p.title);txt('crumb',p.title);txt('genre',genres[p.style]);txt('audiotitle',p.title);txt('length',format(st.duration));$('undo').disabled=!history.length;
 const next=r.B.video||'';if(next!==video.getAttribute('src')){
  video.pause();if(next)video.src=next;else video.removeAttribute('src');video.load();
 }
 video.hidden=!next;$('radioArt').hidden=!!next;
 if(isNew||now===0){$('still').hidden=!next||p.mode!=='demo';$('still').style.backgroundImage=next&&p.mode==='demo'?'url(/media/'+p.key+'.jpg)':'none'}
 if(now>=st.duration-.04)now=0;
 players={};for(const k of ['A','B'])players[k]=player(data[k].url);
 $('pickC').hidden=true;projects();engine();chips();sliders();research();select('B');remember();icons();
}
function player(url){let a=new Audio(url);a.preload='auto';a.onended=()=>{if(a===audio){pause();seek(0)}};return a}
function showStats(){
 const v=data[which],s=v.stats;
 txt('stats',which+'   '+s.lufs.toFixed(1)+' LUFS   ·   '+s.peak.toFixed(1)+' dBFS'+(s.gap==null?'':'   ·   Voz '+(s.gap>0?'+':'')+s.gap.toFixed(1)+' dB'));
 txt('status',(v.video?v.shots.length+' tramos visuales':'Solo audio')+'   ·   '+(which==='A'?'Referencia con ajuste fijo':which==='C'?'Toma JEPA seleccionada':$('engineName').textContent)+'   ·   Espera acumulada '+(waited/1000).toFixed(1)+' s');
}
function engine(){txt('engineName',st.engine==='score'?'Composición rápida':st.engine==='track'?'Música importada':st.engine==='ace'?'ACE-Step · Vértice':'ACE-Step · Nueva toma')}
function chips(){
 let opts=[['timer',st.duration>15?'Versión de 15 s':'Duración original',st.duration>15?'short':'long'],['mic','Voz más clara','voice'],['trending-up','Más intensidad','rise'],['wand-sparkles','Otro final','final']];
 if(data.project.duration<=15)opts.shift();
 if(st.key==='radio')opts[3]=['audio-lines',st.alt?'Primera voz':'Segunda voz','alternate'];
 $('chips').innerHTML=opts.map(([i,l,v])=>'<button data-cmd="'+v+'">'+icon(i)+l+'</button>').join('');
 all('[data-cmd]').forEach(b=>b.onclick=()=>commands([b.dataset.cmd],''));
}
async function edit(next,msg,back=false){
 if(busy||!st)return;
 return job(next.edits?.length?'Montando la selección':'Preparando la mezcla',async()=>{
  let t=Date.now();let r=await post('render',next);if(back)history.pop();else history.push(copy(st));
  if(history.length>25)history.shift();if(st.duration!==r.B.state.duration){now=0;$('still').hidden=true}
  setState(r);txt('reply',msg+' · '+((Date.now()-t)/1000).toFixed(1)+' s');note(msg);
 })
}
function undo(){if(history.length)edit(copy(history.at(-1)),'Cambio deshecho',true)}
function reset(){edit({key:st.key},'Proyecto restaurado')}
function format(t){return String(Math.floor(t/60)).padStart(2,'0')+':'+String(Math.floor(t)%60).padStart(2,'0')+'.'+Math.floor((t-Math.floor(t))*10+1e-6)%10}
function volume(){
 if(!audio)return;const ref=Math.min(...Object.keys(players).map(k=>data[k].stats.lufs));
 audio.volume=clamp(Number($('master').value)/100*10**((ref-data[which].stats.lufs)/20),0,1);audio.muted=muted;
}
function select(k){
 if(!data||!players[k])return;
 const was=active;pause();which=k;audio=players[k];volume();seek(now,false);
 for(const l of 'ABC')$('pick'+l).classList.toggle('on',l===which);
 trackNames();showStats();draw();if(was)play();
}
function seek(t,uncover=true){
 if(!audio)return;now=clamp(t,0,st.duration);audio.currentTime=now;if(uncover)$('still').hidden=true;
 if(data[which].video)video.currentTime=now;updateClock();
}
function pause(){
 if(audio)audio.pause();video.pause();active=false;$('play').innerHTML=icon('play');icons()
}
async function play(){
 if(!audio||busy)return;
 if(now>st.duration-.04||looping&&(now<st.start||now>=st.end))seek(looping?st.start:0);
 $('still').hidden=true;active=true;$('play').innerHTML=icon('pause');icons();
 try{if(data[which].video){video.muted=true;video.currentTime=now;video.play().catch(()=>{})}await audio.play()}catch(e){if(e.name!=='AbortError'){pause();note('Pulsa reproducir de nuevo para iniciar el audio.')}}
}
function updateClock(){txt('at',format(now));$('head').style.left=100*now/st.duration+'%';if(!data[which].video)meter()}
function tick(){
 if(active&&audio){now=audio.currentTime;if(looping&&now>=st.end-.02)seek(st.start);if(data[which].video&&Math.abs(video.currentTime-now)>.12&&video.readyState>=2&&!video.seeking)video.currentTime=now;updateClock()}
 requestAnimationFrame(tick)
}
function meter(){const c=$('meter'),ctx=c.getContext('2d');ctx.clearRect(0,0,c.width,c.height);ctx.fillStyle='#ffdcaf';for(let i=0;i<60;i++){let h=2+data[which].peaks[0][(i+Math.floor(now*16))%700]*.58;ctx.fillRect(i*6,31-h/2,4,h)}}
function trackNames(){
 $('names').innerHTML='<span></span>'+tracks.map((k,i)=>'<div class="row"><span style="color:'+colors[i]+';display:flex">'+icon(['music-2','mic','audio-lines'][i])+'</span>'+labels[i]+'<span class="space"></span><button class="icon" title="'+(st[k+'Off']?'Activar ':'Silenciar ')+labels[i]+'" data-mute="'+k+'Off">'+icon(st[k+'Off']?'volume-x':'volume-2')+'</button></div>').join('');
 all('[data-mute]').forEach(b=>b.onclick=()=>{const key=b.dataset.mute;edit({...st,[key]:!st[key]},!st[key]?'Pista silenciada':'Pista activada')});icons();
}
function draw(){
 if(!st)return;let c=$('waves'),w=c.clientWidth,h=c.clientHeight;if(!w||!h)return;
 const scale=Math.max(2,window.devicePixelRatio);c.width=w*scale;c.height=h*scale;let ctx=c.getContext('2d');ctx.scale(scale,scale);
 const p=data[which].peaks,H=h/3,d=st.duration;let ruler='',unit=d/Math.min(10,Math.max(3,Math.floor(w/85)));
 unit=[.5,1,2,2.5,3,5,10,15,20,30].find(t=>t>=unit)||30;
 for(let t=0;t<d-.1;t+=unit){let x=w*t/d;if(x>w-27)break;ruler+='<span style="left:'+x+'px">'+format(t).slice(0,t%1?7:5)+'</span>'}
 $('ruler').innerHTML=ruler;
 p.forEach((v,i)=>{
  let y=H*(i+.5);ctx.fillStyle=colors[i]+'12';ctx.beginPath();ctx.roundRect(0,i*H+2,w,H-4,5);ctx.fill();ctx.fillStyle=colors[i]+'55';ctx.fillRect(0,y,w,.6);
  ctx.fillStyle=colors[i];
  for(let x=0;x<w;x+=2.35){let j=Math.floor(x/w*v.length),q=v[j];if(q<1)continue;let a=Math.max(1,q*.0042*H);ctx.fillRect(x,y-a,1.55,2*a)}
 });
 for(const [a,b,g] of st.automation||[]){ctx.fillStyle=g>0?'#d2f879':'#72cbfa';ctx.fillRect(a/d*w,2,(b-a)/d*w,2)}
 for(const e of lab?.report?.emphasis||[]){ctx.fillStyle='#ffb460';ctx.fillRect(e/d*w,0,2,9)}
 ctx.fillStyle='#c8d2d338';for(const t of data[which].shots){if(t<=0)continue;ctx.fillRect(t/d*w,1,1,h-2)}
 region();updateClock()
}
function region(){
 $('region').style.left=st.start/st.duration*100+'%';$('region').style.width=(st.end-st.start)/st.duration*100+'%';$('in').value=+st.start.toFixed(2);$('out').value=+st.end.toFixed(2);
}
function range(a,b){if(!st)return;st.start=clamp(+a,0,st.duration-.25);st.end=clamp(+b,st.start+.25,st.duration);region();sliders();research()}
let anchor=null;
function moment(e){let r=$('editor').getBoundingClientRect();return Math.round(clamp((e.clientX-r.left)/r.width,0,1)*st.duration*10)/10}
$('editor').onpointerdown=e=>{if(!st||busy)return;anchor=moment(e);$('editor').setPointerCapture(e.pointerId)};
$('editor').onpointermove=e=>{if(anchor==null)return;let b=moment(e);if(Math.abs(anchor-b)>=.25)range(Math.min(anchor,b),Math.max(anchor,b))};
$('editor').onpointerup=e=>{if(anchor==null)return;let b=moment(e);if(Math.abs(anchor-b)<.25)seek(b);else seek(st.start);anchor=null};
$('editor').onpointercancel=()=>anchor=null;
for(const i of ['in','out'])$(i).onchange=()=>range($('in').value,$('out').value);
new ResizeObserver(draw).observe($('editor'));
function tab(v){all('[data-tab]').forEach(b=>{b.classList.toggle('current',b.dataset.tab===v);$(b.dataset.tab).hidden=b.dataset.tab!==v});if(v==='ai'&&st)research()}
all('[data-tab]').forEach(b=>b.onclick=()=>tab(b.dataset.tab));
function valueAt(n){return n.automation?.find(x=>x[0]===n.start&&x[1]===n.end)?.[2]||0}
function mark(n,g){
 n.automation=(n.automation||[]).filter(x=>x[0]!==n.start||x[1]!==n.end);
 if(g)n.automation.push([n.start,n.end,g]);n.lift=g;
}
function sliders(){
 st.lift=valueAt(st);
 const spec=[['gain','Nivel de la música',-24,8,' dB'],['duck','Reducción bajo la voz',0,24,' dB'],['lift','Cambio en selección',-18,8,' dB']];
 if(st.engine==='score')spec.push(['energy','Energía instrumental',0,100,' %']);
 $('sliders').innerHTML=spec.map(([k,n,min,max,u])=>'<label><div class="row">'+n+'<span class="space"></span><b id="val'+k+'">'+st[k]+u+'</b></div><input id="s'+k+'" type="range" min="'+min+'" max="'+max+'" value="'+st[k]+'"></label>').join('');
 spec.forEach(([k,n,min,max,u])=>$('s'+k).oninput=e=>txt('val'+k,e.target.value+u));
 click('applyMix',()=>{let next=copy(st);spec.forEach(([k])=>next[k]=+$('s'+k).value);mark(next,next.lift);edit(next,'Mezcla aplicada')})
}
function accents(report){
 if(!report.emphasis?.length)return '';
 return '<div class="chips">'+report.emphasis.map(x=>'<button data-mark="'+x+'" title="Seleccionar acento visual">'+icon('locate-fixed')+Number(x).toFixed(1)+' s</button>').join('')+'</div>';
}
function research(){
 let r=$('research');
 if(!lab){r.innerHTML='<b>'+(data.project.video?'V-JEPA 2 + Audio-JEPA':'Audio-JEPA')+'</b><p>El predictor compara la toma actual y dos arreglos del segundo '+st.start.toFixed(1)+' al '+st.end.toFixed(1)+'. '+(data.project.video?'Combina movimiento y continuidad musical.':'Evalúa solo la continuidad musical.')+'</p><p>Modelo experimental entrenado con secuencias sintéticas. La primera vez puede tardar varios minutos.</p>';return}
 let t=lab.report,hi=Math.max(...t.scores),tie=hi-[...t.scores].sort((a,b)=>b-a)[1]<.002;
 r.innerHTML='<b>'+(tie?'Resultado muy ajustado':'Mayor afinidad · Toma '+(t.best+1))+'</b><p>'+esc(t.method)+' · '+t.seconds.total.toFixed(1)+' s de cálculo</p>'+t.scores.map((s,i)=>'<button data-take="'+i+'" class="outline">'+icon('headphones')+['Actual','Ascendente','Íntima'][i]+' <span class="mono">'+s.toFixed(4)+'</span></button>').join('')+accents(t)+'<p>'+(t.emphasis?.length?'Pulsa una marca para revisar el movimiento. ':'')+'Afinidad experimental. Elige por escucha.</p><button id="commitTake" class="outline">Aplicar toma C al montaje</button>';
 all('[data-take]').forEach(b=>b.onclick=()=>take(+b.dataset.take,true));
 all('[data-mark]').forEach(b=>b.onclick=()=>{let t=+b.dataset.mark;range(Math.max(0,t-1.25),Math.min(st.duration,t+1.25));seek(t);note('Acento visual seleccionado. Ajusta la intensidad en Mezcla.')});
 click('commitTake',()=>{let i=lab.versions.findIndex(v=>v.id===data.C?.id);if(i<=0){select('B');return note('La toma actual ya coincide con B.')}let n=copy(st);n.edits.push([data.C.state.start,data.C.state.end,i]);edit(n,'Toma incorporada a la mezcla')});
 icons()
}
function take(i,hear){
 data.C=lab.versions[i];players.C=player(data.C.url);$('pickC').hidden=false;select('C');if(hear){pause();seek(Math.max(0,data.C.state.start-.8));play()}
 all('[data-take]').forEach(b=>b.classList.toggle('activeIcon',+b.dataset.take===i))
}
click('analyze',()=>job('Analizando las tres tomas con JEPA',async()=>{lab=await post('lab',st);research();take(lab.report.best,false);note('Análisis listo. Escucha las tres tomas.')}));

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
  if(n.duration!==d){n.duration=d;n.start=+(d*.7).toFixed(2);n.end=d;n.edits=[];n.lift=0;n.automation=[];msg.push('Versión de '+d+' s')}
 }
 if(digits){n.start=clamp(+digits[1].replace(',','.'),0,n.duration-.25);n.end=clamp(+digits[2].replace(',','.'),n.start+.25,n.duration)}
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
 e.preventDefault();if(!st||busy)return;let input=$('prompt').value.trim();if(!input)return;let s=input.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
 $('prompt').value='';
 if(granite){
  let r=await job('Interpretando con IBM Granite',()=>post('assistant',{state:st,text:input}));if(!r)return;
  const names={short:'Versión de 15 segundos',long:'Duración original',voice:'Dar espacio a la voz',rise:'Subir la música de la selección',soft:'Suavizar la selección',final:'Cambiar el cierre',alternate:'Cambiar la toma de radio',quieter:'Bajar el nivel general',louder:'Subir el nivel general',reset:'Restaurar el proyecto',undo:'Deshacer'};
  if(!r.actions.length||r.actions.includes('unknown'))return commands([],s);
  modal('Propuesta de Granite','<p>«'+esc(input)+'»</p><div>'+r.actions.map(a=>'• '+esc(names[a])).join('<br>')+'</div><button class="lime" id="accept">Aplicar propuesta</button>');click('accept',()=>{$('dialog').close();commands(r.actions,s,true)});
 }else commands(direct(s),s)
};
$('prompt').onkeydown=e=>{if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();$('chat').requestSubmit()}};
click('model',()=>{if(!data.granite)return note('Granite no está instalado.');granite=!granite;$('model').innerHTML=icon(granite?'cpu':'zap')+(granite?'Granite 4.0 · 1B':'Directo')+icon('chevrons-up-down');icons();txt('reply',granite?'Granite propondrá cambios para tu aprobación. Puede tardar unos segundos.':'Órdenes directas con deshacer. Puedes indicar tiempos y niveles en dB.')});
function modal(title,html){if(busy)return;txt('dialogtitle',title);$('content').innerHTML=html;icons();$('dialog').showModal()}
function importDialog(){
 modal('Importar material','<form id="upload"><p>Los archivos se procesan y guardan en este equipo. Usa material autorizado de 5 s o más. Se editan los primeros 60 s, hasta 750 MB en total.</p>'+
 '<label>Vídeo o audio principal<input type="file" name="source" accept="audio/*,video/*"></label>'+
 '<label>Audio del vídeo<select name="mode"><option value="separate">Mezcla final · separar con MRX</option><option value="clean">Voz y ambiente sin música · conservar</option><option value="stems">Pistas separadas · ignorar audio del vídeo</option></select></label>'+
 '<details><summary>Pistas independientes opcionales</summary><p>Sustituyen las pistas equivalentes del original.</p>'+['voice','fx','track'].map((k,i)=>'<label>'+['Locución','Efectos','Música de referencia'][i]+'<input type="file" name="'+k+'" accept="audio/*"></label>').join('')+'</details>'+
 '<label>Carácter de la composición<select name="style">'+Object.keys(genres).map(k=>'<option value="'+k+'">'+genres[k]+'</option>').join('')+'</select></label>'+
 '<button class="lime">Importar y analizar</button></form>');
 $('upload').onsubmit=async e=>{e.preventDefault();let form=new FormData(e.target);
 if(![...form.values()].some(f=>f.size>0)){e.target.querySelector('input').click();return}
 let p=await job('Importando y analizando el material',()=>post('upload',form));
 if(p){library.unshift(p);store('library',library.filter(x=>x.mode!=='demo'));projects();await loadProject(p.key)}
 }
}
function engineDialog(){
 modal('Motor musical','<p>La composición rápida se ajusta a los cortes visuales y conserva el motivo del proyecto. ACE-Step genera una pieza nueva que después puedes mezclar y editar.</p>'+
 '<button class="outline" id="fast">'+icon('zap')+'Composición rápida</button>'+
 (data.sample&&st.key==='car'?'<button class="outline" id="sample">'+icon('headphones')+'Escuchar ACE-Step · Vértice</button>':'')+
 (data.project.track?'<button class="outline" id="useTrack">'+icon('disc')+'Usar música importada</button>':'')+
 '<label>Dirección adicional para ACE-Step<textarea id="caption" rows="2" placeholder="Piano íntimo, percusión sutil, final ascendente…"></textarea></label>'+
 '<button class="lime" id="generate" '+(data.ace?'':'disabled')+'>'+icon('sparkles')+'Generar con ACE-Step 1.5 Turbo</button>'+
 (data.modal?'<button class="outline" id="cloud">Enviar instrucciones a Modal · XL</button>':'')+
 '<p>La generación local usa CPU y puede tardar varios minutos. '+(data.modal?'Modal enviará el texto y los parámetros de generación.':'Nube bloqueada para evitar cargos.')+' Cambiar de motor sustituye los arreglos, con opción de deshacer.</p>');
 const change=(e,t)=>edit({...st,engine:e,edits:[],musicOff:false},t);
 click('fast',()=>change('score','Composición rápida activada'));
 if($('sample'))click('sample',async()=>{await change('ace','Toma de ACE-Step cargada');seek(0);play()});
 if($('useTrack'))click('useTrack',()=>change('track','Pista importada cargada'));
 async function gen(cloud){let req={...st,caption:$('caption').value,cloud};let r=await job('Componiendo con ACE-Step · Puede tardar varios minutos',()=>post('generate',req));if(r)await change(r.engine,'Nueva composición generada')}
 click('generate',()=>gen(false));if($('cloud'))click('cloud',()=>gen(true))
}
function download(url,name){let link=document.createElement('a');link.href=url;link.download=name;document.body.append(link);link.click();link.remove()}
function exportDialog(){
 let p=data.project,m=data[which],n=p.title.replace(/[^A-Za-z0-9À-ÿ_-]/g,'_')+'-'+which+'-'+st.duration+'s';
 modal('Exportar versión '+which,'<p>'+esc(p.title)+' · '+st.duration+' s · '+m.stats.lufs+' LUFS · 48 kHz</p>'+
 (p.video?'<button data-file="video" class="lime">'+icon('film')+'Vídeo MP4 · H.264 / AAC</button>':'')+
 '<button data-file="audio" class="outline">'+icon('audio-lines')+'Mezcla WAV · 16 bits</button><button data-file="stems" class="outline">'+icon('layers')+'Pistas WAV y datos de montaje · ZIP</button>'+
 (p.separated?'<p>Pistas estimadas por MRX. Revisa posibles restos y pérdidas.</p><div class="pair">'+['voice','fx','removed'].map((k,i)=>'<a download href="/data/'+p.key+'/'+k+'.wav">'+['Voz','Efectos','Música'][i]+'</a>').join('')+'</div>':'')+
 (p.mode==='demo'?'<p>Maqueta con voz sintética. Para difusión revisa permisos y conserva los <a href="/media/credits.md" download>créditos del material</a>.</p>':''));
 all('[data-file]').forEach(b=>b.onclick=async()=>{let kind=b.dataset.file;let r=await job('Preparando la exportación',()=>post('export',{id:m.id,kind}));if(r){download(r.url+'?dl='+encodeURIComponent(n),n+{audio:'.wav',video:'.mp4',stems:'.zip'}[kind]);note('Exportación lista')}})
}
function compareDialog(){
 let vs=Object.keys(players);
 let metrics='<table><tr><th>Indicador</th>'+vs.map(k=>'<th>'+k+'</th>').join('')+'</tr>'+[['lufs','LUFS integrados'],['gap','Voz sobre música · dB'],['peak','Pico · dBFS']].map(([key,title])=>'<tr><td>'+title+'</td>'+vs.map(k=>'<td>'+(data[k].stats[key]??'—')+'</td>').join('')+'</tr>').join('')+'</table>';
 modal('Comparar versiones','<p>A usa un recorte con fundido y reducción fija de hasta 4 dB bajo la voz. B es la edición del estudio.'+(vs.length===3?' C es la toma elegida en JEPA.':' Activa JEPA para añadir C.')+'</p>'+metrics+'<p>El monitor iguala sonoridad. Los archivos conservan sus niveles. El margen de voz estima la diferencia de energía durante la locución.</p><button id="blind" class="lime">'+icon('headphones')+'Escucha a ciegas</button><p>Tiempo de sesión '+Math.round((Date.now()-started)/1000)+' s · Espera de procesos '+Math.round(waited/1000)+' s</p>');
 click('blind',()=>{
  let mix=vs.slice();for(let i=mix.length-1;i>0;i--){let j=Math.floor(Math.random()*(i+1));[mix[i],mix[j]]=[mix[j],mix[i]]}
  let initial=now>st.duration-1?0:now;pause();txt('dialogtitle','Escucha a ciegas');$('content').innerHTML='<p>Las tomas empiezan en '+format(initial)+' y suenan a igual sonoridad. El orden cambia en cada prueba.</p><div class="pair">'+mix.map((k,i)=>'<button data-blind="'+i+'" class="outline">'+icon('play')+'Toma '+(i+1)+'</button>').join('')+'</div><button class="plain" id="stopblind">Pausar</button><button id="reveal" class="lime">Revelar el orden</button><p id="revealText"></p>';icons();
  all('[data-blind]').forEach(b=>b.onclick=()=>{pause();select(mix[+b.dataset.blind]);seek(initial);play()});
  click('stopblind',pause);click('reveal',()=>txt('revealText',mix.map((k,i)=>'Toma '+(i+1)+' = '+k).join('     ·     ')));
 })
}
function help(){
 modal('Guía rápida','<p><b>1. Escucha.</b> Elige un proyecto o importa material. Pulsa espacio para reproducir. Alterna A y B para comparar a igual sonoridad.</p><p><b>2. Dirige.</b> Arrastra sobre las ondas para seleccionar una zona. Pulsa el icono de repetición y prueba «Sube 3 dB del segundo 4 al 9». Recomponer sustituye solo el tramo. Ctrl + Z deshace.</p><p><b>3. Prueba los modelos.</b> En Cambiar encontrarás ACE-Step. En el asistente alterna Directo y Granite. JEPA ordena tres tomas según su continuidad y movimiento.</p><p><b>4. Entrega.</b> Exporta la versión que escuchas. Las sesiones y sus archivos se guardan en el equipo. Las voces de ejemplo son sintéticas y el predictor es experimental.</p><button class="lime" id="got">Entendido</button>');click('got',()=>$('dialog').close())
}
click('prev',()=>seek(0));click('play',()=>active?pause():play());click('monitor',()=>active?pause():play());click('loop',()=>{looping=!looping;$('loop').classList.toggle('activeIcon',looping);if(looping)seek(st.start)});
click('full',()=>document.fullscreenElement?document.exitFullscreen():$('monitor').requestFullscreen());
click('volume',()=>{muted=!muted;volume();$('volume').innerHTML=icon(muted?'volume-x':'volume-2');icons()});$('master').oninput=volume;
for(const k of 'ABC')click('pick'+k,()=>{if(!busy)select(k)});
click('undo',undo);click('rework',()=>commands(['section'],''));click('resetMix',reset);click('openEngine',engineDialog);click('import',importDialog);click('export',exportDialog);click('compare',compareDialog);click('help',help);click('close',()=>$('dialog').close());
document.addEventListener('keydown',e=>{if($('dialog').open||busy||!st||e.target.matches('input,textarea,select'))return;
 if(e.code==='Space'){e.preventDefault();active?pause():play()}else if(e.ctrlKey&&e.key==='z'){e.preventDefault();undo()}else if(e.key==='ArrowRight'||e.key==='ArrowLeft'){e.preventDefault();seek(now+(e.key==='ArrowRight'?1:-1))}
});
projects();icons();tick();loadProject('car');
