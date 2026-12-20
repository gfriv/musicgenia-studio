"""Compositor local para MusicGenia. Todos los sonidos se sintetizan en memoria.

compose('travel', 15, .65, 27) devuelve una matriz estéreo a 48 kHz.
La semilla identifica la campaña. Conserva escala, motivo y tempo nominal
entre duraciones. La variante cambia el arreglo de salida de la pieza.
El argumento accents contiene tiempos absolutos en segundos.
"""
import math
from functools import lru_cache
import numpy as np
from scipy import signal

SR = 48000
_PI2 = 2 * math.pi
_F = np.float32
_STYLES = {
    # tempo, tónicas MIDI en registro de bajo, progresiones por grados
    'car':     (120, (33, 35, 38, 40), ((0, 5, 2, 6), (0, 2, 5, 6))),
    'travel':  (96, (36, 38, 39, 41), ((0, 4, 5, 3), (0, 2, 5, 3))),
    'sport':   (144, (34, 36, 38, 40), ((0, 6, 5, 6), (0, 5, 3, 6))),
    'radio':   (120, (36, 38, 40, 41), ((0, 5, 3, 4), (0, 1, 3, 4))),
    'trailer': (80, (33, 36, 38, 40), ((0, 5, 3, 6), (0, 2, 5, 3))),
}
# Cada frase tiene dos compases. Pulso, grado diatónico desde la tónica,
# duración en pulsos. Las apoyaturas breves se conservan al reharmonizar.
_PHRASES = {
    'car': (
        ((0, 7,.7),(.75,9,.33),(1.5,11,.85),(2.75,8,.35),(3.25,9,.45)),
        ((0, 7,1.15),(1.5,6,.45),(2.25,4,.48),(3,7,.6))),
    'travel': (
        ((0,4,.48),(.75,5,.31),(1,7,.68),(2,9,.46),(2.75,8,.25),(3,7,.63)),
        ((.5,4,.37),(1,8,.95),(2.5,7,.3),(3,5,.31),(3.5,4,.36))),
    'sport': (
        ((0,7,.43),(.75,7,.24),(1.5,9,.37),(2,4,.28),(2.75,6,.26),(3,7,.36)),
        ((0,11,.8),(1.5,9,.43),(2.5,7,.25),(3.25,6,.46))),
    'radio': (
        ((.25,4,.38),(.75,7,.3),(1.5,8,.33),(1.875,9,.64),(3,7,.44),(3.75,5,.22)),
        ((0,4,.55),(1,2,.25),(1.5,4,.3),(2.25,5,.36),(3,7,.59))),
    'trailer': (
        ((0,7,1.22),(1.5,8,.36),(2,9,1.7)),
        ((0,4,.82),(1,7,1.7),(3,6,.69))),
}


def _time(length):
    return np.arange(max(1, round(length * SR)), dtype=_F) / _F(SR)


@lru_cache(maxsize=32)
def _sos(cutoff,kind,order):
    return signal.butter(order,cutoff,btype=kind,fs=SR,output='sos').astype(_F)


def _filter(x, cutoff, kind='lowpass', order=2):
    return signal.sosfilt(_sos(cutoff,kind,order),x,axis=0)


def _shape(x, t, attack=.002, release=.01):
    a = min(x.size, max(1, round(attack * SR)))
    b = min(x.size, max(1, round(release * SR)))
    x[:a] *= np.sin(np.linspace(0, math.pi / 2, a, dtype=_F)) ** 2
    x[-b:] *= np.cos(np.linspace(0, math.pi / 2, b, dtype=_F)) ** 2
    return x


def _hz(note):
    return 440 * 2 ** ((note - 69) / 12)


