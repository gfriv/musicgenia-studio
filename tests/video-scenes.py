"""Offline scene and excerpt tests. Run python tests/video-scenes.py [msedge|chrome].

Uses the Playwright, NumPy and imageio-ffmpeg dependencies of video-export.py.
Both the source video and the painter encode frame numbers as binary bars.
FFmpeg reads those numbers back from the actual downloaded file.
"""
import functools
from http.server import ThreadingHTTPServer
from pathlib import Path
import runpy
import subprocess
import sys
import tempfile
import threading

import imageio_ffmpeg
import numpy as np
from playwright.sync_api import sync_playwright


helpers = runpy.run_path(str(Path(__file__).with_name("video-export.py")))
DOCS, Handler, ff = (helpers[k] for k in ("DOCS", "Handler", "ff"))


def source(dest):
    indices = np.arange(250, dtype=np.uint8)[:, None]
    stripes = np.unpackbits(indices, axis=1) * 210 + 20
    frames = np.broadcast_to(np.repeat(stripes, 32, axis=1)[:, None, :], (250, 144, 256))
    subprocess.run([imageio_ffmpeg.get_ffmpeg_exe(), "-v", "error", "-f", "rawvideo",
                    "-s", "256x144", "-pix_fmt", "gray", "-r", "25", "-i", "-",
                    "-c:v", "libx264", "-threads", "2", "-g", "25", "-pix_fmt", "yuv420p",
                    dest], input=frames.tobytes(), check=True)


EXPORT = """async options=>{
  const {start,total,seconds,video,fallback,cancel,fail}=options;
  const ctrl=new AbortController(), saved=window.VideoEncoder;
  const url=video ? URL.createObjectURL(await (await fetch('bars.mp4')).blob()) : null;
  let times=[];
  try {
    if(fallback)window.VideoEncoder=undefined;
    const n=Math.round(seconds*48000);
    const bytes=new ArrayBuffer(44+n*4), view=new DataView(bytes);
    const tag=(i,s)=>[...s].forEach((ch,j)=>view.setUint8(i+j,ch.charCodeAt(0)));
    const u32=(i,x)=>view.setUint32(i,x,true), u16=(i,x)=>view.setUint16(i,x,true);
    tag(0,'RIFF');u32(4,bytes.byteLength-8);tag(8,'WAVEfmt ');u32(16,16);
    u16(20,1);u16(22,2);u32(24,48000);u32(28,192000);u16(32,4);u16(34,16);
    tag(36,'data');u32(40,bytes.byteLength-44);
    const samples=new Int16Array(bytes,44);
    samples[2*4800]=30000;samples[2*(n-4800)+1]=30000;
    const scene={start,total,width:288,height:160,draw(g,v,t){
      times.push(t);
      if(fail)throw Error('painter failed');
      if(video ? !(v instanceof HTMLVideoElement) : v!==null)throw Error('Unexpected image source');
      if(g.canvas.width!==288||g.canvas.height!==160)throw Error('Canvas dimensions');
      if(v)g.drawImage(v,0,0,288,80);
      else {g.fillStyle='black';g.fillRect(0,0,288,80)}
      const stamp=Math.floor(t*25+1e-6);
      for(let j=0;j<8;j++){
        g.fillStyle=(stamp & (128>>j))?'white':'black';
        g.fillRect(j*36,80,36,80);
      }
      g.translate(200,20); // Canvas transforms must not leak between frames.
    }};
    const note=(x,mode)=>{if(cancel&&x>.1)ctrl.abort()};
    const title={enabled:true,main:'Invisible',line:'Invisible',position:65,style:'sun',
      subtitles:{items:[{start:0,end:10,text:'Invisible'}]}};
    const blob=await makeMovie(url,video?10:null,seconds,new Blob([bytes],{type:'audio/wav'}),
      note,title,ctrl.signal,scene);
    const a=document.createElement('a');a.href=URL.createObjectURL(blob);
    a.download='scene.mp4';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000);
    return {mode:blob.exportMode,times};
  } catch(e) {
    if(cancel||fail||start<0)return {error:e.name,message:e.message,count:times.length};
    throw e;
  } finally {window.VideoEncoder=saved;if(url)URL.revokeObjectURL(url)}
}"""


