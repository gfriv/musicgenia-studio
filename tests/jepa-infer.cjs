'use strict';
// Proceso auxiliar de jepa-parity.py. Lee dos ventanas binarias por stdin.
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { performance } = require('node:perf_hooks');
const web = path.join(__dirname, '../docs/web');
const manifest = require('../docs/web/jepa-weights.json');
require('../docs/web/jepa-signal.js');
require('../docs/web/jepa-encoder.js');

async function infer(kind, file) {
  assert.ok(kind === 'a' || kind === 'v', 'Se requiere a o v');
  const model = manifest[kind];
  assert.equal(manifest.version, 1);
  assert.equal(fs.statSync(file).size, model.size, 'Tamaño de pesos incorrecto');
  const input = fs.readFileSync(0);
  const Type = kind === 'a' ? Float32Array : Uint8Array;
  const count = kind === 'a' ? 40000 : 8 * 80 * 80 * 3;
  const stride = count * Type.BYTES_PER_ELEMENT;
  assert.equal(input.length, 2 * stride, 'Se esperaban dos ventanas completas');
  const samples = [0, 1].map(i => new Type(input.buffer, input.byteOffset + i * stride, count));
  const bytes = fs.readFileSync(path.join(web, 'jepa-kernels.wasm'));
  const fd = fs.openSync(file, 'r');
  let loadMs = 0;

  // Equivalente local a JepaWeights.load. Cada bloque se lee por su intervalo
  // exacto, se verifica y se libera cuando el codificador deja de usarlo.
  async function load(requested, part) {
    const startTime = performance.now();
    assert.equal(requested, kind);
    const tensors = {};
    for (const block of model.parts[part]) {
      const buffer = Buffer.allocUnsafeSlow(block.end - block.start);
      let offset = 0;
      while (offset < buffer.length) {
        const n = fs.readSync(fd, buffer, offset, buffer.length - offset, block.start + offset);
        assert.ok(n > 0, 'Bloque de pesos incompleto');
        offset += n;
      }
      assert.equal(createHash('sha256').update(buffer).digest('hex'), block.sha256,
        'Bloque de pesos incorrecto ' + kind + '/' + part);
      for (const [name, [start, end, shape]] of Object.entries(block.tensors)) {
        assert.ok(start >= block.start && end <= block.end && end > start, name);
        const size = shape.reduce((a, b) => a * b, 1);
        assert.equal(end - start, size * 4, name);
        tensors[name] = new Float32Array(buffer.buffer, buffer.byteOffset + start - block.start, size);
      }
    }
    loadMs += performance.now() - startTime;
    return tensors;
  }

  try {
    const started = performance.now();
    const out = await globalThis.JepaEncoder.encode(kind, samples, bytes, load, () => {});
    const seconds = (performance.now() - started) / 1000;
    assert.equal(out.length, 2);
    const vectors = out.map(row => {
      assert.ok(row instanceof Float32Array && row.every(Number.isFinite), 'Vector no válido');
      assert.equal(row.length, kind === 'a' ? 768 : 1024);
      return Array.from(row);
    });
    process.stdout.write(JSON.stringify({ vectors, seconds, loadSeconds: loadMs / 1000 }));
  } finally {
    fs.closeSync(fd);
  }
}

infer(...process.argv.slice(2)).catch(error => {
  console.error(error);
  process.exitCode = 1;
});