def _voice(name, note, hold, rng):
    """Una nota monofónica. Se reutiliza por tono y articulación en la toma."""
    f = _hz(note)
    tail = {'glass':.58, 'tine':.25, 'nylon':.25, 'mallet':.32, 'brass':.13,
            'velvet':.65, 'strings':.49, 'sub':.055, 'pluck':.13}.get(name,.1)
    t = _time(hold + tail)
    phase = (_PI2 * f) * t
    sin, exp = np.sin, np.exp
    off = np.maximum(0, t - hold)
    release = exp((-5.1 / tail) * off)
    if name == 'sub':
        # Pequeña caída al principio del golpe. Una segunda banda permite
        # seguir la línea de bajo también con altavoces pequeños.
        p = phase + .14 * (1 - exp(-90*t))
        x = sin(p + .42 * exp(-15*t) * sin(p))
        x += .34*sin(2*p) + .17*sin(3*p) + .09*sin(4*p)*exp(-7*t)
        x = np.tanh(1.38*x) * (.79 + .21*exp(-5*t))
        attack = .005
    elif name in ('glass','mallet','tine'):
        # Modulación de frecuencia y resonador del ataque. El batido de las
        # dos láminas desaparece antes que la fundamental.
        index, ratio, decay = {'glass':(1.18,2.01,1.9),
                               'mallet':(.64,3.98,3.95),
                               'tine':(1.2,1.005,2.42)}[name]
        x = sin(phase + index*exp(-12*t)*sin(phase*ratio))
        x += .31*sin(phase*2.002+.16)*exp(-5*t)
        if name == 'glass':
            x += .27*sin(phase*3.014)*exp(-4.3*t)
            x += .17*sin(phase*5.003)*exp(-6*t)
            x += .095*sin(phase*7.94)*exp(-11*t)
        elif name == 'mallet':
            x += .47*sin(phase*4.02)*exp(-16*t)
            x += .11*sin(phase*9.42)*exp(-31*t)
        else:
            x += .085*sin(phase*6.92)*exp(-21*t)
        x *= .8 * exp(-decay*t)
        attack = .0017 if name == 'mallet' else .004
    elif name == 'nylon':
        # Cuerda pulsada por síntesis modal, con dispersión y posición de
        # pulsación variables. Cada parcial tiene su propia amortiguación.
        position = rng.uniform(.166,.255)
        p = phase + .039 * (1 - exp(-31*t)) + .019*sin(31*t)
        x = np.zeros_like(t)
        for k in range(1, min(15, int(16000/f))):
            amp = math.sin(math.pi*k*position) / (k ** 1.24)
            x += amp * sin((k*(1+.000018*k*k))*p) * exp(-(2.15+.22*k*k)*t)
        n = min(len(x), 2400)
        x[:n] += .19*_filter(rng.standard_normal(n,dtype=_F),(900,5400),'band')*exp(-94*t[:n])
        attack = .0016
    elif name == 'pluck':
        p = phase + .028*sin(34*t)
        x = sin(p) + .44*sin(2*p)*exp(-8*t) + .24*sin(3*p)*exp(-13*t)
        x += .14*sin(4.012*p)*exp(-17*t) + .115*sin(5*p)*exp(-21*t)
        x *= .85*exp(-5.4*t)
        attack = .0014
    elif name == 'brass':
        p = phase - .24*(1-exp(-42*t)) + .037*sin(30*t)
        edge = (.34 + .6*exp(-2.2*t))*(1-exp(-56*t))
        x = sin(p) + edge*(.85*sin(2.003*p)+.58*sin(3*p)+.44*sin(3.994*p))
        x += edge*edge*(.25*sin(5*p)+.14*sin(6.009*p)+.09*sin(7*p))
        x = np.tanh(x*1.14)*(.82+.18*exp(-4*t))
        attack = min(.031, hold*.24)
    else:
        # Cuerdas o sintetizador suspendido. Un ligero movimiento de
        # afinación común evita que los armónicos altos suenen estáticos.
        u = rng.uniform(0, _PI2)
        p = phase + .057*sin(29.33*t + u) + .15*sin(3.7*t+u)
        x = .58*sin(p) + .31*sin(p*1.0028+.32) + .29*sin(p*.9974-.38)
        x += .3*sin(2.002*p+.12) + .17*sin(2.997*p+u)
        if name == 'strings':
            x *= .66
            for h in range(4, min(15, int(15500/f))):
                x += (1.08/h)*sin(p*(h*rng.uniform(.995,1.005))+u*h)
            x += .31*sin(.994*p+2*u)+.28*sin(1.007*p+u)
            attack = min(.29, hold*.33)
        else:
            x += .09*sin(4.004*p+u)
            attack = min(.255, hold*.42)
        x *= .76 + .11*sin(4.3*t+u)
    x *= release
    return _shape(x,t,attack,.012)


