/* .ritmo v1. A small UTF-8 manifest followed by the unmodified media.
   Blob slicing keeps long videos out of the JS heap. No remote references. */
'use strict';
window.ProjectFile=(()=>{
 const magic='RITMO01\n',maxJSON=8*1024*1024;
 const slots=['source','track','track2','track3','voice','fx'];
 const choices=['clean','music','stems'];
 function check(ok,msg='El proyecto está incompleto o tiene datos incompatibles.'){
  if(!ok)throw Error(msg)
 }
 const array=(a,n)=>{if(a==null)return [];check(Array.isArray(a)&&a.length<=n);return a};
 const string=(s,n)=>{check(typeof s==='string'&&s.length<=n);return s};
 const choice=(v,options,fallback)=>v==null?fallback:(check(options.includes(v)),v);
 function number(v,lo,hi){
  check(Number.isFinite(v)&&v>=lo-.00001&&v<=hi+.00001);return clamp(v,lo,hi)
 }
 const known=k=>k==='azotea'||Object.hasOwn(titles,k);
 function caption(c,d){
  if(!c)return null;
  const value={enabled:c.enabled===true,main:string(c.main??'',30),line:string(c.line??'',32),
   position:number(c.position??72,32,78),aspect:choice(c.aspect,['original','story','square','post','wide'],'original'),
   focus:number(c.focus??50,0,100),style:choice(c.style,['sun','fire','ice'],'sun')};
  if(c.subtitles){
   value.subtitles=window.Subtitles?.clean(c.subtitles,d);
   check(value.subtitles,'No se han podido leer los subtítulos.')
  }
  return value
 }
 function regionState(s,d){
  const start=number(s.start,0,d-.25),end=number(s.end,start+.25,d);
  function regions(arr,edits){
   return array(arr,600).map(z=>{
    check(Array.isArray(z)&&z.length===3);
    const a=number(z[0],0,d),b=number(z[1],a,d);
    return [a,b,edits?choice(z[2],[1,2,3,11,12],1):number(z[2],-18,8)]
   })
  }
  const padHits=array(s.padHits,64).map(h=>({time:number(h.time,0,d),kind:choice(h.kind,['hit','rise','pause','end'],'hit')}));
  return {start,end,padHits,edits:regions(s.edits,true),automation:regions(s.automation,false),
   markers:array(s.markers,2000).map(t=>number(t,0,d))}
 }
 function clean(s,p){
  const d=number(s.duration,5,p.duration);
  check([p.duration,15,10,6].includes(d));
  const obj={key:p.key,duration:d,...regionState(s,d),caption:caption(s.caption,d),cuts:{}};
  if(s.clip&&window.Clips)obj.clip=window.Clips.sanitize(s.clip,d,!!p.video);
  const ranges={energy:[0,100],seed:[0,10000000],gain:[-24,8],lift:[-18,8],duck:[0,24],
   voiceGain:[-24,8],fxGain:[-24,8],tempo:[0,180],swing:[0,60],fadeIn:[0,5],fadeOut:[0,5],
   offsetFrames:[-50,50],warmth:[0,100],width:[0,100],songStart:[0,60]};
  for(const [k,bounds] of Object.entries(ranges))if(s[k]!=null)obj[k]=number(s[k],...bounds);
  for(const k of ['musicOff','voiceOff','fxOff','alt','fitMusic'])obj[k]=s[k]===true;
  obj.engine=choice(s.engine,['score','track','ace'],'score');
  check(obj.engine!=='ace'||p.key==='car');
  obj.solo=choice(s.solo,['','music','voice','fx'],'');
  obj.texture=choice(s.texture,['original','acoustic','pulse','ambient','minimal'],'original');
  obj.styleOverride=choice(s.styleOverride,['',...Object.keys(genres)],'');
  obj.trackKey=choice(s.trackKey,['track','track2','track3'],'track');
  if(obj.engine==='track')check(p.files?.[obj.trackKey]);
  for(const len of [p.duration,15,10,6]){
   const cut=s.cuts?.[len];if(!cut||len>p.duration)continue;
   obj.cuts[len]=regionState(cut,len);
   if(cut.subtitles)obj.cuts[len].subtitles=window.Subtitles?.clean(cut.subtitles,len)
  }
  return obj
 }
 function save(){
  if(!st||busy)return;
  try{
   const p=data.project,materials=known(p.key)?[]:p.materials;
   check(materials,'No se localizaron los archivos originales. Vuelve a importarlos.');
   const info={demo:known(p.key)?p.key:null,mode:p.inputMode,style:p.style,title:p.title,duration:p.duration,
    position:now,view:document.body.dataset.mode,state:st,
    takes:known(p.key)?[]:(saved['takes-'+st.key]||[]),
    shots:p.shots||null,files:materials.map(({slot,file})=>({slot,name:file.name,type:file.type,size:file.size}))};
   const body=new TextEncoder().encode(JSON.stringify(info));
   check(body.length<=maxJSON,'El proyecto contiene demasiadas tomas. Elimina las que no necesites.');
   const length=new DataView(new ArrayBuffer(4));length.setUint32(0,body.length,true);
   const archive=new Blob([magic,length,body,...materials.map(x=>x.file)],{type:'application/octet-stream'});
   const u=URL.createObjectURL(archive);
   download(u,p.title.replace(/[^A-Z0-9À-ÿ_-]/gi,'_')+'.ritmo');setTimeout(()=>URL.revokeObjectURL(u),60000);
   $('dialog').close();toggleShelf(false);note('Proyecto preparado · '+(archive.size/1e6).toFixed(2)+' MB')
  }catch(e){note(e.message)}
 }
 function confirmSave(){
  if(!st||busy)return;
  const p=data.project,files=known(p.key)?[]:p.materials||[],mb=files.reduce((sum,m)=>sum+m.file.size,0)/1e6;
  modal('Guardar proyecto','<div class="fileSummary">'+icon('package')+'<div><b>'+esc(p.title)+'.ritmo</b><p>Montaje B · '+st.duration+' s'+(mb?' · '+mb.toFixed(1)+' MB':'')+'</p></div></div>'+
   (mb?'<p>La copia incluye los archivos originales completos, incluso el material recortado y las pistas silenciadas. Incluye también tus tomas guardadas. Si solo quieres enseñar el resultado, exporta el vídeo.</p>':
    '<p>Se guardan los ajustes de este montaje. Al abrirlo se recuperará el material de la biblioteca de MusicGenia.</p>')+
   '<p>Abre el archivo en este navegador o arrástralo a MusicGenia en otro equipo para seguir editando.</p>'+
   '<button class="primary" id="downloadProject">'+icon('download')+'Descargar .ritmo</button>');
  click('downloadProject',save)
 }
 async function decode(file){
  check(file.size>12&&await file.slice(0,8).text()===magic,'Elige un proyecto .ritmo de MusicGenia.');
  const size=new DataView(await file.slice(8,12).arrayBuffer()).getUint32(0,true);
  check(size>0&&size<=maxJSON&&size+12<=file.size);
  let info;
  try{info=JSON.parse(await file.slice(12,12+size).text())}catch{throw Error('No se puede leer esta copia.')}
  check(info&&info.state&&Array.isArray(info.files));
  let p,cursor=12+size;
  if(info.demo){
   check(known(info.demo)&&!info.files.length&&file.size===cursor);
   p=library.find(item=>item.key===info.demo);check(p,'Vuelve a abrir la aplicación para cargar este ejemplo.')
  }else{
   const form=new FormData();
   form.set('mode',choice(info.mode,choices,'clean'));
   form.set('style',choice(info.style,Object.keys(genres),'travel'));
   for(const f of array(info.files,slots.length)){
    check(slots.includes(f.slot)&&!form.has(f.slot));
    const size=number(f.size,1,file.size-cursor);
    check(Number.isSafeInteger(size));
    const type=string(f.type||'',128),name=string(f.name,512);
    check(!type||/^(audio|video)\//i.test(type)||type==='application/octet-stream');
    form.set(f.slot,file.slice(cursor,cursor+size,type),name);cursor+=size
   }
   check(file.size===cursor&&info.files.length);
   p=await StudioWeb.localFile(form);
   p.shots=info.shots?array(info.shots,600).map(x=>number(x,0,p.duration)).sort((a,b)=>a-b):null
  }
  try{
   check(Math.abs(p.duration-number(info.duration,5,60))<.021,'La duración del archivo no coincide con el proyecto.');
   const state=clean(info.state,p);
   const takes=array(info.takes,12).map(t=>({title:string(t.title,38),s:clean(t.s,p)}));
   return {p,state,takes,position:number(info.position,0,state.duration),view:choice(info.view,['seq','keys','studio'],'seq')}
  }catch(err){
   if(!info.demo)StudioWeb.release(p);throw err
  }
 }
 async function open(file){
  if(!file||busy)return;
  toggleShelf(false);
  const loaded=await job('Abriendo proyecto',()=>decode(file));
  if(!loaded)return;
  const {p,state,takes,position,view}=loaded;
  if(known(p.key)){
   if(st.key!==p.key)await loadProject(p.key);
   if(st.key!==p.key)return;
   await edit(state,'Proyecto recuperado')
  }else{
   library.unshift(p);session[p.key]={st:state};saved['takes-'+p.key]=takes;
   await loadProject(p.key)
  }
  if(st.key!==p.key)return;
  looping=false;Ritmo.finishReview();Ritmo.mode(view);seek(position);
  note('Proyecto abierto · '+p.title)
 }
 function pick(){toggleShelf(false);$('projectInput').value='';$('projectInput').click()}
 function attach(){
  click('openProject',pick);click('saveProject',confirmSave);
  $('projectInput').onchange=e=>open(e.target.files[0]);
  document.addEventListener('keydown',e=>{
   if(!(e.ctrlKey||e.metaKey)||e.altKey||e.shiftKey||$('dialog').open||$('intro').open||busy||!st)return;
   if(e.key.toLowerCase()==='s'){e.preventDefault();confirmSave()}
   if(e.key.toLowerCase()==='o'){e.preventDefault();pick()}
  })
 }
 return {attach,confirmSave,pick,open,decode}
})();
