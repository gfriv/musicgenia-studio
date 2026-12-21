"""End-to-end tests for Clips. Use --movie for H.264/AAC exports with FFmpeg verification."""
from pathlib import Path
from http.server import ThreadingHTTPServer,SimpleHTTPRequestHandler
from tempfile import TemporaryDirectory
import zipfile, functools, sys, threading, subprocess, struct, os
from playwright.sync_api import sync_playwright

docs=Path(__file__).resolve().parents[1]/'docs'
class Handler(SimpleHTTPRequestHandler):
    def log_message(self,*a): pass

def local():
    s=ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Handler,directory=str(docs)))
    threading.Thread(target=s.serve_forever,daemon=True).start()
    return 'http://127.0.0.1:%s/'%s.server_port

def verify(path,img):
    import imageio_ffmpeg as ff
    import numpy as np
    def read(media,opts):
        return subprocess.check_output([ff.get_ffmpeg_exe(),'-v','error','-i',str(media),*opts,'pipe:1'])
    def small(media):
        return np.frombuffer(read(media,['-vf','scale=72:128','-pix_fmt','rgb24','-f','rawvideo']),np.uint8).reshape((-1,128,72,3)).astype(np.float32)
    frames=small(path)
    snd=np.frombuffer(read(path,['-vn','-f','s16le','-ac','2','-ar','48000']),'<i2').astype(np.float32)
    error=np.abs(frames[0]-small(img)[0]).mean()
    print(path.name,len(frames),'frames',len(snd)//2,'stereo samples, poster delta',round(float(error),3),flush=True)
    assert len(frames)==150 and 0<=len(snd)//2-288000<1024 and np.std(snd)>100
    assert error<12 and np.abs(frames[1:]-frames[:-1]).mean()>.04

with sync_playwright() as pw,TemporaryDirectory() as tmp:
    url=next((x for x in sys.argv if x.startswith('https://')),None) or local()
    channel='msedge' if sys.platform=='win32' else None
    b=pw.chromium.launch(channel=channel,headless=True,args=['--disable-background-networking','--enable-unsafe-swiftshader'])
    p=b.new_page(viewport=dict(width=1366,height=768))
    errors=[]
    p.on('pageerror',lambda e:(errors.append(e),print('ERROR',e.stack[:450],flush=True)))
    p.on('console',lambda m:print(m.type,m.text[:140]) if m.type in ('warning','error') else None)
    p.set_default_timeout(50000)
    def wait(expr='true'):
        p.wait_for_function('!!st&&!busy&&('+expr+')')
    def use(sel,expected='true'):
        p.click(sel)
        wait(expected)
    def save(sel,title):
        with p.expect_download(timeout=124000) as download:
            p.click(sel)
        file=Path(os.environ.get('CLIP_EXAMPLES',tmp))/title
        download.value.save_as(file)
        return file
    def cover(name):
        wait("$('clipJob').hidden")
        p.wait_for_timeout(500)
        file=save('#coverPNG',name+'.png')
        assert struct.unpack('>II',file.read_bytes()[16:24])==(720,1280)
        return file
    p.goto(url,wait_until='domcontentloaded')
    p.click('[data-choose=current]'); wait("st.key==='azotea'")
    initial=p.evaluate('[now,st.duration,st.offsetFrames,which]')
    use('#openClips',"$('clips').open")
    p.wait_for_timeout(680)
    assert p.locator('[data-moment]').count()>=2
    use('[data-moment="1"]')
    t=p.inner_text('#clipStart')
    use('#clipForward')
    assert p.inner_text('#clipStart')!=t
    use('#clipBack')
    use('#clipPlay',"$('clipPlay').ariaLabel==='Pausar'")
    before=p.inner_text('#clipTime')
    p.wait_for_timeout(560)
    assert p.inner_text('#clipTime')!=before
    use('#clipPlay')
    use('[data-length="10"]')
    use('[data-length="6"]')
    use('[data-moment="0"]')
    use('[data-scene=split]')
    use('[data-swatch="2"]')
    img=cover('triptico')
    if '--movie' in sys.argv:
        verify(save('#saveClip','triptico.mp4'),img)
        use('#packClips')
        p.check('#bundleFormats [value=wide]')
        p.uncheck('#bundleFormats [value=story]')
        if 'CLIP_EXAMPLES' in os.environ:
            p.screenshot(path=str(Path(os.environ['CLIP_EXAMPLES'])/'paquete.jpg'),quality=83)
        pack=save('#runBundle','redes.zip')
        with zipfile.ZipFile(pack) as z:
            names=z.namelist()
            assert z.testzip() is None and 'creditos.md' in names
            print('Bundle',names,flush=True)
            for w,h in [(1080,1080),(1280,720)]:
                base='split-'+str(w)+'x'+str(h)
                assert struct.unpack('>II',z.read(base+'.png')[16:24])==(w,h)
                assert len(z.read(base+'.mp4'))>200000
    p.keyboard.press('Escape')
    wait("!$('clips').open")
    assert p.evaluate('[now,st.duration,st.offsetFrames,which]')==initial
    assert p.evaluate("st.clip.style==='split'&&st.clip.palette===2")
    use('#subsBtn')
    srt=b'1\n00:00:00,000 --> 00:00:16,000\nPRUEBA\n'
    p.set_input_files('#subFile',dict(name='test.srt',mimeType='text/plain',buffer=srt))
    p.wait_for_selector('#subList textarea')
    use('#subApply','st.caption?.subtitles?.items?.length===1')
    use('#openClips')
    assert p.is_checked('#clipSubs'), 'Adding captions after the first visit should include them'
    p.wait_for_timeout(680)
    use('#packClips')
    assert 'SRT' in p.inner_text('#bundleNote')
    if '--movie' in sys.argv:
        p.uncheck('#bundleFormats [value=square]')
        p.uncheck('#bundleFormats [value=story]')
        p.check('#bundleFormats [value=post]')
        with zipfile.ZipFile(save('#runBundle','subtitles.zip')) as z:
            assert b'00:00:00,000 --> 00:00:06,000' in z.read('subtitulos.srt')
            assert b'00:00:00.000 --> 00:00:06.000' in z.read('subtitulos.vtt')
    else:
        use('#closeBundle')
    use('#leaveClips')
    use('#designs');use('[data-choose=retro]')
    use('#import')
    p.set_input_files('[name=source]',str(docs/'media/brava.mp3'))
    p.select_option('[name=mode]','music')
    use('#upload .primary','st.key.startsWith("file")')
    assert p.evaluate('!data.B.video')
    use('#export');use('#exportClips',"$('clips').open")
    use('[data-swatch="1"]')
    p.fill('#clipTitle','Brava')
    p.fill('#clipLine','Azotea Club')
    wave=p.locator('#clipWave').bounding_box()
    y=wave['y']+12
    p.mouse.move(wave['x']+8,y);p.mouse.down()
    p.mouse.move(wave['x']+wave['width']*.75,y,steps=6);p.mouse.up()
    use('[data-moment="0"]')
    vinyl=cover('vinilo')
    if '--movie' in sys.argv:
        verify(save('#saveClip','vinilo.mp4'),vinyl)
    use('[data-scene=orbit]')
    use('[data-swatch="2"]')
    use('#saveClip');p.click('#abortClip')
    wait("$('clipJob').hidden")
    assert 'cancelada' in p.inner_text('#clipNotice')
    ring=cover('orbita')
    if '--movie' in sys.argv:
        verify(save('#saveClip','orbita.mp4'),ring)
    use('[data-scene=print]');use('[data-scene=pulse]')
    use('[data-scene=orbit]');use('[data-aspect=square]')
    use('#leaveClips')
    use('#shelf');use('#saveProject')
    with p.expect_download() as savejob:
        p.click('#downloadProject')
    archive=Path(tmp)/'clip.ritmo'
    savejob.value.save_as(archive)
    p.reload(wait_until='domcontentloaded');p.click('[data-choose=retro]')
    wait("st.key==='azotea'")
    p.set_input_files('#projectInput',str(archive))
    wait("st.key.startsWith('file')&&st.clip?.style==='orbit'")
    assert p.evaluate("st.clip.line==='Azotea Club'&&st.clip.aspect==='square'&&st.clip.palette===2")
    use('#openClips')
    for w,h in [(390,844),(360,700),(320,620),(844,390),(768,1024),(1024,768),(1280,720),(1440,900)]:
        p.set_viewport_size(dict(width=w,height=h))
        if w<=920:
            for tab in ['part','type','art']:
                p.click('[data-page='+tab+']')
                assert p.evaluate("$('clips').scrollWidth<=innerWidth+1")
        assert p.evaluate("$('clips').scrollWidth<=innerWidth+1&&$('clipCanvas').clientHeight>100")
    p.click('#leaveClips')
    assert not errors,errors
    b.close()
    print('OK')
