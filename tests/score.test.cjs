'use strict';
// Ejecutar con node tests/score.test.cjs. No requiere navegador ni dispositivo de audio.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const browser = {};
const source = fs.readFileSync(__dirname + '/../docs/web/score.js', 'utf8');
vm.compileFunction(source, ['window'], { filename: 'score.js' })(browser);
const score = browser.webScore;
const rate = 24000;
let renders = 0;
assert.equal(typeof score, 'function');
assert.equal(score('car', 0, 0.7, 43).length, 0);
for (const duration of [-1, NaN, Infinity]) {
  assert.throws(() => score('travel', duration, 0.7, 43), RangeError);
}

function render(style, duration, options, { seed = 43, variation = 0, shots = [], energy = 0.73 } = {}) {
  const args = [style, duration, energy, seed, variation, shots];
  if (options !== undefined) args.push(options);
  const pcm = score(...args);
  const label = JSON.stringify(args);
  assert.ok(pcm instanceof Float32Array, label);
  assert.equal(pcm.length, Math.round(duration * rate), label);
  assert.ok(pcm[0] === 0 && pcm[pcm.length - 1] === 0, 'Extremos sin fundido ' + label);
  let peak = 0, power = 0;
  for (const x of pcm) {
    peak = Math.max(peak, Math.abs(x));
    power += x * x;
  }
  const rms = Math.sqrt(power / pcm.length);
  assert.ok(peak < 0.9, 'Pico ' + peak + ' en ' + label);
  assert.ok(rms >= 0.115 && rms <= 0.126, 'RMS ' + rms + ' en ' + label);
  renders++;
  return pcm;
}

// La normalización global de cada mezcla puede alterar la ganancia de una sección.
function similarity(a, b) {
  assert.equal(a.length, b.length);
  let aa = 0, bb = 0, ab = 0;
  for (let i = 0; i < a.length; i++) {
    aa += a[i] * a[i];
    bb += b[i] * b[i];
    ab += a[i] * b[i];
  }
  return ab / Math.sqrt(aa * bb);
}

const styles = [];
for (const style of ['car', 'travel', 'sport', 'radio', 'trailer']) {
  const original = render(style, 2.125);
  const explicit = render(style, 2.125, { texture: 'original', tempo: 0, swing: 0 });
  assert.ok(original.every((x, i) => Object.is(x, explicit[i])), 'Compatibilidad ' + style);
  for (const prior of styles) assert.ok(similarity(original, prior) < 0.96, 'Estilos idénticos');
  styles.push(original);
}

const textures = [];
for (const texture of ['original', 'pulse', 'ambient', 'acoustic', 'minimal']) {
  const audio = render('travel', 2.625, { tempo: 120, texture });
  for (const prior of textures) assert.ok(similarity(audio, prior) < 0.96, 'Textura ' + texture);
  textures.push(audio);
}

const minimal = { texture: 'minimal', tempo: 120 };
const short = render('travel', 4, minimal);
const long = render('travel', 6, minimal);
assert.ok(similarity(short.subarray(0, rate), long.subarray(0, rate)) > 0.995, 'Entrada común');
const ending = pcm => pcm.subarray(-1.75 * rate);
assert.ok(similarity(ending(short), ending(long)) > 0.90, 'Firma final al cambiar la duración');

// Medir los ataques agudos durante 16 ms. A 120 BPM la segunda corchea pasa
// de 250 ms a un tercio de segundo al aplicar el máximo swing.
function attack(pcm, seconds) {
  const start = Math.round(seconds * rate);
  let power = 0;
  for (let i = start + 1; i <= start + 0.016 * rate; i++) {
    power += (pcm[i] - pcm[i - 1]) ** 2;
  }
  return power;
}
const pulse = { texture: 'pulse', tempo: 120 };
const swing = { ...pulse, swing: 60 };
const straight = render('car', 3.125, pulse);
const shuffled = render('car', 3.125, swing);
assert.ok(attack(straight, 0.25) > 2 * attack(shuffled, 0.25), 'Corchea recta');
assert.ok(attack(shuffled, 1 / 3) > 2 * attack(straight, 1 / 3), 'Corchea con swing');
for (const tempo of [60, 180]) {
  const pcm = render('car', 3.125, { ...pulse, tempo });
  const beat = 60 / tempo;
  assert.ok(attack(pcm, beat) > 2 * attack(pcm, beat - 0.022), 'Pulso a ' + tempo + ' BPM');
}

// Un corte fuera de la rejilla conserva su instante incluso con swing.
const time = 0.367;
const at = Math.round(time * rate);
const cued = render('car', 3.125, swing, { shots: [{ start: time }] });
assert.ok(similarity(cued.subarray(0, at), shuffled.subarray(0, at)) > 0.9999, 'Acento adelantado');
assert.ok(similarity(cued.subarray(at, at + 720), shuffled.subarray(at, at + 720)) < 0.9, 'Falta acento');
const alternate = render('car', 3.125, pulse, { variation: 2 });
const reseeded = render('car', 3.125, pulse, { seed: -397 });
assert.ok(similarity(ending(straight), ending(alternate)) < 0.99, 'Variación de cierre');
assert.ok(similarity(straight, reseeded) < 0.99, 'Cambio de semilla');

console.log('OK · webScore · ' + renders + ' mezclas · mono a 24 kHz');
