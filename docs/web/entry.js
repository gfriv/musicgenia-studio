// The record sleeve is a short, opt-in preview. It never replaces the open project.
(()=>{
 'use strict';
 const intro=$('intro'),song=$('themeSong'),button=$('previewSong'),pick=$('introImport');
 const bars=button.querySelector('.cueBars');
 // Niveles de los 36 segmentos de la pista original de Brava.
 const levels=[92,86,91,84,94,87,95,80,76,90,90,86,87,96,89,96,71,64,92,87,91,85,94,88,94,82,77,90,90,86,87,96,88,56,13,12];
 for(let i=0;i<levels.length;i++){
  const bar=document.createElement('i');
  bar.style.setProperty('--y',levels[i]+'%');
  bar.style.setProperty('--n',(-.5+.03*(i%13))+'s');bars.append(bar)
 }
 function show(playing){
  button.setAttribute('aria-pressed',String(playing));
  button.setAttribute('aria-label',playing?'Pausar Brava':'Escuchar Brava');
  button.querySelector('small').textContent=playing?'Pausar el tema':'Escuchar el tema';
  button.querySelector('.cuePlay').innerHTML=icon(playing?'pause':'play');icons()
 }
 function progress(){
  const elapsed=song.currentTime;
  const n=song.duration>0 ? elapsed/song.duration*levels.length : 0;
  for(let i=0;i<levels.length;i++)bars.children[i].classList.toggle('heard',i<n);
  if(!song.paused&&Number.isFinite(song.duration)){
   const stamp=t=>'0:'+String(Math.floor(t)).padStart(2,'0');
   button.querySelector('small').textContent=stamp(elapsed)+' / '+stamp(song.duration)
  }
 }
 song.ontimeupdate=progress;
 song.volume=.66;
 song.onplaying=()=>{show(true);progress()};
 song.onpause=()=>show(false);
 button.onclick=async()=>{
  if(!song.paused){song.pause();return}
  try{await song.play()}catch(err){
   if(err.name!=='AbortError')button.querySelector('small').textContent='Reintentar'
  }
 };
 function stop(){song.pause();if(song.readyState)song.currentTime=0;progress()}
 intro.addEventListener('close',()=>{stop();intro.classList.remove('byKeyboard')});
 intro.addEventListener('keydown',e=>{if(e.key==='Tab')intro.classList.add('byKeyboard')});
 intro.addEventListener('pointerdown',()=>intro.classList.remove('byKeyboard'));
 intro.addEventListener('click',event=>{if(event.target.closest('#introAbout,.phoneLink'))stop()});
 document.addEventListener('visibilitychange',()=>{if(document.hidden)stop()});
 const ready=()=>{pick.disabled=busy||!st;pick.title=pick.disabled?'Abriendo el editor…':'Importar vídeo o música'};
 new MutationObserver(ready).observe(document.body,{attributes:true,attributeFilter:['aria-busy']});
 ready();
 pick.onclick=()=>{
  if(!st||busy)return;
  intro.close('about-action');$('import').click()
 }
})();
