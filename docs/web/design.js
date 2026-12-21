/* Both faces control the same player and the same project. */
'use strict';
const StudioSkin=(()=>{
 const intro=$('intro'),body=document.body;
 const choices=all('[data-choose]');
 function clock(){
  if(!st||body.dataset.skin!=='retro')return;
  const ticks=Math.round(now*100);
  txt('ledTime',String(Math.floor(ticks/6000)).padStart(2,'0')+':'+String(Math.floor(ticks/100)%60).padStart(2,'0'));
  txt('centis',String(ticks%100).padStart(2,'0'));
  $('retroSeek').value=now;
  $('retroSeek').style.setProperty('--pos',(now/st.duration*100)+'%')
 }
 function track(name,bpm,version){
  txt('ledSong',name);$('ledSong').title=name;
  txt('ledTempo',bpm?bpm+' BPM':'LIBRE');txt('ledGain',version.stats.lufs.toFixed(1)+' LUFS');
  $('retroSeek').max=st.duration;
  $('seekLabels').innerHTML=Array.from({length:5},(_,i)=>'<span>'+Number((i*st.duration/4).toFixed(1))+'</span>').join('');
  clock();window.Spectrum?.draw()
 }
 function apply(skin){
  body.dataset.skin=skin==='retro'?'retro':'current';
  choices.forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.choose===body.dataset.skin)));
  const currentName=body.dataset.skin==='retro'?'Onda 98':'Ritmo';
  document.title='MusicGenia · '+currentName;
  $('designs').title='Cambiar diseño · '+currentName;
  $('designs').setAttribute('aria-label','Cambiar diseño. Mesa actual, '+currentName);
  document.querySelector('meta[name=theme-color]').content=body.dataset.skin==='retro'?'#272c40':'#101113';
  if(st){
   clock();draw();Ritmo.clock(true);window.Spectrum?.draw();window.dispatchEvent(new Event('deckchange'))
  }
 }
 function open(){
  toggleShelf(false);
  if(st&&active)pause();
  $('skipIntro').checked=!!getStore('skipIntro',false);
  intro.showModal();intro.scrollTop=0;
  choices.find(b=>b.dataset.choose===body.dataset.skin)?.focus({preventScroll:true})
 }
 function init(){
  apply(getStore('design','current'));
  click('designs',open);click('welcomeClose',()=>intro.close());
  $('skipIntro').onchange=()=>store('skipIntro',$('skipIntro').checked);
  choices.forEach(b=>b.onclick=()=>{
   store('design',b.dataset.choose);
   apply(b.dataset.choose);intro.close()
  });
  $('retroSeek').oninput=e=>{
   if(!st||busy)return;
   const t=+e.target.value;
   pause();looping=false;Ritmo.finishReview();seek(t)
  };
  if(!getStore('skipIntro',false))open()
 }
 // Canvas colours only. Exported graphics have their own user-selected palettes.
 const current={wave:['#ff7248','#a7afbc','#fff4e8'],tracks:['#ff7248','#fff4e8','#8cc8fa'],light:'#fff4e8',pad:'#8cc8fa'};
 const retro={wave:['#7fffd0','#79bfae','#ffbd68'],tracks:['#7fffd0','#ffbd68','#b4bbff'],light:'#e4fff5',pad:'#b4bbff'};
 const signals=()=>body.dataset.skin==='retro'?retro:current;
 const palette=()=>signals().wave;
 return {init,clock,track,palette,signals}
})();
