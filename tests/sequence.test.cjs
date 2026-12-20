'use strict';
// node tests/sequence.test.cjs. Sin red, códecs ni dispositivo de sonido.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const fflate = require('../docs/web/fflate.js');
const rate = 48000, n = 5 * rate;
const source = fs.readFileSync(__dirname + '/../docs/web/browser.js', 'utf8');
const score = fs.readFileSync(__dirname + '/../docs/web/score.js', 'utf8');
const window = {};
vm.compileFunction(score, ['window'])(window);
let synthCount = 0;
const fetchLocal = url => url.startsWith('blob:') ? fetch(url) :
  new Response(fs.readFileSync(__dirname + '/../docs/' + url));
// Solo se sustituye el decodificador de archivo. El resto del motor es el real.
const api = vm.compileFunction(source + ';return StudioWeb;', [
  'OfflineAudioContext', 'titles', 'webScore', 'fetch', 'fflate'
])(class {
  async decodeAudioData(pcm) {
    return { numberOfChannels: 2, getChannelData: ch => pcm[ch] };
  }
}, { car: 'Vértice' }, (...args) => { synthCount++; return window.webScore(...args); }, fetchLocal, fflate);

function track(hz, name) {
  const l = new Float32Array(n), r = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const p = i * 2 * Math.PI * hz / rate;
    l[i] = 0.18 * Math.sin(p) + 0.04 * Math.sin(41 * p);
    r[i] = 0.16 * Math.sin(p) - 0.04 * Math.sin(41 * p);
  }
  return { name, size: n * 8, arrayBuffer: async () => [l, r] };
}
function rms(x, from, to, reference) {
  let sum = 0;
  for (let i = from; i < to; i++) sum += (x[i] - (reference ? reference[i] : 0)) ** 2;
  return Math.sqrt(sum / (to - from));
}
function checkPulse() {
  const silence = new Float32Array(n);
  assert.deepEqual(api.pulse([silence, silence]), { bpm: 0, beats: [] });
  for (const bpm of [60, 90, 120, 139.5, 180]) {
    const l = new Float32Array(n), r = new Float32Array(n);
    for (let t = 0.137; t < 5; t += 60 / bpm) {
      for (let i = 0; i < 2880; i++) {
        const k = Math.round(t * rate) + i;
        l[k] = 0.7 * Math.sin(2 * Math.PI * i * 180 / rate) * Math.exp(-60 * i / rate);
        r[k] = -l[k]; // Un promedio mono cancelaría el ataque.
      }
    }
    const result = api.pulse([l, r]);
    assert.ok(Math.abs(result.bpm - bpm) < 0.25, JSON.stringify(result));
    assert.ok(result.beats.length >= 5);
    result.beats.forEach((time, i) => assert.ok(Math.abs(time - 0.137 - i * 60 / bpm) < 0.012));
  }
}

