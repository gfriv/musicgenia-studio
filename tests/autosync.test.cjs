'use strict';
// node tests/autosync.test.cjs. Entradas deterministas sin navegador ni muestras externas.
const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const source = name => fs.readFileSync(__dirname + '/../docs/web/' + name + '.js', 'utf8');
const studio = vm.compileFunction(source('browser') + ';return StudioWeb;', ['OfflineAudioContext'])(class {});
const window = {};
vm.compileFunction(source('autosync'), ['window', 'StudioWeb'])(window, studio);
const { analyze } = window.AutoSync;

const duration = 12, rate = 48000, cuts = [0, 1.52, 2.4, 3.8, 5.04, 7.56, 8.36, 9.52, 11.12];
function impulses(times) {
  const left = new Float32Array(rate * duration), right = left.slice();
  for (const t of times) {
    const start = Math.round(t * rate);
    for (let i = 0; i < 4800; i++) {
      const sample = 0.62 * Math.sin(2 * Math.PI * 180 * i / rate) * Math.exp(-60 * i / rate);
      left[start + i] = sample;
      right[start + i] = -sample;
    }
  }
  return [left, right];
}
for (const frames of [-12, -6, -2, 0, 2, 7, 10, 20]) {
  const dry = impulses(cuts.slice(1).map(t => t - frames / 25));
  const plan = analyze(dry, cuts, { duration });
  assert.equal(plan.after.offset, frames);
  assert.ok(plan.after.error < 0.005);
  assert.ok(plan.after.error <= plan.before.error + 1e-10);
  assert.equal(plan.after.rows.length, cuts.length - 1);
}
// Varios desplazamientos coinciden igualmente bien en música repetitiva.
// Debe ganar el que menos cabecera o cola elimina.
const regular = impulses(Array.from({ length: 22 }, (_, i) => 0.12 + i * 0.5));
const period = analyze(regular, [0, 2, 4, 6, 8, 10], { duration });
assert.equal(period.after.offset, -3);
const centered = impulses(cuts.slice(1));
const corrected = analyze(centered, cuts, { duration, offsetFrames: 5 });
assert.equal(corrected.after.offset, 0);
assert.ok(Math.abs(corrected.before.error - 0.2) < 0.005);
assert.equal(analyze(centered, [0, 1.12], { duration, offsetFrames: 3 }).after.offset, 3);
assert.equal(analyze(impulses([]), cuts, { duration }).after.offset, 0);
assert.equal(analyze(centered, [0], { duration }).before.rows.length, 0);

const pads = [{ kind: 'pause', time: 2.4 }, { kind: 'hit', time: 3.8 }, { kind: 'end', time: 9.52 }];
const state = { duration, padHits: pads, markers: [4.32, 4.33] };
const prior = JSON.stringify(state);
const plan = analyze(centered, cuts, state);
assert.ok(!plan.after.rows.some(r => r.time === 2.4 || r.time > 9.6));
assert.ok(plan.after.rows.find(r => r.time === 3.8).locked);
assert.equal(plan.after.rows.filter(r => r.weight > 1).length, 1);
assert.ok(plan.suggested.length > 0);
for (const h of plan.suggested) {
  assert.ok(['hit', 'rise'].includes(h.kind));
  assert.ok(pads.every(p => Math.abs(h.time - p.time) > 0.6));
}
assert.ok(plan.withAccents(plan.suggested).error <= plan.after.error);
assert.equal(JSON.stringify(state), prior);
assert.equal(analyze(centered, cuts, { duration, padHits: Array(48).fill(pads[0]) }).suggested.length, 0);
console.log('OK · desplazamiento, pulsos repetidos, silencio, marcas, pausas, cierre y acentos protegidos');
