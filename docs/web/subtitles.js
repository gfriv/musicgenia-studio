// Subtitles belong to the edited timeline. The caption object also contains
// the independent title and crop settings, which this module never replaces.
(() => {
  'use strict';
  const workerURL = typeof document==='undefined' ? '' :
    new URL('subtitles-worker.js',document.currentScript.src).href;
  const maxItems=240, maxChars=240;
  const limit=(v,min,max)=>Math.min(max,Math.max(min,v));
  const ms=v=>Math.round(v*1000)/1000;
  const plain=s=>typeof s==='string' ? s.slice(0,4096).replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g,' ')
    .replace(/[ \t]+/g,' ').replace(/ *\n+ */g,'\n').trim().slice(0,maxChars) : '';

  function clean(input,duration) {
    if(!Array.isArray(input?.items)||!Number.isFinite(duration)||duration<=0)return null;
    const items=[];
    for(const cue of input.items.slice(0,maxItems)) {
      if(!Number.isFinite(cue?.start)||!Number.isFinite(cue?.end))continue;
      const start=ms(Math.max(0,cue.start)),end=ms(Math.min(duration,cue.end)),text=plain(cue.text);
      if(text&&end>start)items.push({start,end,text});
    }
    items.sort((a,b)=>a.start-b.start);
    const ordered=[];
    for(const cue of items) {
      if(ordered.length)cue.start=Math.max(ordered.at(-1).end,cue.start);
      if(cue.end>cue.start)ordered.push(cue);
    }
    return ordered.length ? {items:ordered,
      style:['lime','paper'].includes(input.style)?input.style:'night',
      position:['top','center'].includes(input.position)?input.position:'bottom',
      highlight:input.highlight===true} : null;
  }

  function resize(caption,oldDuration,newDuration) {
    if(!caption?.subtitles)return caption;
    const src=clean(caption.subtitles,oldDuration),items=[];
    // Same head/tail cut as StudioWeb.time. On expansion, never hold a
    // subtitle over the newly inserted span whose speech is not known.
    const delta=ms(newDuration-oldDuration),cut=ms(.52*Math.min(oldDuration,newDuration));
    const right=ms(cut-Math.min(0,delta));
    for(const cue of src?.items||[]) {
      if(cue.start<cut)items.push({...cue,end:Math.min(cue.end,cut)});
      if(cue.end>right) {
        const start=ms(Math.max(right,cue.start)+delta),end=ms(cue.end+delta);
        if(delta<=0&&cue.start<cut)items.at(-1).end=end;
        else items.push({...cue,start,end});
      }
    }
    return {...caption,subtitles:clean({...src,items},newDuration)};
  }

  function seconds(stamp) {
    const m=/^(?:(\d{1,4}):)?([0-5]\d):([0-5]\d)[.,](\d{1,3})$/.exec(stamp);
    return m ? (+m[1]||0)*3600+(+m[2])*60+(+m[3])+Number('0.'+m[4]) : NaN;
  }
  function parse(text,duration) {
    if(typeof text!=='string'||text.length>524288)return null;
    const parts=text.replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n').trim().split(/\n[ \t]*\n+/);
    const items=[];
    for(const part of parts) {
      if(items.length>=maxItems)break;
      const lines=part.trim().split('\n');
      if(/^(?:WEBVTT|NOTE|STYLE|REGION)(?:\s|$)/.test(lines[0]))continue;
      const i=lines[0].includes('-->')?0:1;
      const stamp=lines[i]?.trim().match(/^(\S+)\s*-->\s*(\S+)/);
      if(!stamp)continue;
      const start=seconds(stamp[1]),end=seconds(stamp[2]);
      const body=lines.slice(i+1).join('\n').slice(0,4096).replace(/<[^>\n]*>/g,'')
        .replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&nbsp;/g,' ').replace(/&amp;/g,'&');
      if(start<duration&&end>start&&body.trim())items.push({start,end,text:body});
    }
    return clean({items},duration);
  }
  function stamp(t,dot) {
    const n=Math.round(t*1000),pad=n=>String(n).padStart(2,'0');
    return [Math.floor(n/3600000),Math.floor(n/60000)%60,Math.floor(n/1000)%60].map(pad).join(':')+
      (dot?'.':',')+String(n%1000).padStart(3,'0');
  }
  function serialize(subtitles,format='srt') {
    const vtt=format==='vtt';
    const cues=(subtitles?.items||[]).map(({start,end,text},i)=>{
      const safe=plain(text).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
      return (vtt?'':i+1+'\n')+stamp(start,vtt)+' --> '+stamp(end,vtt)+'\n'+safe;
    });
    return (vtt?'WEBVTT\n\n':'')+cues.join('\n\n')+'\n';
  }

  // Hold a single layout per canvas. The preview and movie recorder can have
  // different sizes, and word timing only changes the paint, not the layout.
  const layouts=new WeakMap();
  function layout(g,text,w,h) {
    const cached=layouts.get(g);
    if(cached?.text===text&&cached.w===w&&cached.h===h)return cached;
    const maxW=w*.83;
    let size=Math.max(1,Math.min(w*.067,h*.069)),rows,number,font,space;
    for(let i=0;i<34;i++) {
      font='800 '+size+'px Barlow, Arial, sans-serif';g.font=font;space=g.measureText(' ').width;
      rows=[];number=0;
      for(const line of text.split('\n')) {
        let row={words:[],width:0};rows.push(row);
        for(const word of line.trim().split(/\s+/).filter(Boolean)) {
          const width=g.measureText(word).width;
          if(row.width&&row.width+space+width>maxW){row={words:[],width:0};rows.push(row)}
          if(row.width)row.width+=space;
          row.words.push({word,x:row.width,i:number++});
          row.width+=width;
        }
      }
      if((rows.length<=3||size<Math.min(w,h)*.034)&&size*rows.length<h*.36&&rows.every(r=>r.width<=maxW))break;
      size*=.91;
    }
    const value={text,w,h,size,font,number,rows};layouts.set(g,value);return value;
  }
  function draw(g,caption,t) {
    const s=caption?.subtitles;
    if(!s?.items?.length||!Number.isFinite(t))return;
    const cue=s.items.find(c=>c.start<=t&&t<c.end);
    if(!cue)return;
    const {width:w,height:h}=g.canvas;
    if(!w||!h)return;
    g.save();
    // Keep at most three forced line breaks in the video. Preserve every
    // original line in the file, wrapping the rest to fit on screen.
    const lines=cue.text.split('\n').filter(Boolean);
    const display=lines.length>3 ? lines.join(' ') : cue.text;
    const {rows,size,font,number}=layout(g,display,w,h);
    const active=s.highlight?Math.floor(number*(t-cue.start)/(cue.end-cue.start)):-1;
    const step=size*1.16, block=step*rows.length;
    const y0=s.position==='top'?h*.12:s.position==='center'?(h-block)/2:h*.83-block;
    const paper=s.style==='paper',lime=s.style==='lime';
    const normal=paper?'#171411':lime?'#f8ff21':'#fffdf7';
    g.font=font;g.textAlign='left';g.textBaseline='middle';
    g.shadowColor='transparent';g.globalAlpha=1;
    rows.forEach(({width,words},i)=>{
      const scale=Math.min(1,w*.85/Math.max(1,width));
      const x=(w-width*scale)/2,y=y0+i*step,pad=size*.28;
      g.fillStyle=paper?'rgba(255,251,238,.96)':'rgba(13,11,10,.88)';
      g.beginPath();
      if(g.roundRect)g.roundRect(x-pad,y,width*scale+2*pad,step+1,size*.12);
      else g.rect(x-pad,y,width*scale+2*pad,step+1);
      g.fill();
      for(const a of words){
        g.fillStyle=a.i===active?(paper?'#2449be':lime?'#ffffff':'#f8ff21'):normal;
        g.fillText(a.word,x+a.x*scale,y+step*.5,w*.85);
      }
    });
    g.restore();
  }

  function fromWhisper(result,duration) {
    const chunks=result.chunks?.length ? result.chunks : [{text:result.text,timestamp:[0,duration]}];
    const items=[];
    for(let i=0;i<chunks.length;i++) {
      const {timestamp,text}=chunks[i];
      const start=limit(timestamp?.[0]??items.at(-1)?.end??0,0,duration);
      const end=limit(timestamp?.[1]??chunks[i+1]?.timestamp?.[0]??duration,0,duration);
      const words=text?.trim().split(/\s+/).filter(Boolean)||[];
      if(!words.length||start>=end)continue;
      const n=Math.ceil(words.length/7),step=(end-start)/n;
      for(let j=0;j<n;j++){
        const a=Math.round(j*words.length/n),b=Math.round((j+1)*words.length/n);
        items.push({start:ms(start+j*step),end:ms(start+(j+1)*step),text:words.slice(a,b).join(' ')});
      }
    }
    return clean({items},duration)?.items||[];
  }
  async function speech(voice) {
    const [l,r]=voice;
    const ctx=new OfflineAudioContext(1,Math.floor(l.length/3),16000);
    const b=ctx.createBuffer(1,l.length,48000),mono=b.getChannelData(0);
    let peak=0;
    for(let i=0;i<l.length;i++){
      mono[i]=(l[i]+r[i])*.5;
      peak=Math.max(peak,Math.abs(mono[i]));
    }
    if(peak<.001)return null;
    const source=ctx.createBufferSource();
    source.buffer=b;source.connect(ctx.destination);source.start();
    return (await ctx.startRendering()).getChannelData(0).slice();
  }

  const editorHTML=`
    <div id="subEditor">
      <section class="subLeft" aria-label="Previsualización">
        <div class="subFrame"><canvas id="subSample" width="640" height="360"></canvas></div>
        <div class="subTools">
          <button type="button" id="subPlay">Reproducir</button>
          <input type="range" min="0" step=".001" id="subTime" aria-label="Instante de la previsualización">
          <output id="subClock" aria-live="off"></output>
        </div>
        <div class="subOptions">
          <label>Color<select id="subStyle"><option value="night">Blanco</option><option value="lime">Limón</option><option value="paper">Papel</option></select></label>
          <label>Altura<select id="subPosition"><option value="bottom">Abajo</option><option value="center">Centro</option><option value="top">Arriba</option></select></label>
        </div>
        <label class="subCheck"><input id="subHighlight" type="checkbox">Resaltar palabra · tiempo estimado</label>
        <details id="subAI">
          <summary>Transcribir la pista de voz</summary>
          <p>Whisper tiny · ≈67 MB la primera vez. Descarga desde <a href="https://huggingface.co/Xenova/whisper-tiny" target="_blank" rel="noreferrer">Hugging Face</a> y jsDelivr. El audio se procesa aquí, en la CPU. El navegador puede guardar el modelo en caché.</p>
          <p>Reemplaza el borrador. Revisa palabras y tiempos antes de aplicar.</p>
          <div class="subTools">
            <select id="subLang" aria-label="Idioma de la voz"><option value="spanish">Español</option><option value="portuguese">Portugués</option><option value="english">Inglés</option><option value="auto">Automático</option></select>
            <button type="button" id="subRun">Cargar y transcribir</button>
            <button type="button" id="subStop" hidden>Cancelar</button>
          </div>
          <div id="subProgress" hidden></div>
        </details>
      </section>
      <section class="subRight" aria-label="Tramos del montaje B">
        <div class="subTools">
          <button type="button" id="subImport">Importar SRT / VTT</button>
          <input type="file" accept=".srt,.vtt" id="subFile" hidden>
          <span class="space"></span>
          <button type="button" id="subSrt" aria-label="Descargar SRT">↓ SRT</button>
          <button type="button" id="subVtt" aria-label="Descargar VTT">↓ VTT</button>
        </div>
        <div class="subTools subCount"><strong id="subCount"></strong><span>Segundos del montaje B</span></div>
        <div id="subList"></div>
        <button type="button" id="subAdd">+ Añadir tramo desde el cursor</button>
        <div id="subMsg" role="status"></div>
        <div class="subTools subActions">
          <button type="button" id="subDismiss">Descartar</button>
          <button type="button" id="subApply" class="primary">Aplicar al montaje</button>
        </div>
      </section>
    </div>`;

  function open() {
    if(!st||busy||!data?.B)return;
    pause();
    const source=st,B=data.B,duration=st.duration,caption=st.caption||{};
    const position=caption.enabled&&caption.position>=50?'top':'bottom';
    const draft=clean(caption.subtitles,duration)||{items:[],style:'night',position,highlight:false};
    modal('Subtítulos',editorHTML);
    const dialog=document.getElementById('dialog'),root=document.getElementById('subEditor');
    const el=id=>root.querySelector('#sub'+id);
    const clock=el('Time'),sample=el('Sample'),list=el('List'),g=sample.getContext('2d');
    const soundtrack=new Audio(B.url),movie=document.createElement('video');
    const title=document.createElement('canvas');
    let time=limit(now||0,0,duration),endAt=duration,animation,box,worker,timer,pending=false,closed=false;
    let invalid=false,rows=[],generation=0;
    const msg=(text='',warn=false)=>{
      el('Msg').textContent=text;el('Msg').classList.toggle('subWarn',warn);
      el('Progress').hidden=!pending;el('Progress').textContent=pending?text:'';
    };
    const settings=()=>({...caption,subtitles:draft});
    dialog.classList.add('subDialog');
    clock.max=duration;
    soundtrack.volume=limit(Number(document.getElementById('master')?.value??80)/100,0,1);
    soundtrack.muted=muted;
    for(const k of ['style','position']) {
      const field=el(k[0].toUpperCase()+k.slice(1));
      field.value=draft[k];field.onchange=()=>{draft[k]=field.value;paint()};
    }
    el('Highlight').checked=draft.highlight;
    el('Highlight').onchange=e=>{draft.highlight=e.target.checked;paint()};

    function paint() {
      if(closed)return;
      const w=sample.width,h=sample.height;
      g.fillStyle='#11100f';g.fillRect(0,0,w,h);
      if(box&&movie.readyState>=2)g.drawImage(movie,box.x,box.y,box.w,box.h,0,0,w,h);
      if(caption.enabled)g.drawImage(title,0,0,w,h);
      draw(g,settings(),time);
      clock.value=time;el('Clock').value=time.toFixed(2).replace('.',',')+' s';
      for(const row of rows)row.el.classList.toggle('subNow',row.cue.start<=time&&time<row.cue.end);
    }
    function frame() {
      box=movie.videoWidth ? Ritmo.windowRect(movie,caption) : null;
      title.width=sample.width=640;
      title.height=sample.height=box?Math.round(640*box.h/box.w):360;
      if(caption.enabled)Ritmo.typeArt(title,caption);
      paint();
    }
    function sync(force=false) {
      if(!box||movie.readyState<1)return;
      const at=Math.min(movie.duration,StudioWeb.time(time,duration,data.project.duration));
      if(force||(!movie.seeking&&Math.abs(movie.currentTime-at)>.1))movie.currentTime=at;
    }
    function stop() {
      cancelAnimationFrame(animation);soundtrack.pause();movie.pause();
      el('Play').textContent='Reproducir';
    }
    function jump(t) {
      stop();time=limit(t,0,duration);sync(true);paint();
    }
    function tickPreview() {
      if(closed)return;
      time=Math.min(endAt,soundtrack.currentTime);
      sync();paint();
      if(time>=endAt-.012||soundtrack.ended){stop();return}
      animation=requestAnimationFrame(tickPreview);
    }
    function preview(begin,until=duration) {
      jump(begin);endAt=until;soundtrack.currentTime=time;
      if(box)movie.play().catch(()=>{});
      el('Play').textContent='Pausa';
      soundtrack.play().catch(e=>{if(!closed&&e.name!=='AbortError'){stop();msg('No se pudo reproducir la mezcla.',true)}});
      animation=requestAnimationFrame(tickPreview);
    }
    clock.oninput=()=>jump(Number(clock.value));
    el('Play').onclick=()=>soundtrack.paused?preview(time>duration-.02?0:time):stop();
    frame();
    if(B.video) {
      movie.muted=true;movie.playsInline=true;movie.preload='auto';
      movie.onloadedmetadata=()=>{frame();sync(true)};
      movie.onseeked=movie.onloadeddata=paint;
      movie.src=B.video;
    }
    function validate() {
      let end=0;
      invalid=false;
      for(const {cue,el:node} of rows){
        const ok=Number.isFinite(cue.start)&&Number.isFinite(cue.end)&&cue.start>=end&&cue.end>cue.start&&cue.end<=duration&&!!cue.text.trim();
        node.classList.toggle('subInvalid',!ok);
        if(!ok)invalid=true;
        if(Number.isFinite(cue.end))end=cue.end;
      }
      const count=draft.items.length;
      el('Count').textContent=count+(count===1?' tramo':' tramos')+' · '+duration+' s';
      el('Apply').disabled=pending||invalid||(!count&&!caption.subtitles);
      el('Apply').textContent=count?'Aplicar al montaje':'Quitar subtítulos';
      el('Vtt').disabled=el('Srt').disabled=!count||invalid;
      el('Add').disabled=pending||count>=maxItems||invalid;
      el('Import').disabled=pending;
      list.inert=pending;
      if(!pending){
        if(invalid)msg('Escribe el texto y comprueba que los tramos estén ordenados, sin solapes y dentro de la duración.',true);
        else if(count===0)msg(caption.subtitles?'Aplicar quitará los subtítulos.':'Importa un archivo, transcribe la voz o añade un tramo.');
        else if(draft.items.some(c=>c.text.length/(c.end-c.start)>20))msg('Lectura rápida. Prueba a acortar el texto o alargar el tramo.');
        else msg();
      }
    }
    function render() {
      list.replaceChildren();
      rows=draft.items.map((cue,i)=>{
        const node=document.createElement('div');node.className='subCue';
        node.innerHTML='<div class="subTools"><button type="button" class="subListen">▶ '+String(i+1).padStart(2,'0')+'</button>'+
          '<label>Inicio<input type="number" step=".001" min="0"></label><label>Fin<input type="number" step=".001" min="0"></label>'+
          '<button type="button" class="subRemove" aria-label="Eliminar tramo '+(i+1)+'">×</button></div>'+
          '<textarea rows="2" placeholder="Escribe lo que se oye…" aria-label="Texto del tramo '+(i+1)+'" maxlength="'+maxChars+'"></textarea>';
        const fields=node.querySelectorAll('input'),text=node.querySelector('textarea');
        for(const [j,key] of ['start','end'].entries()){
          const field=fields[j];field.max=duration;field.value=cue[key];
          field.setAttribute('aria-label',(j?'Fin':'Inicio')+' del tramo '+(i+1)+' en segundos');
          field.oninput=()=>{cue[key]=ms(field.valueAsNumber);validate();if(Number.isFinite(cue.start))jump(cue.start)};
        }
        text.value=cue.text;
        text.onfocus=()=>{if(Number.isFinite(cue.start))jump(cue.start)};
        text.oninput=()=>{cue.text=text.value;validate();paint()};
        const listen=node.querySelector('.subListen');
        listen.setAttribute('aria-label','Reproducir tramo '+(i+1));
        listen.onclick=()=>{if(cue.start>=0&&cue.start<cue.end&&cue.end<=duration)preview(cue.start,cue.end)};
        node.querySelector('.subRemove').onclick=()=>{stop();draft.items.splice(i,1);render()};
        list.append(node);
        return {cue,el:node,text};
      });
      validate();paint();
    }
    el('Add').onclick=()=>{
      const a=draft.items;
      function gap(cursor){
        let start=ms(cursor);
        for(let i=0;i<=a.length;i++){
          const end=ms(Math.min(start+2.5,a[i]?.start??duration));
          if(end-start>=.1)return {start,end,i};
          if(a[i])start=Math.max(start,a[i].end);
        }
      }
      const free=gap(time)||gap(0);
      if(!free){msg('No queda espacio. Acorta un tramo para añadir otro.',true);return}
      const {start,end,i}=free;
      a.splice(i,0,{start,end,text:''});render();rows[i].text.focus();
    };
    function replace(items,notice) {
      draft.items=items;render();jump(items[0].start);list.scrollTop=0;msg(notice);
    }
    el('Import').onclick=()=>el('File').click();
    el('File').onchange=async e=>{
      const f=e.target.files[0];e.target.value='';if(!f)return;
      try{
        if(f.size>524288||!/[.](srt|vtt)$/i.test(f.name))throw Error();
        const loaded=parse(await f.text(),duration);
        if(closed)return;
        if(!loaded)throw Error();
        replace(loaded.items,'Importación en texto plano. Se ajustan los solapes y se omiten los tiempos fuera del montaje.');
      }catch{if(!closed)msg('Elige un SRT o VTT en UTF-8 de hasta 512 KB con tramos dentro del montaje.',true)}
    };
    function save(ext){
      const file=new Blob([serialize(draft,ext)],{type:ext==='vtt'?'text/vtt;charset=utf-8':'application/x-subrip;charset=utf-8'});
      const url=URL.createObjectURL(file);
      download(url,'MusicGenia-B-'+duration+'s.'+ext);setTimeout(()=>URL.revokeObjectURL(url),30000);
    }
    el('Srt').onclick=()=>save('srt');
    el('Vtt').onclick=()=>save('vtt');
    el('Dismiss').onclick=()=>dialog.close();
    el('Apply').onclick=()=>{
      if(st!==source||busy||pending||invalid)return;
      stop();
      const subtitles=clean(draft,duration);
      edit({...source,caption:{...caption,subtitles}},subtitles?'Subtítulos aplicados':'Subtítulos retirados');
    };
    function finishASR(message,warn=false) {
      generation++;
      clearTimeout(timer);
      worker?.terminate();worker=null;pending=false;
      if(closed)return;
      el('Run').hidden=false;el('Stop').hidden=true;el('Lang').disabled=false;
      validate();msg(message,warn);
    }
    el('Stop').onclick=()=>finishASR('Transcripción cancelada. El borrador sigue intacto.');
    el('Run').onclick=async()=>{
      if(pending)return;
      if(window.Directors?.active()){msg('Desactiva el modelo del asistente para liberar memoria antes de transcribir.',true);return}
      stop();pending=true;
      const run=++generation;
      el('Run').hidden=true;el('Stop').hidden=false;el('Lang').disabled=true;validate();
      msg('Comprobando la pista de voz…');
      try{
        const samples=await speech(B.stems[1]);
        if(closed||!pending||generation!==run)return;
        if(!samples){finishASR('No se oye la pista de voz de B. Actívala o importa un archivo con diálogo.',true);return}
        const w=worker=new Worker(workerURL,{type:'module',name:'music-subtitles'});
        const fallback=()=>{if(worker===w)finishASR('No se pudo transcribir. Comprueba la red y la memoria o importa un SRT.',true)};
        timer=setTimeout(fallback,300000);
        w.onerror=w.onmessageerror=fallback;
        w.onmessage=({data:r})=>{
          if(worker!==w)return;
          if(r.type==='progress')msg('Preparando Whisper · '+r.pct+' %');
          else if(r.type==='ready')msg('Transcribiendo la voz en la CPU…');
          else if(r.type==='done'){
            const items=fromWhisper(r,duration);
            if(!items.length){finishASR('No se reconoció diálogo. Prueba otro idioma.',true);return}
            finishASR('');replace(items,'Borrador de Whisper. Revisa el texto y los tiempos estimados antes de aplicar.');
          }else fallback();
        };
        msg('Cargando Whisper tiny…');
        w.postMessage({samples,language:el('Lang').value},[samples.buffer]);
      }catch{if(!closed&&run===generation)finishASR('No se pudo preparar la voz para Whisper.',true)}
    };
    dialog.addEventListener('close',()=>{
      closed=true;stop();finishASR();dialog.classList.remove('subDialog');
      for(const media of [movie,soundtrack]){
        media.onloadedmetadata=media.onseeked=media.onloadeddata=null;media.removeAttribute('src');media.load();
      }
      root.remove();
    },{once:true});
    render();
  }
  globalThis.Subtitles=Object.freeze({open,draw,resize,clean,parse,serialize});
})();
