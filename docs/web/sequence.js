/* Non-destructive visual arrangement. The soundtrack always follows the
   original mix. Scene boundaries are frame offsets inside the selected clip. */
'use strict';
window.Sequence=(()=>{
 const art=ClipArt;
 const grid=t=>Math.round(t*25)/25;
 const transitions=['cut','mix','push','iris'];
 const paces=['slow','beat','fast'];
 const valid=(xs,x,def)=>xs.includes(x)?x:def;
 const number=(x,lo,hi,def)=>Number.isFinite(x)?Math.max(lo,Math.min(x,hi)):def;
 const str=(s,n)=>typeof s==='string'?s.slice(0,n):'';
 const gap=.32;
 function clean(input,o,video){
  const q=input||{},scenes=[],allowed=art.styles(video);
  if(Array.isArray(q.scenes))for(const x of q.scenes.slice(0,12)){
   if(!x||!Number.isFinite(x.at))continue;
   const at=scenes.length?grid(x.at):0;
   if(at>o.duration-gap+.00001||scenes.length&&at-scenes.at(-1).at<gap-.00001)continue;
   const scene={at,style:valid(allowed,x.style,o.style),reason:str(x.reason,32)||'Edición manual',
    focus:number(x.focus,0,100,o.focus),palette:Math.round(number(x.palette,0,art.colors.length-1,o.palette)),
    transition:valid(transitions,x.transition,'cut')};
   if(x.words&&typeof x.words==='object')scene.words={title:str(x.words.title,36),line:str(x.words.line,38)};
   scenes.push(scene)
  }
  return {enabled:q.enabled===true&&!!scenes.length,scenes,
   seed:Math.floor(number(q.seed,0,9999,0)),pace:valid(paces,q.pace,'beat')}
 }
 function applyPlan(o,m){
  const d=o.director;
  const markers=Arrange.plan(m,{start:o.start,duration:o.duration,pace:d.pace,seed:d.seed});
  const variants=m.video?[
   ['cover','film','echo','split','cover','film','split','echo'],
   ['film','cover','tape','echo','split','vinyl','cover','film'],
   ['echo','split','drive','cover','film','orbit','echo','cover']
  ]:[
   ['vinyl','drive','tape','orbit','pulse','vinyl','print','drive'],
   ['drive','orbit','pulse','tape','drive','vinyl','orbit','pulse'],
   ['tape','vinyl','print','drive','orbit','pulse','tape','orbit']
  ];
  const order=variants[d.seed%variants.length];
  const base=order.indexOf(o.style);
  const colors=[[0,1,3,2],[1,0,5,3],[2,4,3,5],[3,2,1,4],[4,2,5,0],[5,4,1,2]][o.palette];
  const scenes=[];
  markers.forEach((point,i)=>{
   let style=i===0&&d.seed===0?o.style:order[(i+Math.max(0,base)+d.seed)%order.length];
   if(style===scenes.at(-1)?.style)style=order.find(v=>v!==style);
   const transition=d.pace==='slow'?'mix':d.pace==='fast'?'cut':i%3===2?'push':i%3===1?'mix':'cut';
   scenes.push({at:point.at,reason:point.reason,style,transition,focus:o.focus,palette:colors[Math.floor((i+1)/2)%colors.length]})
  });
  if(!scenes.length)scenes.push({at:0,style:o.style,focus:o.focus,reason:'Inicio',palette:o.palette,transition:'cut'});
  d.scenes=scenes;d.enabled=true
 }
 function fit(o,old){
  if(old===o.duration||!o.director?.scenes.length)return;
  // Preserve custom titles and art when switching between delivery lengths.
  const scenes=o.director.scenes,ratio=o.duration/old;
  const limit=Math.floor(o.duration/gap+1e-5);
  scenes.splice(limit);
  for(let i=1;i<scenes.length;i++){
   const max=Math.floor((o.duration-gap*(scenes.length-i))*25+.00001)/25;
   scenes[i].at=grid(Math.min(max,Math.max(scenes[i-1].at+gap,scenes[i].at*ratio)));
   scenes[i].reason='Duración ajustada'
  }
 }
 const list=o=>o.director?.enabled?o.director.scenes:[];
 function index(o,t){
  const entries=list(o);
  for(let i=entries.length-1;i>=0;i--)if(t-o.start+.000001>=entries[i].at)return i;
  return entries.length?0:-1
 }
 function get(o,t){return list(o)[index(o,t)]||o}
 function opts(o,entry){
  if(o===entry)return o;
  return {...o,...entry,...entry.words}
 }
 function needsVideo(o){return o.director?.enabled?list(o).some(x=>art.isVideo(x.style)):art.isVideo(o.style)}
 function cut(o,k){return list(o)[k+1]?.at??o.duration}
 const buffers=new WeakMap();
 function buffer(g,entry){
  let bank=buffers.get(g.canvas);
  if(!bank){bank=[];buffers.set(g.canvas,bank)}
  const key=entry.style+'-'+entry.palette;
  let i=bank.findIndex(item=>item.key===key);
  const item=i>=0?bank.splice(i,1)[0]:bank.length>=3?bank.shift():{c:document.createElement('canvas')};
  item.key=key;bank.push(item);
  if(item.c.width!==g.canvas.width||item.c.height!==g.canvas.height){item.c.width=g.canvas.width;item.c.height=g.canvas.height}
  return item.c.getContext('2d',{alpha:false})
 }
 function draw(g,v,t,o,envelope,caption){
  const i=index(o,t);
  if(i<0){art.draw(g,v,t,o,envelope,caption);return}
  const entries=list(o),entry=entries[i],before=entries[i-1];
  const duration=cut(o,i)-entry.at;
  const elapsed=t-o.start-entry.at;
  const fade=Math.min(duration*.38,entry.transition==='mix'?.32:.24);
  const mix=i&&entry.transition!=='cut'&&elapsed<fade;
  const w=g.canvas.width,h=g.canvas.height;
  const setting=opts(o,entry);
  const layer=x=>{
   const target=buffer(g,x);
   art.draw(target,v,t,x,envelope,null,true);
   return target.canvas
  };
  if(mix){
   const f=Math.max(0,Math.min(1,elapsed/fade)),u=f*f*(3-2*f);
   const a=layer(before),b=layer(entry);
   g.save();
   if(entry.transition==='push'){
    const dx=Math.round(u*w);
    g.drawImage(a,-dx,0);g.drawImage(b,w-dx,0)
   }else{
    g.drawImage(a,0,0);
    if(entry.transition==='iris'){
     g.beginPath();g.arc(w/2,h/2,.501*Math.hypot(w,h)*u,0,Math.PI*2);g.clip()
    }else g.globalAlpha=u;
    g.drawImage(b,0,0)
   }
   g.restore()
  }else g.drawImage(layer(entry),0,0);
  // One text pass gives stable lettering across dissolves and avoids double subtitles.
  art.titles(g,t,setting,envelope(t),caption)
 }
 return {index,get,opts,needsVideo,list,cut,clean,fit,applyPlan,draw,gap,grid}
})();
