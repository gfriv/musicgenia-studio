/* Transport, arrangement controls, cue sheets and take memory. */
const defaultsBPM={car:120,travel:96,sport:144,radio:120,trailer:80};
const moods=[['original','Original'],['pulse','Pulso'],['ambient','Ambiental'],['acoustic','Acústica'],['minimal','Mínima']];
let knobsState={},saved={},fingerprint='',framesKey='';
function toggleShelf(force){
 const open=force??$('library').hidden;
 $('library').hidden=!open;$('shelf').setAttribute('aria-expanded',String(open))
}
click('shelf',()=>toggleShelf());
document.addEventListener('pointerdown',e=>{if(!e.target.closest('nav'))toggleShelf(false)});
document.addEventListener('keydown',e=>{if(e.key==='Escape')toggleShelf(false)});
function displayView(){
 if(!data)return;
 const film=data.project.video;
 $('deck').hidden=!onDeck;$('angle').hidden=!onDeck;$('toFilm').innerHTML=icon(film?'film':'disc-3')+(film?'Vídeo':'Portada');
 $('toFilm').classList.toggle('selected',!onDeck);$('toDeck').classList.toggle('selected',onDeck);
 $('film').hidden=onDeck||!film;$('still').hidden=true;$('radioArt').hidden=onDeck||film;
 if(film&&!onDeck){video.muted=true;video.currentTime=StudioWeb.time(now,st.duration,data.project.duration);if(active)video.play().catch(()=>{})}
 else video.pause();
 window.dispatchEvent(new Event('deckchange'));icons()
}
click('toFilm',e=>{e.stopPropagation();onDeck=false;displayView()});
click('toDeck',e=>{e.stopPropagation();onDeck=true;displayView()});
$('views').onclick=e=>e.stopPropagation();
click('nextScene',()=>{if(!st)return;seek(data[which].shots.find(t=>t>now+.1)??(data.project.video?0:Math.min(st.duration,now+5)))});
click('redo',redo);
function resizeCut(n,d){
 const from=n.duration;
 n.cuts??={};
 n.cuts[from]={start:n.start,end:n.end,edits:copy(n.edits),automation:copy(n.automation),markers:copy(n.markers||[]),padHits:copy(n.padHits||[]),subtitles:copy(n.caption?.subtitles||null)};
 let prev=n.cuts[d];
 if(prev){
  const {subtitles,...region}=copy(prev);Object.assign(n,region);
  if(n.caption||subtitles)n.caption={...n.caption,subtitles:subtitles||null}
 }
 else{
  // Preserve the two retained source intervals on the first shorter cut.
  if(n.caption?.subtitles)n.caption=Subtitles.resize(n.caption,from,d);
  const keep=d*.52,tail=from-d+keep;
  const projectZones=zones=>zones.flatMap(([a,b,v])=>{
   const out=[];if(a<keep)out.push([a,Math.min(b,keep),v]);if(b>tail)out.push([Math.max(tail,a)-from+d,b-from+d,v]);return out;
  });
  const point=t=>t<keep?t:t>=tail?t-from+d:null;
  n.padHits=(n.padHits||[]).map(h=>({...h,time:point(h.time)})).filter(h=>h.time!=null);
  n.markers=(n.markers||[]).map(point).filter(t=>t!=null);
  n.edits=from>d?projectZones(n.edits).filter(x=>x[2]<10):[];
  n.automation=from>d?projectZones(n.automation):[];
  n.start=+(d*.7).toFixed(2);n.end=d;
 }
 n.duration=d;n.lift=valueAt(n)
}
function updateKnob(k,v){
 const slider=$('knob-'+k),low=+slider.min,high=+slider.max;
 const value=clamp(Math.round(v),low,high);
 slider.value=value;knobsState[k]=value;
 slider.closest('.dial').style.setProperty('--pos',(value-low)/(high-low)*274-137+'deg');
 txt('read-'+k,value+(k==='tempo'?' bpm':' %'))
}
function turntableControls(){
 const {styleOverride,energy,tempo,texture,swing}=st;
 knobsState={texture:texture||'original',style:styleOverride||st.style};
 $('styleChoice').innerHTML=Object.entries(genres).map(([v,l])=>'<option value="'+v+'">'+l+'</option>').join('');
 $('styleChoice').value=knobsState.style;
 $('styleChoice').onchange=e=>{knobsState.style=e.target.value;updateKnob('tempo',defaultsBPM[knobsState.style])};
 $('texture').innerHTML=moods.map(([k,l])=>'<button data-mood="'+k+'" aria-pressed="'+(k===knobsState.texture)+'">'+l+'</button>').join('');
 all('[data-mood]').forEach(b=>b.onclick=()=>{knobsState.texture=b.dataset.mood;all('[data-mood]').forEach(item=>item.setAttribute('aria-pressed',String(item===b)))});
 const fields=[['tempo','Tempo',60,180,tempo||defaultsBPM[knobsState.style]],['energy','Energía',0,100,energy],['swing','Swing',0,60,swing||0]];
 $('knobs').innerHTML=fields.map(([k,l,lo,hi])=>'<div class="dial"><label for="knob-'+k+'">'+l+'</label><div class="hardware"><div class="tickring"></div><img src="web/knob.png" alt="" draggable="false"><div class="indicator"></div><input id="knob-'+k+'" aria-label="'+l+'" type="range" min="'+lo+'" max="'+hi+'"></div><output id="read-'+k+'"></output></div>').join('');
 for(const [k,l,lo,hi,v] of fields){
  let slider=$('knob-'+k),drag=null;updateKnob(k,v);
  slider.oninput=()=>updateKnob(k,+slider.value);
  slider.onpointerdown=e=>{e.preventDefault();slider.focus();slider.setPointerCapture(e.pointerId);drag=[e.clientX,e.clientY,+slider.value]};
  slider.onpointermove=e=>{if(drag)updateKnob(k,drag[2]+((e.clientX-drag[0])+(drag[1]-e.clientY))*(hi-lo)/(e.shiftKey?580:148))};
  slider.onpointercancel=slider.onlostpointercapture=slider.onpointerup=()=>drag=null;
  slider.ondblclick=()=>updateKnob(k,k==='tempo'?defaultsBPM[knobsState.style]:k==='energy'?65:0);
  slider.onwheel=e=>{if(document.activeElement!==slider)return;e.preventDefault();updateKnob(k,+slider.value-Math.sign(e.deltaY))};
  slider.title=l+' · Arrastra en diagonal o usa las flechas. Doble clic para restablecer.';
 }
}
function composeWeb(random){
 const n={...st,engine:'score',seed:random?100+Math.floor(Math.random()*50000):st.seed,styleOverride:knobsState.style===st.style?'':knobsState.style,tempo:knobsState.tempo,swing:knobsState.swing,energy:knobsState.energy,texture:knobsState.texture,musicOff:false,solo:''};
 if(!random&&n.tempo===defaultsBPM[st.style]&&n.energy===65&&!n.swing&&!n.styleOverride&&n.texture==='original'&&n.seed===51)n.seed=175;
 n.edits=n.edits.filter(e=>e[2]<=3);
 edit(n,random?'Otra variación con el mismo pulso':'Composición preparada · '+n.tempo+' bpm')
}
click('composeNow',()=>composeWeb(false));click('shuffle',()=>composeWeb(true));
function desk(){
 const p=data.project;let choices=[...new Set([p.duration,15,10,6].filter(v=>v<=p.duration))].sort((a,b)=>a-b);
 $('durations').innerHTML=choices.map(v=>'<button data-duration="'+v+'" aria-pressed="'+(st.duration===v)+'">'+v+' s</button>').join('');
 all('[data-duration]').forEach(b=>b.onclick=()=>{let n=copy(st),d=+b.dataset.duration;if(d===n.duration)return;resizeCut(n,d);edit(n,'Montaje de '+d+' s')});
 $('title').title=p.title;
 $('title').classList.toggle('longName',p.title.length>=10);
 $('nextScene').title=p.video?'Siguiente plano':'Avanzar 5 segundos';
 turntableControls();window.dispatchEvent(new Event('deckchange'))
}
function strip(){
 const p=data.project,box=$('frames'),w=box.clientWidth,n=Math.max(3,Math.floor(w/72));
 const id=[p.key,st.duration,w].join(':');
 if(framesKey!==id){
  framesKey=id;box.innerHTML='';box.className='';
  if(p.video&&(p.mode==='demo'||p.key==='azotea')){
   for(let j=0;j<n;j++){
    const t=StudioWeb.time((j+.5)*st.duration/n,st.duration,p.duration);
    const frame=document.createElement('span');frame.style.backgroundImage='url(media/'+p.key+'-strip.jpg)';
    if(p.key==='azotea'){
     frame.style.backgroundSize='3200% auto';frame.style.backgroundPosition=(Math.min(31,Math.floor(t*2))*100/31)+'% 43%';
    }else frame.style.backgroundPosition=(Math.min(29,Math.floor(t))*100/29)+'% 50%';box.append(frame)
   }
  }else if(p.video){
   box.className='localfilm';
   const thumb=document.createElement('video');thumb.muted=true;thumb.playsInline=true;thumb.preload='auto';
   let j=0;
   const advance=()=>{if(framesKey!==id||j>=n){thumb.removeAttribute('src');thumb.load();return}thumb.currentTime=StudioWeb.time((j+.5)*st.duration/n,st.duration,p.duration)};
   thumb.onloadedmetadata=advance;thumb.onseeked=()=>{if(framesKey!==id)return;let c=document.createElement('canvas');c.height=110;c.width=Math.round(110*thumb.videoWidth/thumb.videoHeight);c.getContext('2d').drawImage(thumb,0,0,c.width,c.height);box.append(c);j++;advance()};thumb.src=p.source
  }else{
   box.className='radioLane';box.innerHTML='<span>'+esc(p.title)+' &nbsp; / &nbsp; '+st.duration+' s</span>'
  }
 }
 $('flags').innerHTML=(st.markers||[]).map((t,i)=>'<button data-time="'+t+'" style="left:'+(100*t/st.duration)+'%" title="Ir a '+t+' s · doble clic para quitar">'+(i+1)+'</button>').join('');
 $('flags').insertAdjacentHTML('beforeend',(st.padHits||[]).map((a,i)=>'<button data-cue="'+i+'" style="left:'+100*a.time/st.duration+'%" title="Editar acento">'+Ritmo.label(a.kind)+'</button>').join(''));
 all('[data-cue]').forEach(b=>b.onclick=()=>{seek(st.padHits[+b.dataset.cue].time);Ritmo.cues()});
 all('[data-time]').forEach(b=>{b.onclick=()=>seek(+b.dataset.time);b.ondblclick=()=>addMarker(+b.dataset.time)})
}
function addMarker(val=now){
 if(!st||busy)return;
 let t=+val.toFixed(2),marks=(st.markers||[]).slice(),i=marks.findIndex(x=>Math.abs(x-t)<.1);
 if(i===-1)marks.push(t);else marks.splice(i,1);
 st.markers=marks.sort((a,b)=>a-b);strip();remember();note(i<0?'Marca en '+format(t):'Marca eliminada')
}
click('marker',()=>addMarker());
click('snap',()=>{snapping=!snapping;$('snap').setAttribute('aria-pressed',String(snapping));note(snapping?'Ajuste a planos y marcas activado':'Selección libre')});
function takes(){
 if(!st)return;
 const key='takes-'+st.key;
 const arr=saved[key]??getStore(key,[]);
 const save=()=>{saved[key]=arr;if(titles[st.key]||st.key==='azotea')store(key,arr)};
 modal('Tomas de '+data.project.title,'<p>Guarda los ajustes del montaje B o de la propuesta C. '+((titles[st.key]||st.key==='azotea')?'Se conservarán en este navegador.':'Disponible hasta cerrar esta pestaña.')+'</p>'+
 '<form class="row" id="takeName"><input id="newName" required maxlength="38" placeholder="Nombre de la toma" value="Toma '+(arr.length+1)+'"><button class="primary">Guardar '+(which==='C'?'C':'B')+'</button></form>'+
 arr.map(({title,s},i)=>'<div class="row takeLine"><button class="outline" data-loadtake="'+i+'">'+icon('disc-3')+esc(title)+' · '+s.duration+' s</button><button class="icon" title="Eliminar toma" data-remtake="'+i+'">'+icon('trash-2')+'</button></div>').join('')+'<button class="outline" id="saveAsProject">'+icon('save')+'Guardar proyecto .ritmo</button><button class="plain" id="resetAll">Restaurar proyecto inicial</button>');
 $('takeName').onsubmit=e=>{e.preventDefault();if(arr.length>=12){$('newName').setCustomValidity('Hay doce tomas. Elimina una para guardar otra.');$('newName').reportValidity();return}arr.unshift({title:$('newName').value.trim()||'Toma',s:copy(which==='C'?data.C.state:st)});save();takes()};
 all('[data-loadtake]').forEach(b=>b.onclick=()=>edit(copy(arr[+b.dataset.loadtake].s),'Toma recuperada'));
 all('[data-remtake]').forEach(b=>b.onclick=()=>{if(!b.dataset.yes){b.dataset.yes='1';b.textContent='¿Borrar?';b.style.width='auto';return}arr.splice(+b.dataset.remtake,1);save();takes()});
 click('saveAsProject',ProjectFile.confirmSave);click('resetAll',reset)
}
click('saves',takes);
projects();icons();tick();
