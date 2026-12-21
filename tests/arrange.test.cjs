'use strict';
// node tests/arrange.test.cjs. Sin red, códecs ni reproducción.
const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const src = file => fs.readFileSync(__dirname + '/../docs/web/' + file + '.js', 'utf8');
const studio = vm.compileFunction(src('browser') + ';return StudioWeb;', ['OfflineAudioContext'])(class {});
const window = {};
for (const name of ['highlights', 'arrange']) {
  vm.compileFunction(src(name), ['window', 'StudioWeb'])(window, studio);
}
const { plan, nearest } = window.Arrange;
const rate = 48000;
function version(duration, tempo = 0) {
  const channel = () => new Float32Array(rate * duration);
  return { stems: [[channel(), channel()], [channel(), channel()]], state: { duration, tempo }, shots: [] };
}
function tone(v, track, a, b, hz, gain, hit = false) {
  const [l, r] = v.stems[track];
  for (let i = Math.round(a * rate); i < Math.round(b * rate); i++) {
    const t = i / rate;
    const x = gain * Math.sin(2 * Math.PI * hz * t) * (hit ? Math.exp(-24 * (t - a)) : 1);
    l[i] += x;
    r[i] += hit ? -x : x;
  }
}
function validate(points, length, gap) {
  assert.ok(points.length >= 2 && points.length <= 12);
  assert.equal(points[0].at, 0);
  points.forEach(({ at, weight, reason }, i) => {
    assert.ok(at >= 0 && at < length);
    assert.ok(Math.abs(at * 25 - Math.round(at * 25)) < 1e-8);
    assert.ok(weight >= 0 && weight <= 1);
    assert.ok(reason.length && reason.length <= 26);
    assert.ok((points[i + 1]?.at ?? length) - at >= gap - 1e-8);
  });
}
const v = version(18, 120);
tone(v, 0, 0, 18, 277, 0.037);
for (let i = 0; i < 36; i++) tone(v, 0, i / 2, i / 2 + 0.15, i % 4 ? 146 : 78, i % 4 ? 0.31 : 0.62, true);
v.shots = [0, 2, 4, 6, 8, 9, 10, 12, 14, 16];
const six = plan(v, { duration: 6 });
assert.equal(six.length, 4);
assert.equal(plan(v, { duration: 15 }).length, 7);
assert.deepEqual(plan(v, { duration: 6, pace: 'beat', seed: 0 }), six);
const alternate = plan(v, { duration: 6, seed: 1 });
assert.ok(alternate.some((point, i) => Math.abs(point.at - six[i].at) > 0.2));
assert.deepEqual(plan(v, { duration: 6, seed: 1 }), alternate);
for (const duration of [6, 15]) {
  let prior = 0;
  for (const [pace, min] of [['slow', 1.2], ['beat', 0.84], ['fast', 0.56]]) {
    const points = plan(v, { duration, pace });
    validate(points, duration, min);
    assert.ok(points.length > prior);
    prior = points.length;
  }
}
validate(plan(v, { duration: 1 }), 1, 0.48);
const start = 5.12;
for (const p of plan(v, { start, duration: 6 }).slice(1)) {
  const absolute = start + p.at;
  assert.ok(v.shots.some(s => Math.abs(s - absolute) < 0.041));
  assert.ok(window.Highlights.envelope(v)(absolute).hit > 0.3);
}
const speech = version(18);
tone(speech, 1, 4, 6, 120, 0.2);
const guarded = {
  ...v, stems: [v.stems[0], speech.stems[1]],
  state: { ...v.state, caption: { subtitles: { items: [{ start: 1.04, end: 2.86 }] } },
    padHits: [{ kind: 'pause', time: 8 }, { kind: 'end', time: 13 }] }
};
for (const seed of [0, 1, 2]) {
  const result = plan(guarded, { start: 0.12, duration: 15, seed });
  validate(result, 15, 0.84);
  for (const { at } of result.slice(1)) {
    const t = at + 0.12;
    assert.ok(!(t > 1.04 && t < 2.86));
    assert.ok(!(t > 4 && t < 6));
    assert.ok(!(t >= 8 && t < 8.48));
    assert.ok(t <= 13);
  }
}
const sparse = version(16);
tone(sparse, 0, 10.12, 11, 220, 0.25);
tone(sparse, 0, 11.44, 12, 100, 0.4);
tone(sparse, 0, 14.4, 14.8, 120, 0.5);
assert.equal(nearest(sparse, 10.24, 9.3, 15.8), 10.12);
assert.equal(nearest(sparse, 11.22, 9.3, 15.8), 11.44);
assert.equal(nearest(sparse, 12.77, 9.3, 15.8), 12.76);
assert.ok(nearest(sparse, 11.22, 10.83, 11.31) <= 11.31);
assert.ok(nearest(sparse, 9.9, 10.25, 10.49) >= 10.25);
const silent = plan(sparse, { duration: 5 });
validate(silent, 5, 0.84);
assert.equal(silent.length, 2);
console.log('OK · tres ritmos, variantes, cortes relativos, voz, pausas, cierre e imán absoluto');
