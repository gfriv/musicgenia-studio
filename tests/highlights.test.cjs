'use strict';
// node tests/highlights.test.cjs. Sin archivos de audio, red ni reproducción.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = name => fs.readFileSync(__dirname + '/../docs/web/' + name + '.js', 'utf8');
const studio = vm.compileFunction(source('browser') + ';return StudioWeb;', ['OfflineAudioContext'])(class {});
const window = {};
vm.compileFunction(source('highlights'), ['window', 'StudioWeb'])(window, studio);
const { suggest, envelope } = window.Highlights;
const rate = 48000;

function version(duration) {
  const channel = () => new Float32Array(Math.round(duration * rate));
  return { stems: Array.from({ length: 3 }, () => [channel(), channel()]), state: { duration, tempo: 120 } };
}
function tone(v, track, start, end, hz, gain, opposite = false) {
  const [l, r] = v.stems[track];
  for (let i = Math.round(start * rate); i < Math.round(end * rate); i++) {
    const t = i / rate;
    const value = (typeof gain === 'function' ? gain(t) : gain) * Math.sin(2 * Math.PI * hz * t);
    l[i] += value;
    r[i] += opposite ? -value : value;
  }
}
const v = version(60);
// Tres situaciones separadas por silencios. La música inicial se anularía en mono.
tone(v, 0, 4, 18, 70, 0.15, true);
for (let t = 4; t < 18; t += 0.5) tone(v, 0, t, t + 0.1, 160, x => 0.4 * Math.exp(-32 * (x - t)));
tone(v, 0, 19, 35, 950, 0.08);
tone(v, 1, 21.28, 24.24, 240, 0.12);
tone(v, 1, 25.44, 28.76, 190, 0.11);
tone(v, 2, 31, 34, 7200, 0.17);
tone(v, 0, 40, 58, 420, t => 0.04 + (t - 40) * 0.014);
tone(v, 0, 58, 60, 420, t => 0.292 * (60 - t) / 2);
const shots = [0, 5, 7, 9, 10, 12, 16, 19, 23, 29, 33, 35, 37, 44, 55, 59];
const clips = suggest(v, shots, 6);
assert.equal(clips.length, 3);
assert.ok(Math.abs(clips[0].start - 4) <= 0.04, 'Comenzar cerca del primer tiempo.');
assert.ok(clips.some(c => c.start <= 21.28 && c.end >= 24.24));
assert.ok(clips.some(c => c.end === 60), 'La salida musical debe estar representada.');
assert.equal(new Set(clips.map(c => c.label)).size, 3);
assert.deepEqual(suggest(v, shots, 6), clips, 'Misma versión y parámetros, mismo resultado.');
for (let i = 0; i < clips.length; i++) {
  const c = clips[i];
  assert.ok(c.start >= 0 && c.end <= 60 && Math.abs(c.end - c.start - 6) < 1e-8);
  assert.ok(c.score >= 0 && c.score <= 1 && (!i || c.score <= clips[i - 1].score));
  assert.ok(c.label.length < 28 && c.reason.length > 10);
  assert.ok(!/puntuación|score/i.test(c.label + c.reason));
  for (const t of [c.start, c.end]) {
    assert.ok(Math.abs(Math.round(t * 25) - t * 25) < 1e-8);
    assert.ok(!(t > 21.28 && t < 24.24) && !(t > 25.44 && t < 28.76), 'Evitar cortes en la voz.');
  }
  for (const prev of clips.slice(0, i)) assert.ok(Math.abs(prev.start - c.start) > 3.4);
}
const captions = { subtitles: { items: [{ start: 3.5, end: 5.32 }, { start: 8.5, end: 10.1 }] } };
const guarded = suggest({ ...v, state: { ...v.state, caption: captions } }, shots, 6);
assert.ok(guarded.length > 0);
for (const c of guarded) {
  for (const t of [c.start, c.end]) {
    assert.ok(!captions.subtitles.items.some(word => t > word.start && t < word.end));
  }
}

const sample = envelope(v);
assert.equal(sample, envelope(v));
assert.equal(sample(4), sample(4.039));
assert.ok(sample(4).hit > 0.85 && sample(4.4).hit < 0.1);
const bass = sample(6.2), high = sample(31.52);
assert.ok(bass.bass > 0.45 && bass.high < 0.04);
assert.ok(high.high > 0.65 && high.bass < 0.05);
assert.ok(sample(21.48).level > sample(30).level);
for (const [x, hz] of [[bass, 70], [high, 7200]]) {
  const peak = x.bands.indexOf(Math.max(...x.bands));
  const expected = 35 * Math.log(hz / 35) / Math.log(18000 / 35);
  assert.ok(Math.abs(peak - expected) < 1.5, 'Frecuencia de pico en la banda logarítmica correcta.');
}
for (let i = 1499; i >= 0; i--) {
  const x = sample(i / 25);
  assert.ok(Array.isArray(x.bands) && x.bands.length === 36);
  assert.ok([x.level, x.hit, x.bass, x.high, ...x.bands].every(y => Number.isFinite(y) && y >= 0 && y <= 1));
  assert.equal(sample(i / 25), x);
}
assert.deepEqual(envelope({ ...v })(31.52), high, 'El salto directo y la reproducción inversa deben coincidir.');
const silent = version(5);
assert.deepEqual(suggest(silent, [1, 2], 2), []);
assert.deepEqual(sample(38), envelope(silent)(1));
assert.ok(sample(38).bands.every(x => x === 0) && sample(38).level === 0);
const short = version(5.019);
tone(short, 0, 0.5, 4.5, 440, 0.12);
assert.equal(suggest(short, [], 10)[0].end, 5);
assert.deepEqual(suggest(short, [], 0), []);
assert.deepEqual(suggest(short, [], NaN), []);
console.log('OK · 60 s, tres regiones distintas, voz, subtítulos, silencio y 1.500 fotogramas de espectro');
