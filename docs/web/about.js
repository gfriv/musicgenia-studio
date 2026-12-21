/* A short introduction shared by the welcome screen, the two desks and Clips. */
'use strict';
window.MGAbout=(()=>{
 const panel=$('about'),movie=$('aboutMovie'),intro=$('intro');
 const examples={
  sonido:['Brava','Un MP3 mueve el vinilo, la carretera y el casete al ritmo de la canción.'],
  montaje:['Azotea Club','Un vídeo de la azotea cambia de estilo al compás de la música.']
 };
 let here,ready=false;
 function demo(key){
  movie.pause();
  for(const button of panel.querySelectorAll('[data-example]')){
   button.setAttribute('aria-pressed',String(button.dataset.example===key))
  }
  $('demoError').hidden=true;
  const [name,description]=examples[key];
  movie.setAttribute('aria-label',name+' · Ejemplo de seis segundos con música instrumental');
  txt('demoCaption',description);
  movie.preload='auto';
  movie.src='clips/'+key+'.mp4';
  movie.load()
 }
 function actions(){
  const inClips=$('clips').open;
  $('aboutClips').querySelector('span').textContent=inClips?'Volver a Clips':'Abrir Clips';
  $('aboutImport').hidden=$('aboutGuide').hidden=inClips;
  for(const b of panel.querySelectorAll('.aboutActions button'))b.disabled=!ready||!st||busy
 }
 function open(origin){
  if(panel.open)return;
  here=origin||document.activeElement;
  if($('clips').open)window.Clips.pause();
  if(st&&active)pause();
  toggleShelf(false);
  actions();
  panel.querySelector('details').open=true;
  panel.showModal();
  panel.scrollTop=0;
  demo('sonido');
  for(const el of all('[aria-controls="about"]'))el.setAttribute('aria-expanded','true')
 }
 function leave(){
  movie.pause();panel.close()
 }
 function use(action){
  if(!st||busy)return;
  const already=$('clips').open;
  leave();
  if(already)return;
  if(intro.open)intro.close('about-action');
  if(action==='clips')window.Clips.open();
  if(action==='import')$('import').click();
  if(action==='help')$('help').click()
 }
 new MutationObserver(()=>{if(panel.open)actions()})
  .observe(document.body,{attributes:true,attributeFilter:['aria-busy']});
 panel.addEventListener('keydown',e=>e.stopPropagation());
 for(const event of ['dragover','drop'])panel.addEventListener(event,e=>{e.preventDefault();e.stopPropagation()});
 panel.addEventListener('close',()=>{
  if(panel.open)return;
  movie.pause();movie.removeAttribute('src');movie.load();
  for(const el of all('[aria-controls="about"]'))el.setAttribute('aria-expanded','false');
  if(!document.querySelector('dialog[open]:not(#intro)')&&here?.isConnected)here.focus({preventScroll:true})
 });
 panel.addEventListener('click',e=>{
  if(e.target!==panel)return;
  const r=panel.getBoundingClientRect();
  if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)leave()
 });
 movie.onerror=()=>{if(panel.open&&movie.hasAttribute('src'))$('demoError').hidden=false};
 panel.querySelectorAll('[data-example]').forEach(b=>b.onclick=()=>demo(b.dataset.example));
 for(const b of all('[aria-controls="about"]'))b.addEventListener('click',()=>open(b));
 for(const b of all('.phoneLink'))b.onclick=()=>{
  movie.pause();$('phoneInfo').showModal()
 };
 $('phoneInfo').addEventListener('keydown',e=>e.stopPropagation());
 click('closeAbout',leave);
 click('aboutClips',()=>use('clips'));
 click('aboutImport',()=>use('import'));
 click('aboutGuide',()=>use('help'));
 return {start(){
  ready=true;
  if(panel.open)actions();
  else if(location.hash==='#que-es')open(intro.open?$('introAbout'):$('aboutBtn'))
 }}
})();
