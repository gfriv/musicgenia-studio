// Preprocesado de los dos codificadores de desktop/lab/cpu.py.
// Script clásico para importScripts(). Las proyecciones pertenecen al modelo.
(() => {
  'use strict';
  const N = 40000, FFT = 2048, HALF = FFT / 2, BANDS = 128;
  const f32 = Math.fround;

  // jepa.read_music: sinc de 97 coeficientes con ventana Hann y ganancia DC 1.
  const fir = new Float32Array(97);
  {
    const taps = new Float64Array(97);
    let total = 0;
    for (let i = 0; i < taps.length; i++) {
      const z = Math.PI * 0.31 * (i - 48);
      taps[i] = (z ? Math.sin(z) / z : 1) * (0.5 - 0.5 * Math.cos(Math.PI * i / 48));
      total += taps[i];
    }
    for (let i = 0; i < taps.length; i++) fir[i] = taps[i] / total;
  }

  // np.linspace(...).round() resuelve los empates hacia el entero par.
  function roundEven(x) {
    const lo = Math.floor(x);
    return x - lo === 0.5 ? lo + (lo & 1) : Math.round(x);
  }

  function windows(stereo) {
    const [left, right] = stereo;
    const n = left?.length;
    if (stereo.length !== 2 || !n || n !== right?.length) {
      throw new RangeError('Se requieren dos canales de igual longitud.');
    }
    if (n < 5 * 48000 || n > 60 * 48000) {
      throw new RangeError('Se requieren entre 5 y 60 segundos de música a 48 kHz.');
    }
    const mono = new Float32Array(n + 96);
    for (let i = 0; i < n; i++) mono[i + 48] = (left[i] + right[i]) * 0.5;

    // Convolución centrada con ceros en los bordes. El núcleo es simétrico.
    // Solo se calculan las muestras que se conservan al pasar a 16 kHz.
    const track = new Float32Array(Math.ceil(n / 3));
    for (let i = 0, pos = 0; i < track.length; i++, pos += 3) {
      let sum = fir[48] * mono[pos + 48];
      for (let j = 0; j < 48; j++) sum += fir[j] * (mono[pos + j] + mono[pos + 96 - j]);
      track[i] = sum;
    }
    const count = Math.ceil(track.length / N);
    const step = (track.length - N) / (count - 1);
    return Array.from({ length: count }, (_, i) => {
      const start = roundEven(i * step);
      return track.slice(start, start + N);
    });
  }

  // FFT radix 2. La entrada se coloca ya en orden de bits invertidos.
  const rev = new Uint16Array(FFT), cos = new Float64Array(HALF), sin = new Float64Array(HALF);
  for (let i = 1; i < FFT; i++) rev[i] = (rev[i >> 1] >> 1) | ((i & 1) * HALF);
  for (let k = 0; k < HALF; k++) {
    const phase = -2 * Math.PI * k / FFT;
    cos[k] = Math.cos(phase);
    sin[k] = Math.sin(phase);
  }

  function fft(re, im) {
    for (let half = 1; half < FFT; half *= 2) {
      const stride = HALF / half;
      for (let base = 0; base < FFT; base += 2 * half) {
        for (let i = base, k = 0; i < base + half; i++, k += stride) {
          const j = i + half;
          const real = re[j] * cos[k] - im[j] * sin[k];
          const imag = re[j] * sin[k] + im[j] * cos[k];
          re[j] = re[i] - real;
          im[j] = im[i] - imag;
          re[i] += real;
          im[i] += imag;
        }
      }
    }
  }

  function audioPatches(wave, window, fb) {
    if (wave?.length !== N || window?.length !== FFT || fb?.length !== (HALF + 1) * BANDS) {
      throw new RangeError('Audio-JEPA requiere 40 000 muestras, ventana de 2048 y filtros de 1025 × 128.');
    }
    let norm = 0;
    for (let i = 0; i < FFT; i++) norm += window[i] * window[i];
    norm = f32(norm);
    if (!(norm > 0) || !Number.isFinite(norm)) throw new RangeError('Ventana espectral no válida.');

    // Los filtros mel del modelo son triangulares y de soporte muy corto.
    // Se omiten únicamente los ceros exteriores de cada columna.
    const first = new Uint16Array(BANDS).fill(HALF + 1), end = new Uint16Array(BANDS);
    for (let k = 0; k <= HALF; k++) {
      for (let b = 0; b < BANDS; b++) {
        if (fb[k * BANDS + b] === 0) continue;
        if (first[b] > k) first[b] = k;
        end[b] = k + 1;
      }
    }

    const re = new Float64Array(FFT), im = new Float64Array(FFT);
    const energy = new Float32Array(HALF + 1), patches = new Float32Array(32 * 256);
    for (let t = 0; t < 64; t++) {
      const start = t * 625 - HALF;
      im.fill(0);
      for (let j = 0; j < FFT; j++) {
        const i = start + j;
        const src = i < 0 ? -i : i >= N ? 2 * N - 2 - i : i; // np.pad(..., mode='reflect')
        re[rev[j]] = f32(wave[src] * window[j]);
      }
      fft(re, im);
      for (let k = 0; k <= HALF; k++) {
        const magnitude = f32(Math.sqrt(re[k] * re[k] + im[k] * im[k]));
        energy[k] = f32(magnitude * magnitude) / norm;
      }
      for (let b = 0; b < BANDS; b++) {
        let mel = 0;
        for (let k = first[b]; k < end[b]; k++) mel += energy[k] * fb[k * BANDS + b];
        // [8 bloques mel, 4 bloques de tiempo, 16 bandas, 16 instantes].
        const block = (b >> 4) * 4 + (t >> 4);
        patches[block * 256 + (b & 15) * 16 + (t & 15)] =
          10 * Math.log10(Math.max(f32(mel), 1e-10));
      }
    }
    return patches;
  }

  // Se conservan los redondeos intermedios de las operaciones float32 de NumPy.
  const means = new Float32Array([0.485, 0.456, 0.406]);
  const stds = new Float32Array([0.229, 0.224, 0.225]);
  const rgbTables = Array.from({ length: 3 }, (_, c) =>
    Float32Array.from({ length: 256 }, (_, x) => f32(f32(x / 255) - means[c]) / stds[c]));

  function videoPatches(rgb) {
    if (rgb?.length !== 8 * 80 * 80 * 3) {
      throw new RangeError('V-JEPA 2 requiere ocho fotogramas RGB de 80 × 80.');
    }
    const patches = new Float32Array(100 * 1536);
    let dest = 0;
    // Cada bloque 2 × 16 × 16 se aplana en orden canal, tiempo, fila y columna.
    for (let t = 0; t < 8; t += 2) {
      for (let y = 0; y < 80; y += 16) {
        for (let x = 0; x < 80; x += 16) {
          for (let channel = 0; channel < 3; channel++) {
            const table = rgbTables[channel];
            for (let dt = 0; dt < 2; dt++) {
              for (let row = y; row < y + 16; row++) {
                let src = (((t + dt) * 80 + row) * 80 + x) * 3 + channel;
                for (let col = 0; col < 16; col++, src += 3) patches[dest++] = table[rgb[src]];
              }
            }
          }
        }
      }
    }
    return patches;
  }

  globalThis.JepaSignal = { audioPatches, videoPatches, windows };
})();
