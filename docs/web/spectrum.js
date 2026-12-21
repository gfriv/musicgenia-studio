// Read-only LED spectrum. One complex FFT contains the two real channels.
// The measured signal is the sum of the active stems before master limiting.
(() => {
  'use strict';
  const N=4096, rate=48000;
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  let canvas, g, observer, scheduled=0, lastTime=0, lastPosition=-1, lastVersion;
  let re, im, cosine, sine, order, hann, bands, values, peaks, hold;
  let width=0, height=0, columns=0, rows=0, ratio=0, background;
  const clamp=(n,lo,hi)=>Math.max(lo,Math.min(hi,n));
  const enabled=()=>!document.hidden && document.body?.dataset.skin==='retro';

  function prepareFFT() {
    re=new Float32Array(N); im=new Float32Array(N);
    hann=new Float32Array(N); order=new Uint16Array(N);
    cosine=new Float32Array(N/2); sine=new Float32Array(N/2);
    for (let k=0;k<N;k++) {
      const theta=2*Math.PI*k/N;
      hann[k]=.5-.5*Math.cos(theta);
      if (k<N/2) { cosine[k]=Math.cos(theta); sine[k]=-Math.sin(theta); }
      order[k]=(order[k>>1]>>1)|((k&1)*(N>>1));
    }
  }

  function measure(stems,t) {
    const length=stems[0][0].length;
    const first=clamp(Math.round(t*rate)-N/2,0,Math.max(0,length-N));
    re.fill(0); im.fill(0);
    for (const pair of stems) {
      if (!pair?.[0]) continue;
      const l=pair[0], r=pair[1]||l, count=Math.min(N,l.length-first,r.length-first);
      for (let j=0;j<count;j++) {
        const k=order[j];
        re[k]+=l[first+j]*hann[j];
        im[k]+=r[first+j]*hann[j];
      }
    }
    for (let size=2;size<=N;size*=2) {
      const half=size/2, step=N/size;
      for (let i=0;i<N;i+=size) for (let j=0;j<half;j++) {
        const a=i+j, b=a+half, k=j*step;
        const x=re[b]*cosine[k]-im[b]*sine[k], y=re[b]*sine[k]+im[b]*cosine[k];
        re[b]=re[a]-x; im[b]=im[a]-y;
        re[a]+=x; im[a]+=y;
      }
    }
  }

  function resize(w,h,dpr) {
    width=w; height=h; ratio=dpr;
    canvas.width=Math.round(width*dpr);
    canvas.height=Math.round(height*dpr);
    g.setTransform(canvas.width/w,0,0,canvas.height/h,0,0);
    columns=w<168?30:36;
    rows=h<43?9:12;
    bands=new Uint16Array(columns+1);
    for(let i=0;i<=columns;i++) {
      const hz=35*Math.pow(18000/35,i/columns);
      bands[i]=Math.max(Math.round(hz*N/rate),i?bands[i-1]+1:1);
    }
    values=new Float32Array(columns); peaks=values.slice(); hold=values.slice();
    background=g.createLinearGradient(0,0,0,h);
    background.addColorStop(0,'#101e1c'); background.addColorStop(.5,'#06110f');
    background.addColorStop(1,'#0c1917');
    lastTime=0;
  }

  function paint(time,version,position,running) {
    const w=canvas.clientWidth,h=canvas.clientHeight,dpr=Math.min(3,devicePixelRatio||1);
    if (w<10 || h<8) return;
    if (!re) prepareFFT();
    if (w!==width || h!==height || dpr!==ratio) resize(w,h,dpr);
    const dt=clamp((time-lastTime)/1000,0,.25);
    const jump=!running || reduced.matches || !lastTime || lastVersion!==version ||
      Math.abs(position-lastPosition-dt)>.16;
    if (!running && lastVersion===version && lastPosition===position && lastTime) return;
    measure(version.stems,position);
    lastTime=time; lastVersion=version; lastPosition=position;
    const dx=(w-4)/columns, dy=(h-4)/rows;
    g.fillStyle=background; g.fillRect(0,0,w,h);
    g.fillStyle='#38625638';
    for (let j=0;j<columns;j+=3) g.fillRect(2+j*dx,0,.6,h);
    for (let j=0;j<rows;j+=3) g.fillRect(0,h-2-j*dy,w,.6);
    for (let i=0;i<columns;i++) {
      // Sum mirrored bins so opposite-polarity stereo never vanishes.
      let energy=0;
      for (let k=bands[i];k<bands[i+1];k++)
        energy+=re[k]**2+im[k]**2+re[N-k]**2+im[N-k]**2;
      const db=10*Math.log10(energy*4/(N*N)+1e-14);
      const value=clamp((db+62+7*i/columns)/53,0,1);
      const decay=Math.exp(-dt/(value>values[i] ? .025 : .16));
      values[i]=jump?value:value+(values[i]-value)*decay;
      if (jump || values[i]>=peaks[i]) { peaks[i]=values[i]; hold[i]=.22; }
      else if ((hold[i]-=dt)<=0) peaks[i]=Math.max(values[i],peaks[i]-.7*dt);
      const level=Math.round(values[i]*rows), peak=Math.round(peaks[i]*rows);
      const x=Math.round((2+i*dx)*dpr)/dpr;
      const right=Math.round((2+(i+1)*dx)*dpr)/dpr;
      for (let j=0;j<rows;j++) {
        const y=h-2-(j+1)*dy;
        const hot=j>=rows-2, warm=j>=rows-4, tip=peak===j+1;
        const on=j<level || tip;
        g.fillStyle=!on?(hot?'#402922':warm?'#393624':'#18312b'):
          hot?(tip?'#ff8b63':'#ff5135'):warm?(tip?'#ffdf86':'#ffbd68'):
          tip?'#e4fff5':j>=rows/2?'#7fffd0':'#57e6b3';
        g.fillRect(x,y,Math.max(1,right-x-1.25),Math.max(1,dy-1));
      }
    }
  }

  function tick(time) {
    scheduled=0;
    if (!enabled() || !canvas || typeof st==='undefined' || !st) return;
    const version=data?.[which];
    if (!version?.stems?.[0]?.[0]) return;
    if (reduced.matches && active && lastVersion===version) return;
    const running=active && !reduced.matches;
    if (!running || time-lastTime>=1000/30) paint(time,version,now,running);
    if (running) draw();
  }
  function draw() {
    if (!enabled()) { lastVersion=null; lastTime=0; return; }
    if (!scheduled) scheduled=requestAnimationFrame(tick);
  }
  function mount() {
    canvas=document.getElementById('ledScope');
    if (!canvas) return;
    g=canvas.getContext('2d',{alpha:false});
    if (!g) return;
    new ResizeObserver(draw).observe(canvas);
    new MutationObserver(draw).observe(document.body,{attributes:true,attributeFilter:['data-skin','class']});
    const clock=document.getElementById('at');
    observer=new MutationObserver(()=>{
      if (!enabled() || (reduced.matches && typeof active!=='undefined' && active)) return;
      draw();
    });
    if (clock) observer.observe(clock,{childList:true});
    document.addEventListener('visibilitychange',draw);
    reduced.addEventListener('change',draw);
    draw();
  }
  window.Spectrum={draw};
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',mount,{once:true});
  else mount();
})();
