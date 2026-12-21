"""Run with Playwright, PyAV, numpy and imageio-ffmpeg. No camera or share targets needed.
python tests/mobile-ui.py [https://gfriv.github.io/musicgenia-studio/]
"""
import functools
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import threading

import av
import imageio_ffmpeg
import numpy as np
from playwright.sync_api import sync_playwright

DOCS = Path(__file__).resolve().parents[1] / "docs"


class Quiet(SimpleHTTPRequestHandler):
    def copyfile(self, source, outputfile):
        # The phone redirect can cancel speculative downloads from the full editor.
        try:
            super().copyfile(source, outputfile)
        except (BrokenPipeError, ConnectionResetError, ConnectionAbortedError):
            pass

    def log_message(self, *args):
        pass


def video_fixture(path):
    # Short local stand-in for the file returned by a mobile camera.
    subprocess.run([imageio_ffmpeg.get_ffmpeg_exe(), "-hide_banner", "-loglevel", "error",
                    "-i", str(DOCS/"media"/"travel.mp4"), "-f", "lavfi", "-i",
                    "sine=frequency=500:sample_rate=48000:duration=7", "-map", "0:v:0",
                    "-map", "1:a:0", "-c:v", "copy", "-c:a", "aac", "-t", "7",
                    "-movflags", "+faststart", str(path)], check=True)


def inspect(path, width, height, duration):
    with av.open(str(path)) as clip:
        assert len(clip.streams.video) == len(clip.streams.audio) == 1
        stream = clip.streams.video[0]
        assert (stream.width, stream.height) == (width, height)
        frames = [f.reformat(width=40, height=40, format="gray").to_ndarray().astype(float)
                  for f in clip.decode(video=0)]
        assert len(frames) > duration*4, len(frames)
        assert np.mean(np.std(frames, axis=0)) > 2
    with av.open(str(path)) as clip:
        audio = list(clip.decode(audio=0))
        length = sum(f.samples/f.sample_rate for f in audio)
        peak = max(float(np.max(np.abs(f.to_ndarray()))) for f in audio)
        assert abs(length-duration) < .42 and peak > .02, (length, peak)
    print("AV", width, height, len(frames), round(length, 2), round(peak, 3), flush=True)


