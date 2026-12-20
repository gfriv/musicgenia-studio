// Exporta en tiempo real. El vídeo de entrada aporta solo imagen.
// Conserva las URL blob de quien llama y comunica progreso entre 0 y 1.
window.makeMovie = async function(videoURL, originalDuration, targetDuration, wavBlob, onProgress, caption) {
  'use strict';
  const Audio = window.AudioContext || window.webkitAudioContext;
  const duration = Number(targetDuration);
  if (!Audio || !window.MediaRecorder || !window.MediaStream)
    throw new Error('Para exportar vídeo utiliza una versión reciente de Chrome o Edge.');
  if (!Number.isFinite(duration) || duration <= 0)
    throw new Error('La duración de salida debe ser positiva.');
  if (!wavBlob || typeof wavBlob.arrayBuffer !== 'function' || !wavBlob.size)
    throw new Error('Falta el WAV de la mezcla.');
  if (!videoURL) throw new Error('Falta el vídeo de origen.');
  const url = new URL(videoURL, document.baseURI);
  if (url.protocol !== 'blob:' && (!/^https?:$/.test(url.protocol) || url.origin !== location.origin))
    throw new Error('Elige un vídeo local o un recurso del propio estudio.');

  const videos = [], tracks = [], parts = [];
  const canvas = document.createElement('canvas');
  if (!canvas.captureStream) throw new Error('Este navegador no permite grabar la imagen.');
  const ctx = canvas.getContext('2d', {alpha:false});
  if (!ctx) throw new Error('No se pudo preparar el lienzo de vídeo.');
  const progress = p => { if (typeof onProgress === 'function') onProgress(p); };
  const closed = new AbortController();
  let audio, sound, output, recorder, tick, watchdog, finalizeTimer;

  function bounded(promise, seconds, message) {
    let timer;
    const limit = new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error(message)), seconds * 1000);
    });
    return Promise.race([promise,limit]).finally(() => clearTimeout(timer));
  }
  function frameReady(video, start, message) {
    return new Promise((resolve,reject) => {
      const events = ['loadeddata','seeked','canplay','error'];
      const cancel = () => done(new Error('Se interrumpió la carga del vídeo.'));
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
    return frameReady(video, () => { video.src = url.href; }, 'El vídeo tardó demasiado en abrirse.');
  }
  function openRecorder(stream) {
    const hd = canvas.width * canvas.height > 1280 * 720;
    const types = [
      'video/mp4;codecs="avc1.'+(hd?'420028':'42E01F')+',mp4a.40.2"',
      'video/mp4;codecs="avc1,mp4a.40.2"', 'video/mp4',
      'video/webm;codecs="vp9,opus"', 'video/webm;codecs="vp8,opus"', 'video/webm'
    ];
    for (const mimeType of types) {
      if (!MediaRecorder.isTypeSupported(mimeType)) continue;
      try {
        const candidate = new MediaRecorder(stream, {
          mimeType, videoBitsPerSecond:hd?8000000:4800000, audioBitsPerSecond:192000
        });
        candidate.start(1000);
        return candidate;
      } catch (_) { /* Probar el siguiente codificador admitido. */ }
    }
    throw new Error('El navegador no pudo iniciar un grabador MP4 ni WebM con audio.');
  }
  try {
    progress(0);
    // Se reanuda dentro del gesto del usuario, antes de esperar a la red local.
    // La única conexión de audio va a la grabación. No se usa el altavoz.
    audio = new Audio({sampleRate:48000});
    const resume = bounded(audio.resume(), 6, 'Pulsa Exportar de nuevo con la pestaña activa para habilitar el audio.');
    const decoded = bounded(wavBlob.arrayBuffer().then(b => audio.decodeAudioData(b)),
      24, 'La mezcla de sonido tardó demasiado en abrirse.');
    const [main, buffer] = await Promise.all([loadVideo(), decoded, resume]);
    if (!buffer.length) throw new Error('La mezcla de sonido está vacía.');
    const original = Number(originalDuration);
    const available = Number.isFinite(main.duration) && main.duration > 0 ? main.duration : Infinity;
    const length = original>0 && Number.isFinite(original) ? Math.min(original, available) : available;
    if (!Number.isFinite(length)) throw new Error('Se desconoce la duración del vídeo original.');
    const cut = duration*.52;
    const skip = Math.max(0,length-duration);
    let ending;
    if (skip > 0) {
      // Precargar el plano de salida evita una búsqueda durante la grabación.
      ending = await loadVideo();
      await frameReady(ending, () => { ending.currentTime = cut+skip; },
        'El vídeo no permite preparar el salto al tramo final.');
    }
    const crop=typeof Ritmo!=='undefined'?Ritmo.windowRect(main,caption):{x:0,y:0,w:main.videoWidth,h:main.videoHeight};
    const scale = Math.min(1,1920/Math.max(crop.w,crop.h),1080/Math.min(crop.w,crop.h));
    canvas.width = Math.max(2,Math.floor(crop.w*scale/2)*2);
    canvas.height = Math.max(2,Math.floor(crop.h*scale/2)*2);
    const title = document.createElement('canvas');
    if(caption?.enabled) {
      title.width=canvas.width;title.height=canvas.height;
      Ritmo.typeArt(title,caption);
    }
    const draw = video => {
      ctx.drawImage(video,crop.x,crop.y,crop.w,crop.h,0,0,canvas.width,canvas.height);
      if(caption?.enabled)ctx.drawImage(title,0,0);
    };
    draw(main);
    output = audio.createMediaStreamDestination();
    sound = audio.createBufferSource();
    sound.buffer = buffer;
    sound.connect(output);
    const imageTrack = canvas.captureStream(30).getVideoTracks()[0];
    if (!imageTrack) throw new Error('No hay pista de imagen disponible.');
    tracks.push(imageTrack, ...output.stream.getAudioTracks());
    if (tracks.length < 2) throw new Error('No hay pista de sonido disponible.');
    const stream = new MediaStream(tracks);
    await bounded(main.play(), 8, 'El navegador ha bloqueado la reproducción del vídeo.');
    recorder = openRecorder(stream);
    await new Promise((resolve,reject) => {
      let active = main, finished = false, previous = -1, lastDraw = -1;
      const start = audio.currentTime;
      const fail = message => reject(new Error(message));
      recorder.ondataavailable = ev => { if (ev.data && ev.data.size) parts.push(ev.data); };
      recorder.onerror = () => fail('El codificador de vídeo se ha detenido. Prueba con un vídeo de menor resolución.');
      recorder.onstop = () => {
        if (finished && parts.length) resolve();
        else fail('La grabación terminó antes de completar la pieza.');
      };
      watchdog = setTimeout(() => fail('La grabación no ha avanzado. Mantén activa la pestaña del estudio.'),
        Math.ceil(duration*1000)+10000);
      sound.start(start,0,Math.min(buffer.duration,duration));
      function paint() {
        try {
          const t = audio.currentTime-start;
          if (t >= duration) {
            finished = true;
            active.pause();
            finalizeTimer = setTimeout(() => fail('No se pudo finalizar el archivo de vídeo.'),6500);
            recorder.stop();
            return;
          }
          if (ending && active === main && t >= cut) {
            main.pause();
            active = ending;
            active.play().catch(() => fail('No se ha podido reproducir el tramo final.'));
            lastDraw = -1;
          }
          if (active.error) return fail('Se ha perdido el acceso al vídeo de origen.');
          if (active.readyState >= 2 && !active.seeking) {
            const expected = Math.min(length, t+(active===ending ? skip : 0));
            const drift = expected-active.currentTime;
            // Una escena más corta que la música mantiene su último fotograma.
            if (t>=length && !ending) active.pause();
            else if (Math.abs(drift)>.24 && expected<length-.12) active.currentTime=expected;
            else if (!active.ended && Math.abs(drift)>.047)
              active.playbackRate=Math.max(.94,Math.min(1.06,1+drift*.45));
            else if (active.playbackRate!==1) active.playbackRate=1;
            if (!active.seeking) {
              draw(active);
              lastDraw=t;
            }
          } else if (lastDraw>=0 && t-lastDraw>1.5) {
            return fail('Se ha interrumpido la lectura del vídeo durante el montaje.');
          }
          if (t-previous>=.08) { progress(Math.min(.999,t/duration)); previous=t; }
          tick=setTimeout(paint, Math.max(2, Math.min(17,(duration-t)*1000)));
        } catch(error) { reject(error); }
      }
      paint();
    });
    const type = (recorder.mimeType || parts[0].type).split(';')[0];
    const result = new Blob(parts,{type});
    progress(1);
    return result;
  } finally {
    clearTimeout(tick); clearTimeout(watchdog); clearTimeout(finalizeTimer);
    closed.abort();
    if (recorder) {
      recorder.ondataavailable=recorder.onerror=recorder.onstop=null;
      if (recorder.state!=='inactive') { try { recorder.stop(); } catch (_) {} }
    }
    for (const video of videos) {
      video.pause();
      video.removeAttribute('src');
      video.load();
    }
    for (const track of tracks) track.stop();
    if (sound) { try { sound.stop(); } catch (_) {} sound.disconnect(); }
    if (output) { for (const track of output.stream.getTracks()) track.stop(); output.disconnect(); }
    if (audio) audio.close().catch(()=>{});
    canvas.width=canvas.height=0;
  }
};