async function main() {
  checkPulse();
  const p = await api.localFile(new Map([
    ['track', track(100, 'uno.wav')], ['track2', track(150, 'dos.wav')],
    ['track3', track(195, 'tres.wav')], ['style', 'car']
  ]));
  p.shots = [0, 0.4, 3.2];
  const original = await api.render({ key: p.key });
  const dry = original.B.stems[0][0], ref = original.A.stems[0][0].slice();
  const render = async opt => {
    const result = await api.render({ key: p.key, ...opt });
    assert.equal(result.A, original.A);
    assert.equal(result.ctx.dry, original.ctx.dry);
    assert.equal(result.B.stems[0][0].length, n);
    assert.deepEqual(result.B.shots, p.shots);
    return result;
  };
  for (const offsetFrames of [-50, 7]) {
    const { B } = await render({ offsetFrames });
    const wet = B.stems[0][0], shift = offsetFrames * rate / 25;
    const start = Math.max(0, shift), stop = n + Math.min(0, shift);
    assert.equal(rms(wet, start ? 0 : stop, start ? start : n), 0);
    assert.ok(wet[start] === 0 && wet[stop - 1] === 0);
    for (let i = start + 576; i < stop - 576; i += 83) assert.equal(wet[i], dry[i - shift]);
  }
  const pads = [{ kind: 'hit', time: 0.5 }, { kind: 'rise', time: 2 },
    { kind: 'pause', time: 2.5 }, { kind: 'end', time: 3 }];
  const accents = (await render({ padHits: pads })).B.stems[0][0];
  assert.equal(rms(accents, 0, rate / 2, dry), 0);
  assert.ok(rms(accents, rate / 2, rate * 0.6, dry) > 0.09);
  assert.ok(rms(accents, rate * 1.94, rate * 2, dry) > 0.05);
  assert.equal(rms(accents, rate * 2.5, rate * 2.75), 0);
  assert.ok(rms(accents, rate * 3, rate * 3.15) > 0.08);
  assert.equal(rms(accents, rate * 4.8, n), 0);
  const mono = (await render({ width: 0 })).B.stems[0];
  assert.ok(mono[0].every((x, i) => x === mono[1][i]));
  const wide = (await render({ width: 100 })).B.stems[0];
  assert.ok(rms(wide[0], rate, 2 * rate, wide[1]) > 0.08);
  const warm = (await render({ warmth: 100 })).B.stems[0][0];
  const cool = (await render({ warmth: 0 })).B.stems[0][0];
  assert.ok(rms(warm, rate, 2 * rate) > 1.25 * rms(cool, rate, 2 * rate));

  const preset = { ...original.B.state, key: 'car', engine: 'score', duration: 30 };
  assert.ok(api.compatible(preset));
  for (const change of [{ offsetFrames: 1 }, { warmth: 49 }, { width: 51 }, { padHits: pads }]) {
    assert.ok(!api.compatible({ ...preset, ...change }));
  }
  const current = await render({ offsetFrames: 5, padHits: pads, warmth: 64, width: 70 });
  const takes = await api.liveTakes(current.B.state, current);
  assert.equal(takes.versions.length, 3);
  for (const take of takes.versions) {
    const a = take.stems[0][0];
    assert.equal(rms(a, 0, rate * 0.19), 0);
    assert.equal(rms(a, rate * 2.6, rate * 2.7), 0);
    assert.ok(rms(a, rate * 0.5, rate * 0.6) > 0.1);
    URL.revokeObjectURL(take.url);
  }
  assert.ok(takes.versions[0].stems[0][0].every((x, i) => x === current.B.stems[0][0][i]));
  const zip = fflate.unzipSync(new Uint8Array(await (await api.zip(current.B)).arrayBuffer()));
  const meta = JSON.parse(fflate.strFromU8(zip['edicion.json']));
  assert.deepEqual(meta.ajustes.padHits, pads);
  assert.equal(meta.ajustes.offsetFrames, 5);
  for (const file of ['musica.wav', 'mezcla.wav']) {
    const pcm = new DataView(zip[file].buffer, zip[file].byteOffset + 44);
    assert.equal(pcm.byteLength, n * 4);
    for (let i = 0; i < n; i += 97) {
      const sample = current.B.stems[0][0][i];
      if (Math.abs(sample) < 0.88) assert.equal(pcm.getInt16(i * 4, true), Math.round(sample * 32767) || 0);
    }
  }
  assert.ok(ref.every((x, i) => current.A.stems[0][0][i] === x));
  const reset = (await render({})).B.stems[0][0];
  assert.ok(reset.every((x, i) => x === dry[i]));
  assert.equal(synthCount, 0);
  const synth = await api.render({ key: p.key, engine: 'score' });
  const changed = await api.render({ ...synth.B.state, padHits: pads, width: 60, offsetFrames: 2 });
  assert.equal(changed.ctx.dry, synth.ctx.dry);
  assert.equal(synthCount, 1, 'Las teclas y el desplazamiento no recomponen la base.');
  const solo = await api.localFile(new Map([['track', track(100, 'solo.wav')], ['style', 'car']]));
  const region = await api.render({
    key: solo.key, edits: [[0, 0.6, 1]], start: 1, end: 2.4,
    offsetFrames: -3, padHits: pads, warmth: 64
  });
  const prior = synthCount;
  const variants = await api.liveTakes(region.B.state, region);
  assert.equal(synthCount - prior, 2, 'Cada alternativa añade solo una síntesis nueva.');
  for (const take of variants.versions) {
    const restored = await api.render(take.state);
    assert.ok(take.stems[0][0].every((x, i) => x === restored.B.stems[0][0][i]),
      'Al elegir la toma deben conservarse las teclas sin duplicarlas.');
    URL.revokeObjectURL(take.url);
  }
  console.log('OK · pulso, secuencia, color, referencia A, tomas JEPA, archivo ZIP y caché');
}
main().catch(error => { console.error(error); process.exitCode = 1; });
