// The same script runs as a dedicated module worker only after the user opts in.
(() => {
  'use strict';
  const models = {
    smol: {
      label:'SmolLM2 135M', repo:'HuggingFaceTB/SmolLM2-135M-Instruct',
      revision:'12fd25f77366fa6b3b4b768ec3050bf629380bac', bytes:137147981, mb:162
    },
    qwen: {
      label:'Qwen2.5 0.5B', repo:'onnx-community/Qwen2.5-0.5B-Instruct',
      revision:'22942cb7d7ba4cc81bb4673549ca4d4614469b5e', bytes:512096557, mb:542
    }
  };
  const runtime = 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1/dist/transformers.min.js';
  if (typeof document === 'undefined') {
    let tok, model;
    async function load(spec) {
      const {env, AutoTokenizer, AutoModelForCausalLM} = await import(runtime);
      env.allowLocalModels = false;
      env.useBrowserCache = Boolean(self.caches);
      env.backends.onnx.wasm.numThreads = 1;
      env.backends.onnx.wasm.proxy = false;
      const revision = spec.revision;
      tok = await AutoTokenizer.from_pretrained(spec.repo, {revision});
      let prev = -1;
      model = await AutoModelForCausalLM.from_pretrained(spec.repo, {
        revision, device:'wasm', dtype:'q8',
        progress_callback(e) {
          if (e.status !== 'progress' || !e.file?.endsWith('.onnx')) return;
          const pct = Math.floor(100 * e.loaded / spec.bytes);
          if (pct !== prev) postMessage({type:'progress', pct:prev=pct});
        }
      });
      postMessage({type:'ready'});
    }
    // Score the next token, restricted to one letter per possible edit. Never run
    // model-generated code or accept arbitrary state keys, URLs or numeric values.
    async function rank(text, labels, hint) {
      const letters = Array.from('ABCDE').slice(0, labels.length);
      const options = labels.map((x,i) => letters[i]+' = '+x+'.').join(' ');
      const content = 'Elige la letra de la acción musical. '+options+' Responde solo '+letters.join(' o ')+'.';
      const prompt = tok.apply_chat_template([{role:'system',content},{role:'user',content:text}],
        {tokenize:false, add_generation_prompt:true});
      const inputs = tok(prompt, {add_special_tokens:false});
      if (inputs.input_ids.size > 200) return -1;
      const out = await model(inputs);
      try {
        const {data, dims} = out.logits;
        const scores = letters.map((x,i) => {
          const ids = tok.encode(x, {add_special_tokens:false});
          // A literal command ("salida", "acústica", "baja") is additional
          // evidence, not a second model response. Implicit requests get no bias.
          const bias = i === hint ? 3 : 0;
          return ids.length === 1 ? data[data.length - dims.at(-1) + ids[0]] + bias : NaN;
        });
        if (!scores.every(Number.isFinite)) throw new Error('logits');
        const top = Math.max(...scores);
        const next = [...scores].sort((a,b) => b-a)[1];
        return top - next < 0.15 ? -1 : scores.indexOf(top);
      } finally {
        Object.values(out).forEach(t => t?.dispose?.());
        Object.values(inputs).forEach(t => t?.dispose?.());
      }
    }
    self.onmessage = async ({data}) => {
      try {
        if (data.type === 'load') await load(models[data.key]);
        else postMessage({type:'result', index:await rank(data.text, data.labels, data.hint)});
      } catch (e) {
        const reason = /memory|allocation|bounds|buffer/i.test(String(e)) ? 'memory' : 'runtime';
        postMessage({type:'error', reason});
      }
    };
    return;
  }

  const workerURL = document.currentScript.src;
  let box, selector, start, stop, status, info, worker, pending, timer;
  const active = () => Boolean(selector?.value);
  const clamp = (n,lo,hi) => Math.max(lo,Math.min(hi,n));
  const fold = t => t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/−/g,'-');
  // The host handles timeline edits and history. Each LLM call handles a single
  // global mix or composition instruction. Only explicit numbers can set a target.
  function candidates(text, state) {
    const s = fold(text);
    if (/deshaz|deshacer|reinici|restaur|otra toma|otra voz|locucion alternativa|seleccion|tramo|compas|entre .+ y |del? .+ al? |desde |recort|acorta|duracion|(?:15|30)\s*s|(?:cambia|otro|nuevo|rehaz).*(?:final|cierre)|\b(?:y|luego)\b|silencia|apaga|activa|aisla|quita|elimina|\bsolo\b/.test(s)) return null;
    const nums = s.match(/[-+]?\d+(?:[.,]\d+)?/g) || [];
    if (nums.length > 1 || /\b(no|nunca|excepto|sin cambiar)\b/.test(s)) return null;
    const num = nums.length ? Number(nums[0].replace(',','.')) : null;
    const current = (k,fallback=0) => Number.isFinite(state[k]) ? state[k] : fallback;
    const synth = patch => ({engine:'score', musicOff:false, ...patch});
    const option = (label,patch,summary,exact=false) => ({label,patch,summary,exact});
    const pair = (key,target,min,max,step,unit,base=0,compose=false) => {
      const delta = Math.abs(num ?? step);
      const up = /^(?:sube|aumenta|eleva|acelera|incrementa|mas )|\+\d/.test(s);
      const down = /^(?:baja|reduce|disminuye|ralentiza|menos )|-\d/.test(s);
      const absolute = num !== null && (/\ba\s*[-+]?\d|\b(?:pon|fija|ajusta|deja)\b/.test(s) ||
        (!up && !down && /\bbpm\b|%/.test(s)));
      const start = current(key,base) || (key==='tempo' ? base : 0);
      return [1,-1].map(sign => {
        const action = (sign===1 ? 'subir ' : 'bajar ')+target;
        const value = clamp(Math.round(absolute ? num : start+sign*delta),min,max);
        const patch = {[key]:value};
        const contradicts = !absolute && (sign===1 ? down : up);
        const exact = absolute ? (sign===1 ? num>=start : num<start) : (sign===1 ? up : down);
        return option(action, contradicts ? null : compose ? synth(patch) : patch, target+' a '+value+' '+unit,exact);
      });
    };
    if (/fundid|fade|desvane|entrada gradual|salida gradual/.test(s)) {
      const sec = clamp(Math.round((num ?? 2)*10)/10,0,5);
      return [option('fundido de entrada', {fadeIn:sec},'entrada de '+sec+' s',/entrada|fade[ -]?in/.test(s)),
              option('fundido de salida', {fadeOut:sec},'salida de '+sec+' s',/salida|fade[ -]?out/.test(s))];
    }
    if (/estereo|anchura|amplitud espacial|abre la mezcla|estrecha la mezcla/.test(s))
      return pair('width','la anchura estéreo',0,100,10,'%',50);
    if (/calidez|calid[ao]|mas frio|mas fria/.test(s))
      return pair('warmth','la calidez',0,100,10,'%',50);
    if (/textura|ambiental|atmosfer|etere|flotante|acustic|guitarra|minimal|auster|desnud|pulsante|electronica/.test(s)) {
      return [['ambient','ambiente etéreo',/ambient/],['acoustic','sonido acústico',/acustic/],
              ['minimal','textura minimalista',/minimal/],['pulse','pulso electrónico',/puls[oa]|electronic/],
              ['original','textura original',/original/]].map(([texture,label,re]) =>
        option(label,synth({texture}),label,re.test(s)));
    }
    if (/tempo|bpm|pulsaciones|acelera|ralentiza|mas rapid|mas lent/.test(s)) {
      return pair('tempo','el tempo',60,180,8,'BPM',120,true);
    }
    if (/swing|balanceo/.test(s)) return pair('swing','el swing',0,60,10,'%',0,true);
    if (/energia|intensidad|energi[co]|vigor|suene mas potente/.test(s)) return pair('energy','la energía',0,100,12,'%',65,true);
    if (/voz|locucion|voces|narrador|dialogo|palabras/.test(s)) {
      if (/espacio|entiend|entender|clar[ao]|tapa|pisa|debajo|bajo la voz|mientras|cuando|duck/.test(s))
        return pair('duck','la atenuación bajo la voz',0,24,4,'dB');
      return pair('voiceGain','la voz',-24,8,3,'dB');
    }
    if (/efecto|\bfx\b|ruido de fondo/.test(s)) return pair('fxGain','los efectos',-24,8,3,'dB');
    if (/musica|volumen|instrumental|banda sonora|base musical|\bdb\b/.test(s)) return pair('gain','la música',-24,8,3,'dB');
    return null;
  }
  function show(phase, msg='') {
    status.dataset.phase = phase;
    status.textContent = msg;
    status.hidden = !msg;
    const selected = models[selector.value];
    info.hidden = !selected || Boolean(worker);
    start.hidden = info.hidden;
    stop.hidden = !worker;
    stop.textContent = phase==='ready' ? 'Desactivar' : 'Cancelar';
    if (!info.hidden) {
      start.textContent = 'Descargar y activar';
      const memory = selector.value==='qwen' ? 'Uso alto de RAM. Con poca memoria elige SmolLM2. ' : 'Usa CPU y RAM locales. ';
      info.querySelector('span').textContent = '≈'+selected.mb+' MB con el motor. '+memory+'Hugging Face y jsDelivr sirven archivos que pueden quedar en caché. Las órdenes se procesan aquí. ';
      info.querySelector('a').href = 'https://huggingface.co/'+selected.repo+'/tree/'+selected.revision;
    }
  }
  function release(result={}) {
    clearTimeout(timer);
    worker?.terminate();
    worker = null;
    pending?.resolve(result);
    pending = null;
  }
  function fail(reason) {
    const messages = {
      memory:'Memoria insuficiente. Cierra pestañas o prueba el modelo pequeño.',
      timeout:'Tiempo de espera agotado. Comprueba la conexión.',
      runtime:'No se pudo ejecutar el modelo. Comprueba la red, WebAssembly y el espacio disponible.'
    };
    release(null);
    selector.value = '';
    show('error',messages[reason]+' Siguen activas las reglas.');
  }
  function load() {
    if (!active() || worker) return;
    const key = selector.value, spec = models[key];
    try {
      const w = worker = new Worker(workerURL, {type:'module', name:'music-director'});
      const watchdog = () => {clearTimeout(timer); timer=setTimeout(()=>fail('timeout'),180000)};
      watchdog();
      show('loading','Preparando '+spec.label+' en este equipo…');
      w.onerror = w.onmessageerror = () => {if (worker===w) fail('runtime')};
      w.onmessage = ({data}) => {
        if (worker!==w) return;
        if (data.type==='progress') {
          watchdog();
          show('loading',data.pct>=100 ? 'Preparando el modelo…' : 'Pesos · '+data.pct+' %');
        } else if (data.type==='ready') {
          clearTimeout(timer);
          show('ready','CPU local · Prueba «Sube la música 3 dB» o «Baja la voz».');
        } else if (data.type==='result' && pending) {
          clearTimeout(timer);
          const {resolve, options} = pending;
          pending = null;
          const hint = options.findIndex(o=>o.exact);
          const allowed = hint===-1 || data.index===hint;
          const pick = allowed && Number.isInteger(data.index) && options[data.index];
          show('ready',pick?.patch ? spec.label+' · '+pick.summary : 'Orden dudosa. Se probarán las reglas.');
          resolve(pick?.patch ?? null);
        } else fail(data.reason || 'runtime');
      };
      w.postMessage({type:'load', key});
    } catch {fail('runtime')}
  }
  async function interpret(input, state={}) {
    if (!active()) return null;
    if (!worker) {show('consent','Confirma la descarga o elige las reglas.'); return {}}
    if (status.dataset.phase!=='ready' || pending) return {};
    const text = String(input).trim();
    const options = text.length<=240 && !/[<>]/.test(text) && candidates(text,state||{});
    if (!options || options.filter(o=>o.exact).length>1) {
      show('ready','Esta orden pasa a las reglas locales.');
      return null;
    }
    show('running','Interpretando en la CPU…');
    return new Promise(resolve => {
      pending = {resolve, options};
      timer = setTimeout(()=>fail('timeout'),90000);
      worker.postMessage({type:'rank',text,labels:options.map(o=>o.label),hint:options.findIndex(o=>o.exact)});
    });
  }
  function mount() {
    const root = document.getElementById('directorModels');
    if (!root || box===root) return;
    release();
    box = root;
    box.innerHTML = `
      <style>
      #directorModels{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:6px;align-items:center;
        --director-accent:#ff7248;background:#191a1d;color:#fff4e8;padding:9px 10px;border-radius:7px;line-height:1.35;font-size:.81rem}
      body[data-skin=retro] #directorModels{--director-accent:#7fffd0}
      #directorModels [hidden]{display:none}
      #directorModels select,#directorModels button{border:1px solid #69717e;border-radius:5px;
        padding:6px 7px;font:inherit;min-width:0;cursor:pointer;background:#101113;color:#fff4e8}
      #directorModels button{font-weight:600;background:var(--director-accent);color:#101113;border-color:var(--director-accent)}
      #directorModels [data-stop]{background:#272a2f;color:#fff4e8;border-color:#69717e}
      #directorModels [data-status],#directorModels [data-info]{grid-column:1/-1;color:#bec5cf;font-size:.78rem}
      #directorModels [data-phase=error]{color:#ffbc9f}
      #directorModels a{color:var(--director-accent);text-decoration:underline}
      #directorModels :focus-visible{outline:2px solid #fff4e8;outline-offset:2px}
      #directorModels [data-start]{grid-column:1/-1}
      </style>
      <select aria-label="Intérprete de órdenes">
        <option value="">Reglas locales · sin descarga</option>
        <option value="smol">SmolLM2 135M · ≈162 MB</option>
        <option value="qwen">Qwen2.5 0.5B · ≈542 MB</option>
      </select>
      <button type="button" data-stop hidden>Cancelar</button>
      <div data-info hidden><span></span><a target="_blank" rel="noreferrer">Pesos ONNX</a></div>
      <button type="button" data-start hidden>Descargar y activar</button>
      <div data-status role="status" aria-live="polite" hidden></div>`;
    selector = box.querySelector('select');
    start = box.querySelector('[data-start]');
    stop = box.querySelector('[data-stop]');
    info = box.querySelector('[data-info]');
    status = box.querySelector('[data-status]');
    selector.onchange = () => {release(); show(active()?'consent':'idle')};
    start.onclick = load;
    stop.onclick = () => {
      const running = Boolean(pending);
      release();
      selector.value = '';
      show('idle',running ? 'Orden cancelada. Reglas activas.' : 'Modelo detenido. El navegador libera la RAM y puede conservar los archivos en caché.');
    };
    show('idle');
  }
  globalThis.Directors = Object.freeze({mount,active,interpret});
})();