def _kit(rng, style, root):
    """Membranas de altura descendente, caja, palmas, platos y semillas."""
    def noise(t, band):
        x = _filter(rng.standard_normal(t.size,dtype=_F),band,'band')
        return x / max(float(x.std()),.001)
    sin, exp = np.sin, np.exp
    kit = {}
    t = _time(.54)
    low = _hz(root)
    if low > 67:
        low *= .75
    p = _PI2*(low*t + 1.47*(1-exp(-50*t)) + .53*(1-exp(-235*t)))
    decay = {'sport':13,'car':12,'travel':16,'radio':17,'trailer':10}[style]
    kick = (.92*sin(p)+.21*sin(2*p)*exp(-28*t))*exp(-decay*t)
    kick += .105*noise(t,(2300,7600))*exp(-255*t)
    kit['k'] = _shape(.86*np.tanh(1.62*kick),t,.00035,.024)
    t = _time(.45)
    shell_pitch = {'sport':175,'car':190,'travel':245,'radio':219,'trailer':147}[style]
    p = _PI2*(shell_pitch*t + .43*(1-exp(-62*t)))
    shell = (.7*sin(p)+.31*sin(1.76*p))*exp(-27*t)
    wash = noise(t,(1400,10400))*.235*exp(-16*t)
    wash += noise(t,(600,2700))*.28*exp(-24*t)
    kit['s'] = _shape(np.tanh(shell+wash*1.16),t,.00045,.02)
    claps = np.zeros_like(t)
    for onset in (0,.008,.013,.024):
        d = np.maximum(0,t-onset)
        claps += .42*noise(t,(810,4000))*(t>=onset)*exp(-d*(126 if onset<.02 else 21))
    kit['c'] = _shape(np.tanh(claps),t,.0004,.02)
    rim = sin(1750*_PI2*t)+.47*sin(823*_PI2*t)+.26*sin(2301*_PI2*t)
    kit['r'] = _shape(rim*exp(-80*t)+.21*noise(t,(900,6900))*exp(-61*t),t,.0005,.02)
    for name, decay, length in [('h',53,.13),('o',11,.49),('a',29,.22),('crash',3.3,1.75)]:
        t = _time(length)
        x = .72*noise(t,(6500,16200))+.23*noise(t,(3300,10200))
        if name != 'a':
            for freq in (4373,5750,6846,7578,9203,10465,12028):
                x += .12*sin(freq*_PI2*t + rng.uniform(0,_PI2))
        attack = .018 if name=='a' else .001
        kit[name] = _shape(.61*x*exp(-decay*t),t,attack,.016)
    for name, base, dec, length in [('tom',88,8,.83),('big',53,3.9,1.74),('conga',213,20,.34)]:
        t = _time(length)
        p = _PI2*(base*t + 1.05*(1-exp(-32*t)))
        x = sin(p)+.46*sin(1.496*p)*exp(-3*t)+.22*sin(2.33*p)*exp(-6*t)
        x += .25*noise(t,(130,1650))*exp(-37*t)
        kit[name] = _shape(np.tanh(x*1.21)*exp(-dec*t),t,.001,.04)
    return kit


def _insert(bus, audio, start, gain, pan=0.):
    """Mezcla con paneo de potencia constante y recorte en los extremos."""
    at = round(start * SR)
    src = max(0, -at)
    at = max(0, at)
    n = min(len(audio)-src, len(bus)-at)
    if n <= 0 or gain <= 0:
        return
    data = audio[src:src+n]
    bus[at:at+n,0] += data * (gain * math.sqrt(1-pan))
    bus[at:at+n,1] += data * (gain * math.sqrt(1+pan))


def _sweep(seconds, rng, reverse, dark=False):
    # Barrido de ruido y de un banco de resonancias no armónicas.
    t = _time(seconds)
    r = np.linspace(0, 1, num=t.size, dtype=_F)
    x = rng.standard_normal(t.size,dtype=_F)
    base = 136 if dark else 365
    p = _PI2*(base*t + (base*seconds)*r*r*r*.53)
    air = _filter(x,(720,8800),'band')
    low = _filter(x,(110,1200),'band') * 1.6
    up = (.58*air*r+low*(1-r)) * .7
    up += .104*np.sin(p) + .069*np.sin(1.499*p) + .052*np.sin(2.003*p)
    up *= r*r
    if not reverse:
        up = up[::-1].copy()
    return _shape(up,t,.014,.026)


def _room(bus, sr, length, rng, amount):
    # Respuesta estéreo sintética. Primeras reflexiones discretas más
    # difusión de energía decreciente. Se conserva la señal directa.
    # La reverberación pierde agudos. Calcular únicamente su cola a 16 kHz.
    # La señal directa se conserva íntegra a 48 kHz.
    t = _time(length)[::3]
    sr //= 3
    dry = _filter((bus[:,0]+bus[:,1])*.5,(285,5500),'band')[::3].copy()
    for channel in range(2):
        x = rng.standard_normal(t.size,dtype=_F)
        ir = _filter(x,(810,15300),'band')
        ir *= np.exp(t*(-6.25/length))
        ir[:round(.024*sr)] = 0
        ir *= (.73/max(.01,float(np.linalg.norm(ir))))
        for ms,amp in ((17,.23),(29,-.25),(39,.19),(57,.16),(78,-.13),(91,.09)):
            ir[round(sr*(ms+rng.uniform(-2.3,2.3))*.001)] += amp
        wet = signal.oaconvolve(dry, ir, mode='full')
        for offset in range(3):
            part = bus[offset::3,channel]
            part += amount*((1-offset/3)*wet[:len(part)]+(offset/3)*wet[1:len(part)+1])


