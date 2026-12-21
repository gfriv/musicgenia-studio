"""Verify local MP4 export in a browser with H.264 and AAC WebCodecs support.

python tests/video-export.py [msedge|chrome]
Requires Playwright, imageio-ffmpeg and NumPy. No external requests or model
downloads. FFmpeg checks the decoded picture order and four stereo impulses.
"""
import functools
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import subprocess
import sys
import tempfile
import threading

import imageio_ffmpeg
import numpy as np
from playwright.sync_api import sync_playwright


DOCS = Path(__file__).resolve().parents[1] / "docs"
MOVIE = DOCS / "media/ritmo.mp4"


class Handler(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


def ff(*args):
    command = [imageio_ffmpeg.get_ffmpeg_exe(), "-v", "error", "-y", "-threads", "2", *args]
    return subprocess.check_output(command, timeout=100)


def frames(path, crop=""):
    # Ignore the title and lower third when matching against the original.
    raw = ff("-i", path, "-an", "-vf", crop + "scale=48:48,format=gray",
             "-fps_mode", "passthrough", "-f", "rawvideo", "-")
    return np.frombuffer(raw, np.uint8).reshape((-1, 48, 48))[:, :15].astype(np.float32)


def verify(path, source, seconds, cut=False):
    raw = ff("-i", path, "-vn", "-f", "f32le", "-")
    pcm = np.frombuffer(raw, "<f4").reshape((-1, 2))
    assert len(pcm) == seconds * 48000, len(pcm)
    offsets = []
    for channel in (0, 1):
        for start in (6000, len(pcm)-7000):
            position = start + channel * 200
            pulse = np.abs(pcm[position-4000:position+4000, channel])
            offsets.append(int(np.argmax(pulse)) - 4000)
            assert pulse.max() > .2
    assert max(map(abs, offsets)) <= 2, offsets
    ref = frames(source, "crop=720:720:0:336," if cut else "")
    got = frames(path)
    assert len(got) == 25 * seconds
    for i, frame in enumerate(got):
        expected = i + (275 if cut and i >= 65 else 0)  # 16 s to 5 s at 52%.
        distance = np.mean(np.abs(ref-frame), axis=(1, 2))
        assert distance[expected] <= distance.min() + .6, (i, expected, np.argmin(distance))
    print(path.name, len(got), "frames,", len(pcm), "stereo samples, offsets", offsets)


EXPORT = """async ([src,seconds,aspect,cancel,fallback]) => {
  const ctrl=new AbortController(), saved=window.VideoEncoder;
  const url=URL.createObjectURL(await (await fetch(src)).blob());
  const video=document.createElement('video');
  try {
    if(fallback)window.VideoEncoder=undefined;
    await new Promise((ok,no)=>{video.onloadedmetadata=ok;video.onerror=no;video.src=url});
    const data=new ArrayBuffer(44+seconds*48000*4), view=new DataView(data);
    const tag=(i,s)=>[...s].forEach((ch,j)=>view.setUint8(i+j,ch.charCodeAt(0)));
    const n=(i,x)=>view.setUint32(i,x,true), h=(i,x)=>view.setUint16(i,x,true);
    tag(0,'RIFF');n(4,data.byteLength-8);tag(8,'WAVEfmt ');n(16,16);
    h(20,1);h(22,2);n(24,48000);n(28,192000);h(32,4);h(34,16);
    tag(36,'data');n(40,data.byteLength-44);
    const samples=new Int16Array(data,44);
    for(let c=0;c<2;c++)for(const frame of [6000,seconds*48000-7000])
      samples[(frame+c*200)*2+c]=29500;
    const title={enabled:true,main:'Prueba',line:'de montaje',position:62,
      style:'sun',aspect,focus:60,subtitles:{style:'night',position:'bottom',
        items:[{start:1,end:3,text:'Primera frase'},{start:3,end:5,text:'Final'}]}};
    const progress=(x,mode)=>{if(cancel&&x>.1)ctrl.abort()};
    const blob=await makeMovie(url,video.duration,seconds,new Blob([data],{type:'audio/wav'}),
      progress,title,ctrl.signal);
    const link=document.createElement('a');
    link.href=URL.createObjectURL(blob);link.download='test.mp4';link.click();
    setTimeout(()=>URL.revokeObjectURL(link.href),30000);
    return blob.exportMode;
  } catch(e) {
    if(cancel&&e.name==='AbortError')return 'cancelled';
    throw e;
  } finally {window.VideoEncoder=saved;URL.revokeObjectURL(url)}
}"""


def run(channel, output, base):
    six = output / "input.mp4"
    ff("-i", MOVIE, "-t", "6", "-vf", "scale=360:640", "-an", "-c:v",
       "libx264", "-threads", "2", "-g", "25", "-pix_fmt", "yuv420p", six)
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel=channel, headless=True,
                                     args=["--disable-background-networking", "--disable-webgl"])
        try:
            page = browser.new_page(service_workers="block", accept_downloads=True)
            page.route("**/*", lambda r: r.continue_() if r.request.url.startswith(
                (base, "blob:", "data:")) else r.abort())
            page.route(base+"input.mp4", lambda r: r.fulfill(path=six, content_type="video/mp4"))
            page.add_init_script("localStorage.setItem('MG-skipIntro','true')")
            page.goto(base, wait_until="domcontentloaded")
            page.wait_for_function("!!st&&!busy")
            for name, seconds, aspect, fallback in [
                ("six", 6, "original", False), ("short", 5, "square", False),
                ("fallback", 6, "original", True),
            ]:
                cut = name == "short"
                src = "media/ritmo.mp4" if cut else "input.mp4"
                with page.expect_download(timeout=180000) as download:
                    mode = page.evaluate(EXPORT, [src, seconds, aspect, False, fallback])
                    assert mode == ("realtime" if fallback else "webcodecs"), mode
                dest = output / (name+".mp4")
                download.value.save_as(dest)
                if fallback:
                    # Preserve the variable native capture clock in the null muxer.
                    ff("-i", dest, "-map", "0:a", "-map", "0:v", "-fps_mode",
                       "passthrough", "-enc_time_base:v", "demux", "-f", "null", "-")
                else:
                    verify(dest, MOVIE if cut else six, seconds, cut)
            for fallback in (False, True):
                result = page.evaluate(EXPORT, ["input.mp4", 6, "original", True, fallback])
                assert result == "cancelled", result
            print("MediaRecorder and cancellation OK")
        finally:
            browser.close()


if __name__ == "__main__":
    channel = sys.argv[1] if len(sys.argv)>1 else ("msedge" if sys.platform=="win32" else "chrome")
    factory = functools.partial(Handler, directory=str(DOCS))
    with tempfile.TemporaryDirectory() as tmp, ThreadingHTTPServer(("127.0.0.1", 0), factory) as server:
        threading.Thread(target=server.serve_forever, daemon=True).start()
        try:
            run(channel, Path(tmp), f"http://127.0.0.1:{server.server_port}/")
        finally:
            server.shutdown()
