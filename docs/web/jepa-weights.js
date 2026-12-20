// Classic worker. Import this file from a worker in docs/web/.
// Ranges and hashes come from artwork/jepa_manifest.py, never from the CDN.
(() => {
  'use strict';
  const DB = 'musicgenia-jepa-weights', STORE = 'blocks';
  const key = (kind,b) => kind + ':' + b.start + ':' + b.sha256;
  const size = b => b.end - b.start;
  const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
  let manifest;

  function index() {
    if (!manifest) {
      manifest = fetch(new URL('jepa-weights.json', self.location.href), {mode:'same-origin'})
        .then(async r => {
          if (!r.ok) throw Error('No se pudo abrir el índice de pesos JEPA.');
          const m = await r.json();
          if (m.version !== 1) throw Error('Versión del índice JEPA incompatible.');
          return m;
        })
        .catch(e => { manifest = null; throw e; });
    }
    return manifest;
  }

  // End the transaction before hashing, downloading or returning typed views.
  async function cache(mode, operation) {
    const db = await new Promise((resolve,reject) => {
      const request = indexedDB.open(DB, 1);
      request.onupgradeneeded = () => request.result.createObjectStore(STORE);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    try {
      return await new Promise((resolve,reject) => {
        const tx = db.transaction(STORE, mode);
        tx.onabort = () => reject(tx.error);
        const request = operation(tx.objectStore(STORE));
        tx.oncomplete = () => resolve(request.result);
      });
    } finally { db.close(); }
  }

  async function valid(buffer, block) {
    if (!(buffer instanceof ArrayBuffer) || buffer.byteLength !== size(block)) return false;
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', buffer));
    const hex = Array.from(digest, n => n.toString(16).padStart(2,'0')).join('');
    return hex === block.sha256;
  }

  async function download(model, block, attempt) {
    const controller = new AbortController();
    let timer;
    function keepAlive() {
      clearTimeout(timer);
      timer = setTimeout(() => controller.abort(), 60000);
    }
    keepAlive();
    try {
      const path = new URL(model.url);
      path.searchParams.set('download', 'true');
      path.searchParams.set('block', String(block.start));
      if (attempt) path.searchParams.set('retry', String(Date.now()));
      const range = block.start + '-' + (block.end-1);
      const r = await fetch(path, {
        mode:'cors', credentials:'omit', cache:'no-store', signal:controller.signal,
        headers:{Range:'bytes=' + range}
      });
      if (r.status !== 206) throw Error('Se esperaba un intervalo HTTP 206. Se recibió ' + r.status + '.');
      if (r.headers.get('content-range') !== 'bytes ' + range + '/' + model.size ||
          (r.headers.has('content-length') && Number(r.headers.get('content-length')) !== size(block))) {
        throw Error('El servidor no entregó el intervalo solicitado.');
      }
      const reader = r.body.getReader(), data = new Uint8Array(size(block));
      let n = 0;
      while (true) {
        keepAlive();
        const {value,done} = await reader.read();
        if (done) break;
        if (n + value.byteLength > data.byteLength) throw Error('Intervalo JEPA demasiado grande.');
        data.set(value,n);
        n += value.byteLength;
      }
      if (n !== data.byteLength) throw Error('Descarga JEPA incompleta.');
      return data.buffer;
    } finally {
      clearTimeout(timer);
      controller.abort(); // Includes HTTP 200: never consume an entire checkpoint.
    }
  }

  async function read(kind, model, block, status) {
    const id = key(kind,block);
    let cached;
    try { cached = await cache('readonly', s => s.get(id)); }
    catch { status('No se pudo leer la caché JEPA. Se usará la red.'); }
    if (cached !== undefined) {
      if (await valid(cached,block)) return cached;
      cached = null;
      status('Bloque dañado en caché. Se descargará de nuevo.');
      try { await cache('readwrite', s => s.delete(id)); } catch { /* Replaced on write. */ }
    }
    for (let attempt=0; attempt<3; attempt++) {
      let buffer;
      try {
        buffer = await download(model,block,attempt);
        if (!await valid(buffer,block)) throw Error('El SHA-256 del bloque JEPA no coincide.');
      } catch (e) {
        if (attempt === 2) throw Error('No se pudo verificar la descarga JEPA. ' + e.message);
        buffer = null;
        status('Reintentando descarga JEPA (' + (attempt+1) + '/2)…');
        await sleep(900 * (attempt+1));
        continue;
      }
      try { await cache('readwrite', s => s.put(buffer,id)); }
      catch { status('No se pudo guardar el bloque JEPA en este navegador.'); }
      return buffer;
    }
  }

  async function load(kind, part, onStatus) {
    if (kind !== 'a' && kind !== 'v') throw Error('Codificador JEPA desconocido.');
    if (part !== 'pre' && (!Number.isInteger(part) || part<0 || part>=(kind==='a'?12:24)))
      throw Error('Capa JEPA fuera de rango.');
    if (!globalThis.crypto?.subtle) throw Error('Para verificar JEPA se necesita HTTPS o localhost.');
    const model = (await index())[kind];
    const status = typeof onStatus === 'function' ? onStatus : () => {};
    const out = {};
    for (const block of model.parts[part]) {
      const data = await read(kind,model,block,status);
      for (const [name,[start,end]] of Object.entries(block.tensors)) {
        out[name] = new Float32Array(data,start-block.start,(end-start)/4);
      }
    }
    return out; // Views share this block only. Nothing here retains past layers.
  }

  async function info() {
    const m = await index(), result = {a:0,v:0,totals:{a:0,v:0}};
    let keys;
    try { keys = new Set(await cache('readonly', s => s.getAllKeys())); }
    catch { keys = new Set(); }
    for (const kind of ['a','v']) {
      for (const block of Object.values(m[kind].parts).flat()) {
        result.totals[kind] += size(block);
        if (keys.has(key(kind,block))) result[kind] += size(block);
      }
    }
    return result;
  }

  async function clear() { await cache('readwrite', s => s.clear()); }
  globalThis.JepaWeights = Object.freeze({load,clear,info});
})();