def _finish(bus, seconds):
    """Filtro subsónico y compresión enlazada de los dos canales."""
    audio = _filter(bus,26,'highpass')
    # Detector por bloques de 10 ms. Anticipación de 10 ms y relajación
    # progresiva para no aplastar la cola del último acorde.
    n = len(audio)
    step = 480
    pad = (-n) % step
    levels = np.max(np.abs(np.pad(audio, ((0,pad),(0,0))).reshape(-1,step*2)),axis=1)
    target = float(np.percentile(levels, 92))
    makeup = min(2.45, .77/max(.01,target))
    levels *= makeup
    hit = 0.
    for i,peak in enumerate(levels):
        hit = max(float(peak), hit*.943)
        levels[i] = min(1., (1.02/max(.001,hit))**.61)
    if len(levels) > 2:
        levels[:-2] = np.minimum(levels[:-2], levels[2:])
    fade = np.linspace(0.,1.,step,dtype=_F)
    gains = levels[:,None]+(np.r_[levels[1:],levels[-1]]-levels)[:,None]*fade
    audio *= (makeup*1.23)*gains.reshape(-1,1)[:n]
    np.tanh(audio,out=audio)
    # Margen para la mezcla de voz. El último fotograma de audio vale cero.
    count = min(n,round(min(seconds*.13, .52)*SR))
    if count:
        audio[-count:] *= (np.cos(np.linspace(0.,math.pi/2,count,dtype=_F))**2)[:,None]
        audio[-1] = 0.
    peak = float(np.max(np.abs(audio)))
    audio *= min(1.13,.895/max(peak,1.e-6))
    return np.ascontiguousarray(audio,dtype=_F)