def decode(path, options):
    raw = ff("-i", path, "-an", "-pix_fmt", "gray", "-fps_mode", "passthrough",
             "-f", "rawvideo", "-")
    frames = np.frombuffer(raw, np.uint8).reshape((-1, 2, 80, 8, 36))
    means = frames[:, :, 8:-8, :, 6:-6].mean(axis=(2, 4))
    assert np.all((means < 60) | (means > 195)), "Unexpected title, caption or overlay"
    ids = np.packbits(means > 127, axis=2)[:, :, 0].astype(int)
    samples = np.frombuffer(ff("-i", path, "-vn", "-f", "f32le", "-"), "<f4").reshape((-1, 2))
    seconds, start = options["seconds"], options.get("start", 0)
    total = options.get("total", seconds)
    if options["fallback"]:
        assert abs(len(samples)/48000-seconds) < .35
        assert len(frames) >= seconds*6
        assert abs(ids[0, 1]/25-start) < .25
        assert abs(ids[-1, 1]/25-start-seconds) < .4
        clock = ids[:, 1]
    else:
        assert len(samples) == round(seconds*48000)
        assert np.argmax(abs(samples[:, 0])) == 4800
        assert np.argmax(abs(samples[:, 1])) == len(samples)-4800
        clock = round(start*25) + np.arange(round(seconds*25))
        assert np.array_equal(ids[:, 1], clock), ids
    expected = clock + (clock >= round(.52*total*25)) * round((10-total)*25)
    if options["video"]:
        if options["fallback"]:
            # Real-time capture permits small scheduling jitter around the cut.
            assert np.mean(abs(ids[:, 0]-expected) <= 5) > .84, ids
        else:
            assert np.array_equal(ids[:, 0], expected), ids
    else:
        assert not ids[:, 0].any()
    print(path.stem, len(samples), "samples,", len(frames), "frames,",
          "timeline", ids[0, 1], "-", ids[-1, 1], "source", ids[0, 0], "-", ids[-1, 0])


def test(base, tmp):
    bars = tmp/"bars.mp4"
    source(bars)
    channel = sys.argv[1] if len(sys.argv)>1 else ("msedge" if sys.platform=="win32" else "chrome")
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel=channel, headless=True,
                                     args=["--disable-background-networking", "--disable-webgl"])
        try:
            page = browser.new_page(service_workers="block", accept_downloads=True)
            page.route("**/*", lambda r: r.continue_() if r.request.url.startswith(
                (base, "blob:", "data:")) else r.abort())
            page.route(base+"bars.mp4", lambda r: r.fulfill(path=bars, content_type="video/mp4"))
            page.add_init_script("localStorage.setItem('MG-skipIntro','true')")
            page.goto(base, wait_until="domcontentloaded")
            page.wait_for_function("typeof makeMovie==='function'")
            print(channel, browser.version)
            for name, image, start, duration, fallback in [
                ("music", False, 1.4, 2, False),
                ("whole", True, None, 2, False),
                ("head", True, .2, 1, False),
                ("cut", True, 2.4, 1.4, False),
                ("tail", True, 3.8, 1.16, False),
                ("live-music", False, 1.4, 2, True),
                ("live-cut", True, 1.6, 2, True),
                ("live-tail", True, 3.0, 2, True),
            ]:
                options = dict(video=image, seconds=duration, fallback=fallback)
                if start is not None:
                    options.update(start=start, total=5)
                with page.expect_download(timeout=60000) as download:
                    result = page.evaluate(EXPORT, options)
                    assert result["mode"] == ("realtime" if fallback else "webcodecs"), result
                    if not fallback:
                        expected = (start or 0) + np.arange(round(duration*25))/25
                        assert np.allclose(result["times"], expected)
                dest = tmp/(name+".mp4")
                download.value.save_as(dest)
                decode(dest, options)
            for fallback in (False, True):
                settings = dict(video=False, seconds=2, fallback=fallback)
                assert page.evaluate(EXPORT, dict(settings, cancel=True))["error"] == "AbortError"
                err = page.evaluate(EXPORT, dict(settings, fail=True))
                assert err["message"] == "painter failed" and err["count"] == 1, err
                assert page.evaluate(EXPORT, dict(settings, start=-1))["count"] == 0
            print("Cancellation, painter error and invalid interval OK")
        finally:
            browser.close()


if __name__ == "__main__":
    factory = functools.partial(Handler, directory=str(DOCS))
    with tempfile.TemporaryDirectory() as tmp, ThreadingHTTPServer(("127.0.0.1", 0), factory) as server:
        threading.Thread(target=server.serve_forever, daemon=True).start()
        try:
            test(f"http://127.0.0.1:{server.server_port}/", Path(tmp))
        finally:
            server.shutdown()
