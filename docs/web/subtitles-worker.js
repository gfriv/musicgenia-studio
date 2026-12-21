// The main thread creates this worker only after the user opts in.
'use strict';
const revision = '5332fcc35e32a33b86612b9a57a89be7906102b1';
const runtime = 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1/dist/transformers.min.js';
self.onmessage = async ({data:{samples,language}}) => {
  let phase = 'load';
  try {
    const {pipeline,env} = await import(runtime);
    env.allowLocalModels = false;
    env.useBrowserCache = Boolean(self.caches);
    env.backends.onnx.wasm.numThreads = 1;
    env.backends.onnx.wasm.proxy = false;
    const files = new Map();
    let last = 0;
    const asr = await pipeline('automatic-speech-recognition','Xenova/whisper-tiny',{
      revision, device:'wasm', dtype:'q8',
      progress_callback(e) {
        if(e.status!=='progress'||!e.file?.endsWith('.onnx')) return;
        files.set(e.file,e.loaded);
        const pct = Math.min(100,Math.floor([...files.values()].reduce((a,b)=>a+b,0)/408526.75));
        if(pct>last) postMessage({type:'progress',pct:last=pct});
      }
    });
    phase = 'run';
    postMessage({type:'ready'});
    const options = {task:'transcribe',return_timestamps:true,chunk_length_s:28,stride_length_s:3,do_sample:false};
    if(['spanish','english','portuguese'].includes(language)) options.language=language;
    const {chunks,text} = await asr(samples,options);
    postMessage({type:'done',chunks,text});
  } catch (e) {
    postMessage({type:'error',phase:/memory|allocation|bounds|buffer/i.test(String(e))?'memory':phase});
  }
};