class _Score:
    """Estado temporal por composición. Sin memoria global ni ficheros."""

    def __init__(self,style,duration,intensity,seed,variation):
        self.style = style
        self.duration = duration
        self.energy = intensity
        self.variant = variation
        self.rng = rng = np.random.default_rng(seed % (1<<64))
        tempo, roots, patterns = _STYLES[style]
        self.root = int(rng.choice(roots))
        self.pattern = patterns[int(rng.integers(len(patterns)))]
        self.scale = (0,2,4,5,7,9,11) if style in ('travel','radio') else (0,2,3,5,7,8,10)
        self.motif = int(rng.integers(3))
        self.pitch_offset = 12 if self.root <= 35 else 0
        target = duration*tempo/60
        # Compases completos delante de la firma. La última tónica dispone
        # de entre dos y cuatro pulsos para que respire el sonido.
        self.bars = max(0, int((target-1.6)//4))
        tail = max(2, min(4, round(target-self.bars*4)))
        self.beat = duration / (4*self.bars+tail)
        self.end = 4*self.bars
        self.tail = tail
        self.tones = {}
        self.kit = _kit(rng,style,self.root)
        self.n = round(duration*SR)
        self.rhythm = np.zeros((self.n,2),dtype=_F)
        self.back = np.zeros_like(self.rhythm)
        self.front = np.zeros_like(self.rhythm)
        self.bass = np.zeros(self.n,dtype=_F)
        self.pump = np.ones(self.n,dtype=_F)
        self.detail_rng = np.random.default_rng([(seed&0xffffffff),137])
        self.ambience_rng = np.random.default_rng([(seed&0xffffffff),194])

    def pitch(self,d):
        return self.root + self.scale[d%7] + (d//7)*12

    def low(self,d):
        f = self.pitch(d)
        while f > 44:
            f -= 12
        while f < 32:
            f += 12
        return f

    def chord(self,d,final=False):
        # Mantener las voces medias en el mismo registro minimiza saltos.
        if final:
            degrees = (d,d+2,d+4,d+8)
        elif self.style in ('travel','radio'):
            degrees = (d,d+2,d+4,d+6) if d in (1,2,5) else (d,d+2,d+4,d+8)
        else:
            degrees = (d,d+2,d+4,d+7) if d in (3,6) else (d,d+2,d+4,d+8)
        chord = []
        for k in degrees:
            note = self.pitch(k)
            while note < 49:
                note += 12
            while note >= 65:
                note -= 12
            while note in chord:
                note += 12
            chord.append(note)
        chord.sort()
        # Cerrar los intervalos de segunda por debajo del do central
        # suele enturbiar los graves. Subir la voz superior una octava.
        if chord[1]-chord[0] <= 2 and chord[1]<57:
            chord[1] += 12
        return sorted(chord)

    def tone(self,name,note,length):
        duration = max(.012,round(length*self.beat,3))
        key = (name, note, duration)
        if key not in self.tones:
            # El mismo timbre por nota permanece estable en los recortes.
            if len(self.tones)>145:
                self.tones.clear()
            self.tones[key] = _voice(name, note, duration, self.detail_rng)
        return self.tones[key]

    def play(self,name,note,at,length,level,pan=0.,lead=False,offset=0.):
        data = self.tone(name,note,length)
        _insert(self.front if lead else self.back,data,at*self.beat+offset,level,pan)

    def bottom(self,note,at,length,level):
        data = self.tone('sub',note,length)
        start = round(at*self.beat*SR)
        n = min(len(data),self.n-start)
        if n>0:
            self.bass[start:start+n] += data[:n]*level

    def drum(self,name,at,level,pan=0.,human=.0035):
        if level<=0:
            return
        if name == 'k':
            start = at*self.beat
            n0 = round(start*SR)
            n = min(self.n-n0,round(.32*SR))
            if n>0:
                env = np.exp(np.arange(n,dtype=_F)*(-13/SR))
                env[:min(72,n)] *= np.linspace(0,1,min(72,n),dtype=_F)
                self.pump[n0:n0+n] *= 1.-(.55*level)*env
        else:
            start = max(0.,at*self.beat+self.rng.uniform(-human,human))
        _insert(self.rhythm,self.kit[name],start,level*self.rng.uniform(.945,1.04),pan)

    def rise(self,at,length,level,up=True):
        dur = min(4.5,self.beat*length)
        for pan in (-.68,.68):
            x = _sweep(dur,self.ambience_rng,up,self.style in ('car','trailer'))
            _insert(self.back,x,self.beat*at - (dur if up else 0),level,pan)

    def strum(self,voice,chord,at,length,level,space,reverse=False,pan=0.):
        positions = (-.43,.22,-.16,.45,-.28)
        for i,note in enumerate(reversed(chord) if reverse else chord):
            self.play(voice,note,at,length,level*self.rng.uniform(.84,1.07),
                      pan+positions[i],offset=i*space)

    def groove(self,at,d,power,bar,breakdown):
        style = self.style
        bass = self.low(d)
        odd = bar%2
        e = self.energy
        g = power*(.73+.33*e)
        # Motivo del bajo. El tempo queda fijo dentro de la pieza.
        if style=='car':
            lows = [(0,.75,0),(.86,.43,12),(1.5,.4,0),(2,.75,0),
                    (2.78,.35,12),(3.25,.25,0),(3.55,.29,7)]
            kicks = (0,1.5,2,3.5) if odd else (0,.75,2,2.75)
            snare = (1,3)
        elif style=='travel':
            lows = [(0,1.28,0),(1.5,.38,7),(2,.68,0),(2.75,.41,12),(3.5,.33,7)]
            kicks = (0,1.5,2.5) if odd else (0,1.5,2)
            snare = (1,3)
        elif style=='sport':
            lows = [(0,.67,0),(.75,.49,0),(1.5,.43,12),(2.25,.38,0),(2.75,.51,0),(3.5,.37,7)]
            kicks = (0,1.5,2.75,3.5) if odd else (0,.75,1.5,2.5,3.25)
            snare = (2,)
        elif style=='radio':
            lows = [(0,.48,0),(.75,.17,12),(1,.19,7),(1.5,.4,0),
                    (2,.24,0),(2.5,.25,7),(2.875,.27,12),(3.5,.31,7)]
            kicks = (0,1.5,2,2.75) if odd else (0,1,2,3)
            snare = (1,3)
        else:
            lows = [(0,2.63,0),(3,.78,0)]
            kicks = (0,1.5,2.5) if odd else (0,2.75)
            snare = ()
        gain = .205 if style in ('travel','radio') else .245
        if breakdown:
            lows = [(0,2.6,0)]
            kicks,snare = (0,),()
        for j,(b,length,h) in enumerate(lows):
            if not j or e>.4 or j%2==0:
                self.bottom(bass+h,at+b,length,gain*power*(.79 if h else 1))
                if style in ('radio','car','sport') and e>.22:
                    self.play('pluck',bass+12+h,at+b,length,.084*g)
        for b in kicks:
            self.drum('k',at+b,g*(.84 if not b else .73))
        for b in snare:
            shell = {'sport':.58,'car':.38,'radio':.39,'travel':.19}[style]
            self.drum('s',at+b,g*shell)
            self.drum('c',at+b+.009,.34*g,.41)
            self.drum('c',at+b+.031,.23*g,-.61)
        if style=='trailer':
            self.drum('big',at,.65*power)
            self.drum('crash',at,.084*power,.35)
            if not breakdown:
                for b in ((1.5,2.5,3,3.75) if odd else (1.5,2.75,3.5)):
                    self.drum('tom',at+b,.39*g,.34 if b>2 else -.31)
                self.drum('s',at+2,.28*g)
                self.drum('crash',at+2,.11*g,-.4)
            return
        if breakdown:
            return
        for j in range(8):
            level = .169 if j%2 else .098
            if j%2 or e>.34:
                kind = 'o' if j==5 and (odd or style=='radio') else 'h'
                self.drum(kind,at+j*.5,level*g,-.23+.065*(j%3))
            if style in ('radio','travel') or (style=='sport' and e>.75):
                self.drum('a',at+j*.5+.235,g*(.156 if j%2 else .095),.51)
        if style=='travel':
            for b in (.75,2.75,3.5):
                self.drum('conga',at+b,.165*g,.33)
            self.drum('r',at+1,.194*g,-.36)
            self.drum('r',at+3,.245*g,-.24)
        if style=='sport' and odd:
            for b in (1.25,1.375,3.625,3.75,3.875):
                self.drum('h',at+b,.123*g,.37)
        if odd and e>.45:
            for b in (2.25,3.75):
                self.drum('s',at+b,.13*g,-.24)

    def harmony(self,at,d,power,bar,breakdown):
        chord = self.chord(d)
        i = self.energy
        style = self.style
        # Capa larga de fondo alejada del centro de la mezcla.
        layer = 'strings' if style in ('trailer','sport') else 'velvet'
        gain = .083 if style=='trailer' else .061
        if style=='radio':
            gain = .033
        for j,note in enumerate(chord):
            self.play(layer,note,at,3.86,gain*power,(-.57,.52,-.35,.61)[j])
        if breakdown:
            self.strum('glass',chord,at,2.4,.065,.047)
            return
        if style=='travel':
            # Alternancia de rasgueos de bajada y respuestas en contratiempo.
            for b,width,amp in ((0,.84,.147),(.97,.3,.076),(1.5,.44,.108),
                                (2.5,.43,.152),(3.25,.25,.074),(3.52,.28,.09)):
                self.strum('nylon',chord,at+b,width,amp*power,.011,b%1>.1,-.16)
            for b,j in ((.5,2),(1.75,3),(2,1),(3,2)):
                self.play('mallet',chord[j]+12,at+b,.35,.076*power,.44)
                self.play('nylon',chord[j]+12,at+b+.02,.47,.093*power,.57)
        elif style=='radio':
            for b,width,amp in ((0,.28,.103),(.5,.3,.124),(1.25,.21,.084),
                                (1.75,.65,.099),(2.5,.23,.118),(3.5,.35,.127)):
                self.strum('tine',chord,at+b,width,amp*power,.003,b>1,.08)
            for b in (.5,1.5,2.5,3.5):
                self.strum('nylon',[n+12 for n in chord[1:]],at+b,.092,.093*power,.006,True,-.33)
                self.drum('r',at+b,.072*power,-.5)
        elif style=='sport':
            for b,width in ((0,.39),(.75,.22),(1.5,.37),(2.75,.26),(3.25,.38)):
                self.strum('brass',chord[:3],at+b,width,.109*power,.002)
                self.play('strings',self.low(d)+12,at+b,width,.127*power,-.12)
            self.play('brass',self.low(d)+12,at,1.44,.109*power,.18)
        elif style=='car':
            # Piano eléctrico y sintetizador en contrapunto.
            self.strum('tine',chord,at,1.4,.083*power,.017)
            contour = (0,2,1,3,2,0,3,1) if bar%2==0 else (3,1,2,0,1,3,2,1)
            for j,k in enumerate(contour):
                self.play('pluck',chord[k]+12,at+j*.5,.34,.102*power,
                          -.51 if j%2==0 else .44)
                if i>.6 and (j in (2,3,6)):
                    self.play('pluck',chord[k],at+j*.5+.25,.19,.076*power,.36)
            if bar%2==0:
                self.play('glass',chord[-1]+12,at+2.25,1.3,.085,.51)
        else:
            # Figuración de violonchelos bajo el motivo principal.
            for j,k in enumerate((0,4,0,7,0,4,0,2)):
                note = self.pitch(d+k)
                while note < 43:
                    note += 12
                self.play('strings',note,at+j*.5,.32,.151*power,-.32)
                self.play('pluck',note+12,at+j*.5,.29,.101*power,.25)
            self.play('strings',self.low(d)+12,at,2.55,.119*power,-.48)
            self.play('strings',chord[-1]+12,at,3.8,.062*power,.36)
            self.rise(at+3.99,3.6,.096)
            if bar%2:
                self.strum('brass',chord[:3],at+2,1.6,.059*power,.003)

    def hook(self,at,d,power,bar,breakdown):
        style = self.style
        voices = {'travel':('mallet','nylon'), 'radio':('tine','glass'),
                  'sport':('brass','pluck'), 'trailer':('strings','glass'),
                  'car':('glass','pluck')}
        voice, layer = voices[style]
        # Un compás de aire entre dos llamadas, si la pieza lo permite.
        if bar%4==3 and bar<self.bars-2 and not breakdown:
            return
        last = bar==self.bars-1
        phrase = _PHRASES[style][bar%2]
        register = 12+self.pitch_offset
        volume = {'travel':.269,'radio':.199,'sport':.165,'car':.222,'trailer':.139}[style]
        for j,(b,degree,width) in enumerate(phrase):
            if last and b>=2.68:
                break
            if breakdown and j%2:
                continue
            if self.motif and j==2:
                degree += 2 if self.motif==1 else -2
            if bar%4>=2 and j==0:
                degree += 2 if self.motif!=1 else -2
            # Evitar choques de semitono con notas de paso prolongadas.
            if width>.5:
                third,fifth = d+2,d+4
                offsets = (self.pitch(k)%12 for k in (d,third,fifth))
                if any((self.pitch(degree)-p)%12 in (1,11) for p in offsets):
                    options = [k for k in range(degree-2,degree+3) if (k-d)%7 in (0,2,4)]
                    degree = min(options,key=lambda k:abs(k-degree))
            note = self.pitch(degree)+register
            level = volume*power*(1.09 if not j else self.rng.uniform(.83,1.02))
            self.play(voice,note,at+b,width,level,-.056,True)
            self.play(layer,note+12,at+b,width*.83,level*.345,.25,True,.009)
            if style=='trailer':
                self.play('brass',note-12,at+b,width*.76,level*.33,-.14,True)
                self.play('glass',note,at+b,width*.94,level*.59,-.34,True)
            if style=='travel' and bar%2==0:
                self.play('nylon',note,at+b,width,level*.39,-.27,True,.013)

    def resolution(self):
        at,tail,style,var = self.end,self.tail,self.style,self.variant
        e = self.energy
        chord = self.chord(0,True)
        voice = {'car':'glass','travel':'mallet','sport':'brass','radio':'tine','trailer':'strings'}[style]
        tone = self.root+24+self.pitch_offset
        if self.bars:
            # Breve respuesta que anticipa el logotipo. La tónica permanece
            # en el mismo instante, aunque cambie la dirección del gesto.
            turn = (((-.75,4),(-.39,6)), ((-1,9),(-.63,8),(-.27,6)),
                    ((-.62,4),), ((-1,4),(-.75,6),(-.5,8),(-.25,9)))[var]
            # Vértice. Tres notas de llamada y la tónica de resolución, también en el corte breve.
            if style=='car':
                turn=((-1.37,2),(-.91,4),(-.46,6))
            for b,d in turn:
                self.play(voice,self.pitch(d)+12+self.pitch_offset,at+b,.24,.16,.09,True)
            if var==3:
                for j in range(6):
                    self.drum('tom' if j%2 else 's',at-1.5+j*.25,.135+.046*j,j*.19-.5)
            elif var!=2:
                self.drum('tom',at-.75,.255,-.27)
                self.drum('tom',at-.48,.26,.23)
            self.rise(at, 1.65 if var!=2 else .8, .122 if var!=2 else .063)
        weight = (.86+.16*e)*( .74 if var==2 else 1.)
        self.drum('k',at,.76*weight)
        if style in ('car','trailer','sport') or var==3:
            self.drum('big',at,.47*weight)
        self.drum('crash',at,.197*weight,.31)
        if var!=2:
            self.rise(at,tail*.83,.067,False)
        self.bottom(self.root,at,tail*.61,.205*weight)
        self.strum('strings' if style=='trailer' else 'velvet',chord,at,tail*.53,.099,.009)
        self.strum('nylon' if style in ('travel','radio') else 'tine',chord,at,tail*.58,.129,.011)
        self.play(voice,tone,at,tail*.52,.24*weight,-.06,True)
        self.play('glass',tone+12,at,tail*.5,.103,.25,True,.008)
        if var==1:
            self.play('glass',tone+7,at+tail*.18,tail*.31,.148,-.33,True)
            self.play('glass',tone+12,at+tail*.36,tail*.28,.14,.24,True)
        if var==2:
            self.strum('nylon',chord,at+tail*.17,tail*.35,.093,.027,True)
        if var==3:
            self.play('brass',tone-12,at,tail*.56,.142,-.21,True)
            self.drum('crash',at+.01,.106,-.49)

    def score(self,accents):
        for bar in range(self.bars):
            at = bar*4
            d = self.pattern[bar%4]
            last = bar==self.bars-1
            if last and bar>0:
                d = 4 if self.style in ('travel','radio') else 6
            breakdown = self.bars>=7 and bar%8==4 and not last
            power = (.84+.15*self.energy)*(.86 if bar==0 and self.bars>2 else 1)
            if breakdown:
                power *= .78
            self.groove(at,d,power,bar,breakdown)
            self.harmony(at,d,power,bar,breakdown)
            self.hook(at,d,power,bar,breakdown)
            if bar%4==0 and not breakdown:
                self.drum('crash',at,.17*power,.29)
            if bar and bar%4==0 and not last:
                self.rise(at,2.6,.115)
            if bar%8==5 and not last:
                self.rise(at,2.4,.156)
                self.drum('crash',at,.16,-.48)
        self.resolution()
        if accents is not None:
            for sec in accents:
                if not 0 <= sec < self.duration:
                    continue
                pos = sec/self.beat
                self.drum('crash',pos,.097,-.31,human=0.)
                self.drum('tom',pos,.34,.06,human=0.)
                note = self.root+24+self.pitch_offset
                self.play('glass',note,pos,.32,.135,.18,True)
                if sec>.48:
                    self.rise(pos,.58,.132)
        # Eco a corchea con puntillo. La realimentación no se extiende
        # indefinidamente al repetir el motivo de marca.
        for k,g in ((2,.081),(1,.237)):
            shift = round(self.beat*.75*k*SR)
            if 0<shift<self.n:
                self.front[shift:] += g*self.front[:-shift,::-1 if k%2 else 1]
        ambience = .51 if self.style=='trailer' else .359
        self.tones.clear()
        self.back *= self.pump[:,None]
        self.back += self.front
        del self.front
        _room(self.back,SR,1.93 if self.style=='trailer' else 1.15,
              self.ambience_rng,ambience)
        # Reflejos laterales en contrafase que desaparecen al sumar a mono.
        side = _filter(self.back[:,0]+self.back[:,1],370,'highpass')
        for j,g in ((537,.098),(893,-.085),(1481,.069)):
            self.back[j:,0] += g*side[:-j]
            self.back[j:,1] -= g*side[:-j]
        del side
        spread = (self.back[:,0]-self.back[:,1])*.22
        self.back[:,0] += spread
        self.back[:,1] -= spread
        del spread
        self.back += (self.bass*self.pump)[:,None]
        self.back += self.rhythm
        del self.bass,self.rhythm,self.pump
        return _finish(self.back,self.duration)


def compose(style: str, duration: float, intensity: float, seed: int,
            variation: int=0, accents: list[float]|None=None) -> np.ndarray:
    """Genera una pieza instrumental original en memoria, estéreo float32.

    style: car, travel, sport, radio o trailer.
    duration: segundos positivos. Salida de round(duration * 48000) muestras.
    intensity: de 0 (contenido) a 1 (rítmico). Se recorta al intervalo.
    seed: entero identificador. Se admite también una semilla negativa.
    variation: 0 principal, 1 ascendente, 2 íntima, 3 remate percusivo.
    accents: posiciones opcionales en segundos. Se ignoran las externas.
    """
    style = str(style).strip().lower()
    if style not in _STYLES:
        raise ValueError('Estilo desconocido. Usa car, travel, sport, radio o trailer.')
    duration, intensity = float(duration), float(intensity)
    if not math.isfinite(duration) or duration<=0 or not math.isfinite(intensity):
        raise ValueError('Se requiere duración positiva e intensidad finita.')
    if variation not in (0,1,2,3):
        raise ValueError('La variación debe estar entre 0 y 3.')
    if round(duration * SR)<2:
        return np.zeros((round(duration*SR),2),dtype=_F)
    song = _Score(style,duration,min(1.,max(0.,intensity)),int(seed),int(variation))
    return song.score(accents)