def test(browser, url, work):
    errors, requests = [], []
    camera = work / "toma.mov"
    video_fixture(camera)
    p = browser.new_page(viewport={"width":390, "height":844}, is_mobile=True,
                         has_touch=True, accept_downloads=True)
    p.set_default_timeout(30000)
    p.on("pageerror", lambda e: errors.append(str(e)))
    p.on("request", lambda r: requests.append((r.method, r.url)))
    # These stubs inspect the File locally without invoking an external application.
    p.add_init_script("""Object.defineProperties(navigator, {
      canShare:{value:data=>data.files[0] instanceof File},
      share:{value:async data=>{window.shared=data.files.map(f=>[f.type,f.size])}}
    });""")

    def snapshot(key):
        if os.getenv("MG_SNAP"):
            p.screenshot(path=os.path.join(os.environ["MG_SNAP"], "m9"+key+".jpg"),
                         quality=85, timeout=16000)

    def shown(selector):
        p.wait_for_selector(selector+":visible,#warning[open]", timeout=48000)
        if p.is_visible("#warning"):
            raise AssertionError(p.inner_text("#warning"))

    def idle():
        p.wait_for_selector("#progress",state="hidden",timeout=42000)
        assert not p.is_visible("#warning"), p.inner_text("#warning")

    def layout(selector):
        assert p.evaluate("document.body.scrollWidth <= innerWidth+1"), selector
        for b in p.locator(selector+" button:visible").all():
            rect = b.bounding_box()
            assert rect and -1 <= rect["x"] <= p.viewport_size["width"]-rect["width"]+1, b.inner_text()

    def save(name, height, duration):
        p.tap("#render")
        shown("#done")
        snapshot("saved"+name)
        with p.expect_download() as trigger:
            p.tap("#download")
        item = trigger.value
        target = work / (name+Path(item.suggested_filename).suffix)
        item.save_as(str(target))
        inspect(target,540,height,duration)
        p.tap("#share")
        p.wait_for_function("window.shared?.length === 1")
        assert p.evaluate("window.shared[0][1]") == target.stat().st_size
        assert p.evaluate("window.shared[0][0]").startswith("video/")
        p.tap("#edit")
        shown("#editor")

    p.goto(url, wait_until="commit")
    p.wait_for_url("**/mobile.html*",wait_until="domcontentloaded")
    shown("#home")
    p.evaluate("document.fonts.ready.then(()=>true)")
    assert p.get_attribute("#cameraInput","capture")=="environment"
    assert p.get_attribute("#galleryInput","capture") is None
    assert not any("ritmo.mp4" in r or ".mp3" in r for _,r in requests)
    for w,h in [(320,568),(375,667),(844,390),(390,844)]:
        p.set_viewport_size(dict(width=w,height=h))
        layout("#home")
        snapshot("home"+str(w))
    p.tap("#help")
    p.tap("#tips button.primary")
    print("Mobile route and home OK", flush=True)
    with p.expect_file_chooser() as picker:
        p.tap("#record")
    picker.value.set_files(str(camera))
    shown("#editor")
    p.wait_for_function("document.getElementById('srcVideo').currentTime > .18")
    p.tap("#compare")
    assert p.is_visible("#original")
    p.tap("#compare")
    p.tap("#adjust")
    assert p.is_enabled("#level")
    p.fill("#titleText","En ruta")
    p.fill("#length","3.5")
    p.fill("#offset","1")
    p.fill("#focus","0.65")
    p.wait_for_timeout(280)
    snapshot("settings")
    p.tap("#apply")
    idle()
    for w,h in [(320,568),(375,667),(844,390),(390,844)]:
        p.set_viewport_size(dict(width=w,height=h))
        layout("#editor")
        assert p.locator("#picture").bounding_box()["height"]>170
        snapshot("edit"+str(w))
    p.tap("#render")
    p.tap("#cancel")
    idle()
    shown("#editor")
    save("portrait",960,3.5)
    print("Capture, edit, cancel, download and file share callback OK",flush=True)
    p.tap("#back")
    p.tap("#proceed")
    with p.expect_file_chooser() as picker:
        p.tap("#gallery")
    picker.value.set_files({"name":"bad.mp4","mimeType":"video/mp4","buffer":b"invalid"})
    p.wait_for_selector("#warning[open]")
    p.tap("#dismiss")
    with p.expect_file_chooser() as picker:
        p.tap("#gallery")
    picker.value.set_files(str(DOCS/"media"/"ritmo.mp4"))
    shown("#editor")
    for song in ["ultramar", "luz-baja"]:
        p.tap("[data-style="+song+"]")
        idle()
        assert p.get_attribute("[data-style="+song+"]","aria-pressed")=="true"
        p.wait_for_timeout(500)
        snapshot(song)
    p.tap("#adjust")
    assert p.is_disabled("#level")
    p.select_option("#format","square")
    p.fill("#length","3")
    p.fill("#offset","2")
    p.tap("#apply")
    idle()
    save("square",540,3)
    p.tap("#back")
    p.tap("#proceed")
    p.tap("#sample")
    shown("#editor")
    p.tap("#back")
    p.tap("#proceed")
    assert not [r for r in requests if r[0] not in ("GET","HEAD")]
    p.tap("#home .studio")
    shown("#intro")
    p.tap("#intro .phoneLink")
    p.wait_for_function("document.querySelector('#phoneInfo img').naturalWidth>0")
    snapshot("qr")
    p.keyboard.press("Escape")
    assert p.is_visible("#intro")
    assert not errors, errors
    p.close()
    print("Gallery, error recovery, sample, full editor and QR OK",flush=True)


if __name__=="__main__":
    server = None
    if len(sys.argv)>1:
        address=sys.argv[1]
    else:
        handler=functools.partial(Quiet,directory=str(DOCS))
        server=ThreadingHTTPServer(("127.0.0.1",0),handler)
        threading.Thread(target=server.serve_forever,daemon=True).start()
        address="http://127.0.0.1:%s/" % server.server_port
    try:
        with tempfile.TemporaryDirectory() as work, sync_playwright() as pw:
            browser = pw.chromium.launch(channel="msedge" if sys.platform=="win32" else None,
                        headless=True,args=["--disable-background-networking"])
            try:
                test(browser,address,Path(work))
            finally:
                browser.close()
    finally:
        if server:
            server.shutdown()
            server.server_close()
