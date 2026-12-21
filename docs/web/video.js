// El vídeo de entrada aporta solo imagen. Las URL blob pertenecen al llamante.
// onProgress(fracción, modo). El Blob devuelto también lleva exportMode.
// scene.draw(ctx, vídeo o null, tiempo absoluto) pinta el fotograma completo.
// En un tramo, el WAV ya viene recortado y el MP4 comienza en el instante 0.
// scene.realtime permite evitar las búsquedas por fotograma. En ese modo,
// scene.buffer puede aportar la mezcla ya recortada como AudioBuffer.
window.makeMovie = async function(videoURL, originalDuration, targetDuration, wavBlob, onProgress, caption, signal, scene) {
  'use strict';
  const Audio = window.AudioContext || window.webkitAudioContext;
  const duration = Number(targetDuration);
  const realtime = scene?.realtime === true;
  const prepared = realtime ? scene.buffer : null;
  if (!Audio)
    throw new Error('El navegador no admite el procesamiento de audio necesario para exportar.');
  if (!Number.isFinite(duration) || duration <= 0)
    throw new Error('La duración de salida debe ser positiva.');
  if (!prepared && (!wavBlob || typeof wavBlob.arrayBuffer !== 'function' || !wavBlob.size))
    throw new Error('Falta el WAV de la mezcla.');
  const offset = Number(scene?.start ?? 0);
  const total = Number(scene?.total ?? (offset+duration));
  if (!Number.isFinite(offset) || offset<0 || !Number.isFinite(total) || total<=0 ||
      offset+duration>total+1/48000) throw new Error('El tramo queda fuera del montaje.');
  if (scene && (typeof scene.draw!=='function' ||
      ![scene.width,scene.height].every(n=>Number.isSafeInteger(n) && n>0)))
    throw new Error('La escena necesita un dibujante y dimensiones válidas.');
  if (!videoURL && !scene) throw new Error('Falta el vídeo de origen.');
  const url = videoURL ? new URL(videoURL, document.baseURI) : null;
  if (url && url.protocol !== 'blob:' && (!/^https?:$/.test(url.protocol) || url.origin !== location.origin))
    throw new Error('Elige un vídeo local o un recurso del propio estudio.');

  const videos = [], tracks = [], parts = [];
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d', {alpha:false});
  if (!ctx) throw new Error('No se pudo preparar el lienzo de vídeo.');
  let mode = !realtime && window.VideoEncoder && window.AudioEncoder && window.AudioDecoder &&
    window.VideoFrame && window.AudioData ? 'webcodecs' : 'realtime';
  const progress = p => { if (typeof onProgress === 'function') onProgress(p,mode); };
  const cancelled = () => new DOMException('Exportación cancelada.','AbortError');
  const check = () => { if (signal?.aborted) throw cancelled(); };
  const finish = blob => { check(); blob.exportMode=mode; progress(1); return blob; };
  const closed = new AbortController();
  const abort = () => closed.abort();
  signal?.addEventListener('abort',abort,{once:true});
  let audio, sound, tail, output, recorder, tick, watchdog, finalizeTimer;

  function bounded(promise, seconds=25, message='El codificador no responde.') {
    let timer, cancel;
    const limit = new Promise((_, reject) => {
      cancel = () => reject(cancelled());
      if (signal?.aborted) return cancel();
      signal?.addEventListener('abort',cancel,{once:true});
      timer = setTimeout(() => reject(new Error(message)), seconds * 1000);
    });
    return Promise.race([promise,limit]).finally(() => {
      clearTimeout(timer); signal?.removeEventListener('abort',cancel);
    });
  }
  function frameReady(video, start, message) {
    return new Promise((resolve,reject) => {
      const events = ['loadeddata','seeked','canplay','error'];
      const cancel = () => done(cancelled());
      const timer = setTimeout(() => done(new Error(message)), 18000);
      function done(error) {
        clearTimeout(timer);
        for (const name of events) video.removeEventListener(name, check);
        closed.signal.removeEventListener('abort',cancel);
        if (error) reject(error); else resolve(video);
      }
      function check() {
        if (video.error) done(new Error('No se puede leer el vídeo. Comprueba el formato y el acceso al archivo.'));
        else if (!video.seeking && video.readyState >= 2 && video.videoWidth) done();
      }
      closed.signal.addEventListener('abort',cancel);
      for (const name of events) video.addEventListener(name,check);
      if (closed.signal.aborted) return cancel();
      try { start(); check(); } catch (error) { done(error); }
    });
  }
  function loadVideo() {
    const video = document.createElement('video');
    videos.push(video);
    video.muted = video.defaultMuted = video.playsInline = true;
    video.volume = 0;
    video.disableRemotePlayback = true;
    video.preload = 'auto';
    if (realtime) {
      // Mantener un área de reproducción dentro de la ventana en WebKit.
      video.setAttribute('webkit-playsinline','');
      video.setAttribute('aria-hidden','true');
      video.style.cssText='position:fixed;left:0;top:0;width:2px;height:2px;opacity:.01;pointer-events:none;display:block';
      document.body.append(video);
    }
    return frameReady(video, () => {
      video.src = url.href;
      if (realtime) {
        // El gesto inicial permite pedir el primer fotograma aunque el
        // dispositivo limite la precarga. Más abajo se valida play() de nuevo.
        video.load();
        video.play().catch(()=>{});
      }
    }, 'El vídeo tardó demasiado en abrirse.').then(v=>{ if (realtime) v.pause(); return v; });
  }
  function openRecorder(stream) {
    const hd = canvas.width * canvas.height > 1280 * 720;
    const webm = ['video/webm;codecs="vp9,opus"', 'video/webm;codecs="vp8,opus"'];
    const types = [
      'video/mp4;codecs="avc1.'+(hd?'420028':'42E01F')+',mp4a.40.2"',
      'video/mp4;codecs="avc1,mp4a.40.2"', 'video/mp4',
      ...(realtime ? webm.reverse() : webm), 'video/webm'
    ];
    for (const mimeType of types) {
      if (MediaRecorder.isTypeSupported?.(mimeType)===false) continue;
      try {
        const candidate = new MediaRecorder(stream, {
          mimeType,
          videoBitsPerSecond:realtime ? Math.max(900000,Math.min(4800000,canvas.width*canvas.height*5)) : hd?8000000:4800000,
          audioBitsPerSecond:realtime?160000:192000
        });
        candidate.start(1000);
        return candidate;
      } catch (_) { /* Probar el siguiente codificador admitido. */ }
    }
    throw new Error('El navegador no pudo iniciar un grabador MP4 ni WebM con audio.');
  }
  try {
    check();
    progress(0);
    // Se reanuda dentro del gesto del usuario, antes de esperar a la red local.
    // La única conexión de audio va a la grabación. No se usa el altavoz.
    // AudioBufferSource adapta la frecuencia en directo. El multiplexor de
    // escritorio, en cambio, trabaja siempre con muestras a 48 kHz.
    audio = realtime ? new Audio() : new Audio({sampleRate:48000});
    const resume = audio.resume().then(()=>true,()=>false);
    const decoded = prepared || bounded(wavBlob.arrayBuffer().then(b => audio.decodeAudioData(b)),
      24, 'La mezcla de sonido tardó demasiado en abrirse.');
    const [main, buffer] = await Promise.all([url ? loadVideo() : null, decoded]);
    if (!buffer.length || !buffer.numberOfChannels || !Number.isFinite(buffer.duration))
      throw new Error('La mezcla de sonido está vacía.');
    if (realtime && buffer.duration+.01<duration)
      throw new Error('La mezcla de sonido no cubre todo el tramo.');
    const original = Number(originalDuration);
    const available = Number.isFinite(main?.duration) && main.duration > 0 ? main.duration : Infinity;
    const length = !main ? total :
      original>0 && Number.isFinite(original) ? Math.min(original, available) : available;
    if (!Number.isFinite(length)) throw new Error('Se desconoce la duración del vídeo original.');
    // El corte pertenece al montaje entero, no al fragmento exportado.
    const cut = total*.52;
    const skip = Math.max(0,length-total);
    const afterCut = t => t+1e-9>=cut;
    const sourceAt = t => t+(afterCut(t) ? skip : 0);
    const seekFrame = async (video,t) => {
      // La muestra cae justo dentro del fotograma, incluso en los cortes.
      const target = Math.min(Math.max(0,length-.0005),sourceAt(t)+.0001);
      if (video.seeking || Math.abs(video.currentTime-target)>.0002)
        await frameReady(video,()=>{video.currentTime=target;},'No se pudo leer un fotograma.');
    };
    let crop;
    if (scene) {
      canvas.width=scene.width;
      canvas.height=scene.height;
    } else {
      crop=typeof Ritmo!=='undefined'?Ritmo.windowRect(main,caption):{x:0,y:0,w:main.videoWidth,h:main.videoHeight};
      const scale = Math.min(1,1920/Math.max(crop.w,crop.h),1080/Math.min(crop.w,crop.h));
      canvas.width = Math.max(2,Math.floor(crop.w*scale/2)*2);
      canvas.height = Math.max(2,Math.floor(crop.h*scale/2)*2);
    }
    const title = document.createElement('canvas');
    if (document.fonts) {
      await bounded(Promise.all([document.fonts.load('800 32px Barlow'),
        document.fonts.load('italic 590 32px Display'),document.fonts.ready]));
    }
    if(!scene && caption?.enabled) {
      title.width=canvas.width;title.height=canvas.height;
      Ritmo.typeArt(title,caption);
    }
    let sceneFailed=false;
    const draw = (video,t) => {
      if (scene) {
        ctx.save();
        ctx.beginPath();
        try {
          const rendered=scene.draw(ctx,video,t);
          if (typeof rendered?.then==='function') throw Error('La escena debe dibujarse de forma síncrona.');
        } catch (error) {
          sceneFailed=true;
          throw error;
        } finally { ctx.restore(); }
        return;
      }
      ctx.drawImage(video,crop.x,crop.y,crop.w,crop.h,0,0,canvas.width,canvas.height);
      if(caption?.enabled)ctx.drawImage(title,0,0);
      ctx.save();
      try { window.Subtitles?.draw(ctx,caption,t); } finally { ctx.restore(); }
    };
    if (mode==='webcodecs') {
      try {
        const {preciseMovie}=await bounded(import('./mp4.js'));
        const drawAt=async elapsed=>{
          check();
          const t=offset+elapsed;
          if (main) await seekFrame(main,t);
          check();
          draw(main,t);
        };
        const blob=await preciseMovie({canvas,buffer,seconds:duration,drawAt,check,wait:bounded,progress});
        return finish(blob);
      } catch (err) {
        check();
        if (sceneFailed) throw err;
        console.warn('Se usará la grabación en tiempo real.',err.message);
        mode='realtime';
        progress(0);
      }
    }
    if (!window.MediaRecorder || !window.MediaStream || !canvas.captureStream)
      throw new Error('Este navegador no permite grabar la imagen y el sonido.');
    const blocked='Pulsa Exportar de nuevo con la pestaña activa para habilitar el audio.';
    if (!await bounded(resume,6,blocked) || audio.state!=='running') throw new Error(blocked);
    let ending;
    if (main) await seekFrame(main,offset);
    if (main && skip>0 && !afterCut(offset) && offset+duration>cut) {
      ending = await loadVideo();
      await seekFrame(ending,cut);
    }
    check();
    draw(main,offset);
    output = audio.createMediaStreamDestination();
    sound = audio.createBufferSource();
    sound.buffer = buffer;
    sound.connect(output);
    if (realtime) {
      // Algunos dispositivos anuncian "running" antes de iniciar el reloj.
      // Comprobarlo antes de grabar evita un arranque con imagen sin sonido.
      const initial=audio.currentTime;
      await bounded(new Promise(resolve=>{
        const ready=()=>{
          if (audio.currentTime-initial>=.01) resolve();
          else tick=setTimeout(ready,16);
        };
        ready();
      }),6,blocked);
    }
    const fps = realtime?25:30;
    const imageTrack = canvas.captureStream(fps).getVideoTracks()[0];
    if (!imageTrack) throw new Error('No hay pista de imagen disponible.');
    tracks.push(imageTrack, ...output.stream.getAudioTracks());
    if (tracks.length < 2) throw new Error('No hay pista de sonido disponible.');
    const stream = new MediaStream(tracks);
    if (!realtime && main && offset<length)
      await bounded(main.play(), 8, 'El navegador ha bloqueado la reproducción del vídeo.');
    if (audio.state!=='running') throw new Error(blocked);
    recorder = openRecorder(stream);
    await new Promise((resolve,reject) => {
      let active = main, finished = false, previous = -1, lastDraw = -1;
      let advancedAt=0, lastMedia=main?.currentTime, lastSeek=-1;
      const start = audio.currentTime;
      const fail = message => reject(new Error(message));
      closed.signal.addEventListener('abort',()=>reject(cancelled()),{once:true});
      recorder.ondataavailable = ev => { if (ev.data && ev.data.size) parts.push(ev.data); };
      recorder.onerror = () => fail('El codificador de vídeo se ha detenido. Prueba con un vídeo de menor resolución.');
      recorder.onstop = () => {
        if (finished && parts.length) resolve();
        else fail('La grabación terminó antes de completar la pieza.');
      };
      watchdog = setTimeout(() => fail('La grabación no ha avanzado. Mantén activa la pestaña del estudio.'),
        Math.ceil(duration*1000)+10000);
      // Al arrancar el codificador móvil puede pasar un tiempo considerable.
      // Arrancar la imagen y la mezcla juntas, una vez listo el grabador.
      if (realtime && main && offset<length)
        main.play().catch(()=>fail('El navegador ha bloqueado la reproducción del vídeo.'));
      sound.start(start,0,Math.min(buffer.duration,duration));
      if (realtime) {
        // Al agotar la fuente algunos grabadores descartan el último bloque
        // AAC. Mantener el flujo activo con silencio durante el vaciado.
        tail=audio.createBufferSource();
        tail.buffer=audio.createBuffer(2,Math.ceil(audio.sampleRate*.16),audio.sampleRate);
        tail.connect(output);
        tail.start(start+Math.max(0,duration-.02));
      }
      function paint() {
        try {
          check();
          const elapsed = audio.currentTime-start, t = offset+elapsed;
          if (realtime) {
            if (audio.state!=='running' || tracks.some(track=>track.readyState==='ended'))
              return fail('La grabación se ha interrumpido. Vuelve a exportar con la pantalla activa.');
            if (active && t<length) {
              if (!active.seeking && active.readyState>=2 && active.currentTime>lastMedia+.005) {
                lastMedia=active.currentTime; advancedAt=elapsed;
              }
              if (elapsed-advancedAt>1.3 || (active.paused && !active.ended && !active.seeking && elapsed-advancedAt>.15))
                return fail('El vídeo dejó de avanzar. Prueba a exportar con menor calidad.');
            }
          }
          if (elapsed >= duration) {
            finished = true;
            active?.pause();
            finalizeTimer = setTimeout(() => fail('No se pudo finalizar el archivo de vídeo.'),6500);
            // Dejar salir los últimos paquetes de audio del grabador móvil.
            if (realtime) tick=setTimeout(()=>{if(recorder.state!=='inactive')recorder.stop()},75);
            else recorder.stop();
            return;
          }
          if (ending && active === main && afterCut(t)) {
            main.pause();
            active = ending;
            active.play().catch(() => fail('No se ha podido reproducir el tramo final.'));
            lastDraw = -1; lastMedia=active.currentTime; advancedAt=elapsed;
          }
          if (active?.error) return fail('Se ha perdido el acceso al vídeo de origen.');
          if (!active) {
            draw(null,t);
          } else if (active.readyState >= 2 && !active.seeking) {
            const expected = Math.min(length,sourceAt(t));
            const drift = expected-active.currentTime;
            // Una escena más corta que la música mantiene su último fotograma.
            if (t>=length && !ending) active.pause();
            else if (Math.abs(drift)>.24 && expected<length-.12 && (!realtime || elapsed-lastSeek>1)) {
              active.currentTime=expected; lastMedia=expected; lastSeek=elapsed;
            }
            else if (!active.ended && Math.abs(drift)>.047)
              active.playbackRate=Math.max(.94,Math.min(1.06,1+drift*.45));
            else if (active.playbackRate!==1) active.playbackRate=1;
            if (!active.seeking) {
              draw(active,t);
              lastDraw=t;
            }
          } else if (lastDraw>=0 && t-lastDraw>1.5) {
            return fail('Se ha interrumpido la lectura del vídeo durante el montaje.');
          }
          if (elapsed-previous>=.08) { progress(Math.min(.999,elapsed/duration)); previous=elapsed; }
          // Programar el siguiente fotograma con el reloj de la mezcla.
          const delay = realtime ? 1000/fps-(audio.currentTime-start-elapsed)*1000 : 17;
          tick=setTimeout(paint, Math.max(2,Math.min(delay,(duration-elapsed)*1000)));
        } catch(error) { reject(error); }
      }
      paint();
    });
    const type = (recorder.mimeType || parts[0].type).split(';')[0];
    const result = new Blob(parts,{type});
    return finish(result);
  } finally {
    clearTimeout(tick); clearTimeout(watchdog); clearTimeout(finalizeTimer);
    signal?.removeEventListener('abort',abort);
    closed.abort();
    if (recorder) {
      recorder.ondataavailable=recorder.onerror=recorder.onstop=null;
      if (recorder.state!=='inactive') { try { recorder.stop(); } catch (_) {} }
    }
    for (const video of videos) {
      video.pause();
      video.removeAttribute('src');
      video.load();
      video.remove();
    }
    for (const track of tracks) track.stop();
    for (const source of [sound,tail]) {
      if (source) { try { source.stop(); } catch (_) {} source.disconnect(); }
    }
    if (output) { for (const track of output.stream.getTracks()) track.stop(); output.disconnect(); }
    if (audio) audio.close().catch(()=>{});
    canvas.width=canvas.height=0;
  }
};
