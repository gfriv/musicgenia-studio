/* MusicGenia · Inference for desktop/lab/head.py and desktop/jepa.py.
 * Classic worker script. No DOM, network access or model loading on import.
 * The worker supplies frozen encoder outputs and the RGB frames it encoded.
 */
(() => {
  'use strict';
  const AUDIO = 768, VIDEO = 1024, ROWS = 45;
  const FRAMES = 8, PIXELS = 80 * 80, WINDOW = 2.5;
  const f = Math.fround;
  const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
  // Flat, row-major float32, in the order written by artwork/export_head.py.
  const layout = [
    ['audio_center', AUDIO], ['image_center', VIDEO],
    ['mean_change', 1], ['std_change', 1],
    ['a_design', ROWS * AUDIO], ['a_dual', ROWS * AUDIO],
    ['av_design', ROWS * (AUDIO + VIDEO + 1)], ['av_dual', ROWS * AUDIO]
  ];

  function unpack(arrayBuffer) {
    const view = ArrayBuffer.isView(arrayBuffer);
    const buffer = view ? arrayBuffer.buffer : arrayBuffer;
    const offset = view ? arrayBuffer.byteOffset : 0;
    const size = layout.reduce((acc, [, n]) => acc + n, 0);
    if (arrayBuffer?.byteLength !== 4 * size) {
      throw new RangeError('Tamaño incorrecto de continuation.bin');
    }
    let raw;
    if (new Uint8Array(new Uint16Array([1]).buffer)[0] && offset % 4 === 0) {
      raw = new Float32Array(buffer, offset, size);
    } else {
      const source = new DataView(buffer, offset, 4 * size);
      raw = Float32Array.from({length: size}, (_, i) => source.getFloat32(4 * i, true));
    }
    if (!raw.every(Number.isFinite)) throw new Error('El predictor contiene datos no finitos');
    const params = {};
    let pos = 0;
    for (const [name, length] of layout) {
      params[name] = raw.subarray(pos, pos + length);
      pos += length;
    }
    if (params.std_change[0] <= 0) throw new RangeError('Desviación del movimiento inválida');
    return params;
  }

  function unit(vector, center = null, epsilon = 1e-7) {
    const out = new Float32Array(vector.length);
    let sum = 0;
    for (let i = 0; i < out.length; i++) {
      const x = center ? f(vector[i] - center[i]) : vector[i];
      out[i] = x;
      sum += x * x;
    }
    const norm = Math.max(Math.sqrt(sum), epsilon);
    for (let i = 0; i < out.length; i++) out[i] /= norm;
    return out;
  }

  function dot(x, y, offset = 0) {
    let sum = 0;
    for (let i = 0; i < x.length; i++) sum += x[i] * y[offset + i];
    return f(sum);
  }

  // unit((features @ design.T) @ dual). Each row in dual predicts 768 values.
  function predict(x, design, dual) {
    const result = new Float32Array(AUDIO);
    for (let row = 0; row < ROWS; row++) {
      const weight = dot(x, design, row * x.length);
      const base = row * AUDIO;
      for (let i = 0; i < AUDIO; i++) result[i] += weight * dual[base + i];
    }
    return unit(result);
  }

  function score(params, audio, video = null, motion = null) {
    const count = audio?.[0]?.length;
    if (audio?.length !== 3 || !(count >= 2) ||
        audio.some(track => track.length !== count || track.some(x => x.length !== AUDIO))) {
      throw new RangeError('Se requieren tres pistas con las mismas ventanas de 768 valores');
    }
    const covered = video?.length || 0;
    if (covered && (covered > count || motion?.length !== covered ||
        video.some(x => x.length !== VIDEO) || !motion.every(Number.isFinite))) {
      throw new RangeError('Las ventanas de vídeo y movimiento deben coincidir');
    }
    const images = covered ? video.map(v => unit(v, params.image_center)) : null;
    const av = new Float32Array(AUDIO + VIDEO + 1);
    return audio.map(track => {
      let prev = unit(track[0], params.audio_center), rawPrev = unit(track[0]);
      let audioSum = 0, avSum = 0;
      for (let t = 1; t < count; t++) {
        const target = unit(track[t], params.audio_center), raw = unit(track[t]);
        const temporal = dot(target, predict(prev, params.a_design, params.a_dual));
        const neighbor = dot(raw, rawPrev);
        audioSum += .8 * temporal + .2 * neighbor;
        if (t < covered) {
          // Use the previous musical context and the image at the target interval.
          for (let i = 0; i < AUDIO; i++) av[i] = .65 * prev[i];
          av.set(images[t], AUDIO);
          const change = (Math.log1p(100 * motion[t]) - params.mean_change[0]) / params.std_change[0];
          av[AUDIO + VIDEO] = .45 * clamp(change, -2.5, 2.5);
          const cross = dot(target, predict(av, params.av_design, params.av_dual));
          avSum += .8 * (.8 * cross + .2 * temporal) + .2 * neighbor;
        }
        prev = target;
        rawPrev = raw;
      }
      const temporalScore = clamp(.5 + .5 * audioSum / (count - 1), 0, 1);
      let value = temporalScore;
      if (covered >= 2) {
        const visualScore = clamp(.5 + .5 * avSum / (covered - 1), 0, 1);
        // With partial video, follow the coverage weighting in desktop rank().
        const ratio = (covered - 1) / (count - 1);
        value = ratio * visualScore + (1 - ratio) * temporalScore;
      }
      if (!Number.isFinite(value)) throw new Error('Resultado del predictor no finito');
      return value;
    });
  }

  function visualContrast(video) {
    const z = video.map(v => unit(v, null, 1e-8));
    const novelty = new Float32Array(z.length - 1);
    for (let t = 0; t < novelty.length; t++) {
      let sq = 0;
      for (let j = 0; j < VIDEO; j++) {
        const change = f(z[t + 1][j] - z[t][j]);
        sq += change * change;
      }
      novelty[t] = Math.sqrt(sq);
    }
    const contrast = Float32Array.from(z, (_, t) =>
      .5 * (novelty[Math.max(0, t - 1)] + novelty[Math.min(novelty.length - 1, t)]));
    const max = Math.max(1e-6, ...contrast);
    return contrast.map(x => x / max);
  }

  const channel = Float32Array.from({length: 256}, (_, value) => value / 255);
  const energy = value => clamp(Math.abs(value) - .012, 0, .18);

  // Frame-major RGB24, interleaved channels. Motion uses all channels, while
  // accent timing uses luminance after removing the median brightness change.
  function analyzeWindow(rgb, luma, delta, sorted) {
    const stride = 3 * PIXELS;
    if (rgb.length !== FRAMES * stride) throw new RangeError('Se esperan 8 fotogramas RGB de 80 × 80');
    let motion = 0;
    for (let i = 0, p = 0; i < rgb.length; i += 3, p++) {
      const r = channel[rgb[i]], g = channel[rgb[i + 1]], b = channel[rgb[i + 2]];
      luma[p] = f(f(r * f(.213)) + g * f(.715)) + b * f(.072);
      if (i >= stride) {
        motion += Math.abs(rgb[i] - rgb[i - stride]) +
          Math.abs(rgb[i + 1] - rgb[i + 1 - stride]) +
          Math.abs(rgb[i + 2] - rgb[i + 2 - stride]);
      }
    }
    motion = f(f(f(motion) / ((FRAMES - 1) * stride)) / 255);
    const activity = new Float32Array(FRAMES - 1);
    const flashes = new Uint8Array(FRAMES - 1);
    for (let t = 0; t < activity.length; t++) {
      const base = t * PIXELS;
      for (let i = 0; i < PIXELS; i++) {
        sorted[i] = delta[base + i] = luma[base + PIXELS + i] - luma[base + i];
      }
      sorted.sort();
      const median = f(.5 * (sorted[PIXELS / 2 - 1] + sorted[PIXELS / 2]));
      let sum = 0, persistence = 0;
      for (let i = base; i < base + PIXELS; i++) {
        delta[i] -= median;
        sum += energy(delta[i]);
        if (t) persistence += energy(f(delta[i] + delta[i - PIXELS]));
      }
      activity[t] = sum / PIXELS;
      if (t && persistence / PIXELS < .25 * Math.min(activity[t], activity[t - 1])) {
        flashes[t - 1] = flashes[t] = 1;
      }
    }
    for (let i = 0; i < activity.length; i++) if (flashes[i]) activity[i] = 0;
    let peak = 0, winner = 0;
    for (let i = 0; i < activity.length; i++) {
      const left = activity[i - 1] || 0, right = activity[i + 1] || 0;
      const support = Math.max(left, right);
      if (activity[i] > 2.8 * support + .002 || support < .0008) continue;
      const sustained = Math.min(activity[i], 1.3 * support);
      const arrival = Math.max(0, activity[i] - left);
      let strength = f(.70 * sustained + .30 * Math.min(arrival, support));
      if (i === 0) strength = f(strength * .68);
      if (i === activity.length - 1) strength = f(strength * .85);
      if (strength > peak) { peak = strength; winner = i; }
    }
    return {motion, peak, winner};
  }

  function milliseconds(seconds) {
    // Python round(seconds, 3) uses ties to even. Exact binary half-millisecond
    // ties are odd multiples of 1/16 s (for example 10.3125 becomes 10.312).
    if (Number.isInteger(16 * seconds) && (16 * seconds & 1)) {
      const lower = Math.floor(seconds * 1000);
      return (lower + (lower & 1)) / 1000;
    }
    return Number(seconds.toFixed(3));
  }

  function emphasis(video, rgb, starts) {
    const count = rgb?.length || 0;
    if (!count) return {motion: [], emphasis: []};
    if (starts?.length !== count || !starts.every(Number.isFinite) ||
        (video && (video.length !== count || video.some(x => x.length !== VIDEO)))) {
      throw new RangeError('Desajuste entre imágenes, vectores y tiempos de inicio');
    }
    const luma = new Float32Array(FRAMES * PIXELS);
    const delta = new Float32Array((FRAMES - 1) * PIXELS);
    const sorted = new Float32Array(PIXELS);
    const windows = rgb.map(x => analyzeWindow(x, luma, delta, sorted));
    const motion = windows.map(w => w.motion);
    const peakMax = Math.max(...windows.map(w => w.peak));
    if (!video || count < 2 || peakMax < .0008) return {motion, emphasis: []};
    const contrast = visualContrast(video);
    const candidates = windows.map(({winner, peak}, i) => ({
      i, peak, time: starts[i] + (winner + 1) * WINDOW / FRAMES,
      priority: f(Math.sqrt(peak / peakMax) * (.40 + .60 * contrast[i]))
    }));
    candidates.sort((a, b) => b.priority - a.priority || a.i - b.i);
    const limit = Math.min(3, Math.ceil(count / 4));
    const picked = [];
    for (const {priority, peak, time} of candidates) {
      if (priority < .45 * candidates[0].priority || peak < .0008) continue;
      if (picked.every(old => Math.abs(time - old) >= WINDOW * 1.25)) {
        picked.push(milliseconds(time));
        if (picked.length === limit) break;
      }
    }
    return {motion, emphasis: picked.sort((a, b) => a - b)};
  }

  globalThis.JepaHead = Object.freeze({unpack, score, emphasis});
})();
