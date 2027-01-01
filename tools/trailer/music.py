"""Bande-son des vidéos de présentation, entièrement calculée, puis mélangée au vrai son du jeu :
python3 -I tools/trailer/music.py dossier_des_plans sortie.wav [jeu=0]

Électro sombre à 150 battements par minute : grosse caisse, basse saturée, cloches, montées.
Les coups tombent sur les textes et les coupes de `story.json`. Aucun échantillon extérieur, aucune voix.
"""
import json
import os
import sys
import wave

import numpy as np

RATE = 48000
HERE = os.path.dirname(os.path.abspath(__file__))
STORY = json.load(open(os.path.join(HERE, 'story.json'), encoding='utf8'))
BEAT = STORY['beat']
TOTAL = sum(n for _, n in STORY['shots'])
LENGTH = round(TOTAL * BEAT * RATE)
rng = np.random.default_rng(150)

folder, out = sys.argv[1], sys.argv[2]
with_game = 'jeu=0' not in sys.argv


def starts():
    at, t = {}, 0
    for name, n in STORY['shots']:
        at[name] = t
        t += n
    return at


AT = starts()
DROP, MAP, CARS, BUST, BLACK, END = (AT[k] for k in ('go', 'map', 'cars', 'bust', 'black', 'end'))


# --- outils ------------------------------------------------------------------------------------


def time(seconds):
    return np.arange(int(seconds * RATE)) / RATE


def band(x, low=0.0, high=20000.0, soft=0.35):
    """Filtre à pentes douces, calculé d'un coup sur tout le signal."""
    n = len(x)
    size = 1 << int(np.ceil(np.log2(n + RATE // 4)))
    f = np.fft.rfftfreq(size, 1 / RATE)
    g = np.ones_like(f)
    with np.errstate(divide='ignore'):
        if low > 0:
            g *= 1 / (1 + (low / np.maximum(f, 1e-6)) ** (2 / soft))
        if high < 20000:
            g *= 1 / (1 + (f / high) ** (2 / soft))
    return np.fft.irfft(np.fft.rfft(x, size) * g, size)[:n]


def sweep(x, curve):
    """Filtre passe-bas qui s'ouvre ou se ferme : fondu entre plusieurs versions fixes. `curve` en Hz."""
    steps = np.geomspace(120, 16000, 9)
    layers = [band(x, 0, f) for f in steps]
    k = np.clip(np.interp(np.log(curve), np.log(steps), np.arange(len(steps))), 0, len(steps) - 1.001)
    i = k.astype(int)
    u = k - i
    stack = np.stack(layers)
    idx = np.arange(len(x))
    return stack[i, idx] * (1 - u) + stack[i + 1, idx] * u


def drive(x, amount):
    return np.tanh(x * amount) / np.tanh(amount)


def ends(x, a=0.002, b=0.01):
    """Ni clic au début, ni clic à la fin."""
    x = x.copy()
    n, m = max(1, int(a * RATE)), max(1, int(b * RATE))
    x[:n] *= np.linspace(0, 1, n)
    x[-m:] *= np.linspace(1, 0, m)
    return x


class Bus:
    def __init__(self):
        self.x = np.zeros((2, LENGTH + RATE * 4))

    def put(self, beat, sound, gain=1.0, pan=0.0):
        """`pan` : -1 à gauche, 1 à droite."""
        i = round(beat * BEAT * RATE)
        if i < 0:
            sound, i = sound[-i:], 0
        n = min(len(sound), self.x.shape[1] - i)
        angle = (pan + 1) * np.pi / 4
        self.x[0, i:i + n] += sound[:n] * gain * np.cos(angle) * 1.414
        self.x[1, i:i + n] += sound[:n] * gain * np.sin(angle) * 1.414


# --- instruments -------------------------------------------------------------------------------


def kick(length=0.34, punch=1.0):
    t = time(length)
    f = 46 + 165 * np.exp(-t * 42) + 900 * np.exp(-t * 420) * punch
    body = np.sin(2 * np.pi * np.cumsum(f) / RATE) * np.exp(-t * 9.5)
    # Le choc reste audible sur un petit haut-parleur.
    knock = band(np.sin(2 * np.pi * np.cumsum(60 + 700 * np.exp(-t * 55)) / RATE) * np.exp(-t * 34), 180, 4000)
    return ends(drive(band(body, 42) * 0.8 + knock * 0.9 * punch, 2.4), 0.0008, 0.06)


def clap():
    t = time(0.32)
    n = rng.standard_normal(len(t))
    env = sum(np.where(t >= d, np.exp(-(t - d) * s), 0) for d, s in ((0, 190), (0.011, 190), (0.022, 190), (0.031, 17)))
    return ends(drive(band(n, 850, 7800) * env * 0.9, 1.6), 0.0005, 0.05)


def hat(length=0.05, tone=7600):
    t = time(length * 3)
    metal = sum(np.sign(np.sin(2 * np.pi * f * t + p)) for f, p in zip((3170, 4210, 5330, 6170, 7410, 8230), rng.uniform(0, 6, 6)))
    x = band(metal * 0.16 + rng.standard_normal(len(t)) * 0.35, tone, 16000)
    return ends(x * np.exp(-t / length * 1.6), 0.0005, 0.01)


def bell(f, length=0.42):
    """Cloche de boîte à rythmes : deux carrés désaccordés, rabotés."""
    t = time(length)
    x = np.zeros_like(t)
    for ratio, g in ((1, 1), (1.4826, 0.72)):
        for h in range(1, 12, 2):
            if f * ratio * h < 15000:
                x += g / h * np.sin(2 * np.pi * f * ratio * h * t + h)
    x = band(x, f * 0.8, 6800)
    env = 0.62 * np.exp(-t * 26) + 0.38 * np.exp(-t * 7)
    return ends(drive(x * env, 1.9), 0.0008, 0.05)


def bass(f, length, slide=None):
    """Basse saturée : le fond se sent au casque, ses harmoniques s'entendent sur un téléphone."""
    t = time(length)
    pitch = np.full_like(t, f) if slide is None else np.geomspace(f, slide, len(t))
    pitch = pitch * (1 + 0.9 * np.exp(-t * 60))
    p = 2 * np.pi * np.cumsum(pitch) / RATE
    x = np.sin(p) + 0.22 * np.sin(2 * p)
    env = np.exp(-t * 1.5)
    dirty = band(drive(x * env, 9), 150, 4200)
    clean = band(np.sin(p) * env, 0, 140)
    return ends(clean * 0.5 + dirty * 0.85, 0.003, 0.03)


def boom(length=2.6, low=34):
    t = time(length)
    f = low + 90 * np.exp(-t * 9)
    x = band(drive(np.sin(2 * np.pi * np.cumsum(f) / RATE) * np.exp(-t * 2.1), 3.4), 38) * 0.75
    crack = band(rng.standard_normal(len(t)), 90, 5200) * np.exp(-t * 15)
    tail = band(rng.standard_normal(len(t)), 60, 900) * np.exp(-t * 2.4)
    return ends(x + crack * 0.9 + tail * 0.35, 0.0006, 0.2)


def slam():
    """Coup d'un texte qui tombe : métal et sourdine."""
    t = time(0.5)
    x = sum(np.sin(2 * np.pi * f * t + f) * np.exp(-t * d) for f, d in ((178, 16), (263, 21), (411, 26), (677, 34), (1130, 48)))
    n = band(rng.standard_normal(len(t)), 300, 5000) * np.exp(-t * 46)
    return ends(drive(x * 0.45 + n * 0.8, 2.2), 0.0006, 0.08)


def whoosh(length, up=True):
    n = band(rng.standard_normal(int(length * RATE)), 180, 9000)
    u = np.linspace(0, 1, len(n))
    shape = u ** 2.6 if up else (1 - u) ** 2.2
    return ends(sweep(n, np.geomspace(300, 9000, len(n)) if up else np.geomspace(9000, 250, len(n))) * shape, 0.004, 0.012)


def riser(length):
    t = time(length)
    u = t / length
    f = np.geomspace(110, 880, len(t))
    p = 2 * np.pi * np.cumsum(f) / RATE
    tone = sum(np.sin(p * k * d) / k for k in (1, 2, 3) for d in (0.996, 1.004))
    gate = 0.55 + 0.45 * np.sign(np.sin(2 * np.pi * np.cumsum(np.geomspace(5, 20, len(t))) / RATE))
    gate = np.convolve(gate, np.ones(160) / 160, 'same')
    return ends((sweep(tone * 0.3, np.geomspace(400, 9000, len(t))) * gate + whoosh(length) * 0.8) * u ** 1.6, 0.01, 0.01)


def tick():
    t = time(0.07)
    return ends(band(rng.standard_normal(len(t)), 2200, 9000) * np.exp(-t * 120) + 0.4 * np.sin(2 * np.pi * 2450 * t) * np.exp(-t * 90), 0.0003, 0.01)


def ratchet():
    """Cliquet de garage : une voiture remplace l'autre."""
    t = time(0.16)
    x = sum(np.sin(2 * np.pi * f * t) * np.exp(-t * d) for f, d in ((920, 60), (1740, 75), (2860, 90)))
    return ends(drive(x * 0.5 + band(rng.standard_normal(len(t)), 700, 7000) * np.exp(-t * 85), 1.7), 0.0004, 0.02)


def blip(f):
    t = time(0.12)
    return ends(np.sin(2 * np.pi * f * t) * np.exp(-t * 30) + 0.3 * np.sign(np.sin(2 * np.pi * f * t)) * np.exp(-t * 55), 0.001, 0.02)


def drone(f, length):
    t = time(length)
    x = sum(np.sin(2 * np.pi * f * d * k * t + d * 9) / k for k in (1, 2, 3, 4, 5) for d in (0.995, 1, 1.0063))
    return ends(x * 0.22 * (0.8 + 0.2 * np.sin(2 * np.pi * 0.31 * t)), 0.05, 0.3)


# --- partition ---------------------------------------------------------------------------------

# Mode phrygien de mi : sombre, tendu. Hauteurs en demi-tons depuis le mi.
ROOT_BELL = 329.63
ROOT_BASS = 41.2
semi = lambda root, n: root * 2 ** (n / 12)
# Deux mesures en croches ; `None` : silence.
RIFF = [0, None, 0, 1, None, 0, 7, None, 8, 7, None, 3, 1, None, 0, -2]
TURN = [0, None, 0, 1, None, 0, 7, None, 12, None, 10, 8, 7, 3, 1, -2]
# Basse : temps de départ, durée, note, arrivée éventuelle.
LINE = [(0, 1.4, 0, None), (1.5, 0.9, 0, None), (2.5, 1.4, 1, None), (4, 1.4, 0, None), (5.5, 0.9, 3, None), (6.5, 1.45, 1, -2)]

drums, low, bells, effects, pads = Bus(), Bus(), Bus(), Bus(), Bus()
kicks = []


def hit(beat, gain=1.0):
    drums.put(beat, kick(), 0.92 * gain)
    kicks.append((beat, gain))


def riff(a, b, gain=1.0, octave=0):
    for k in range(int((b - a) * 2)):
        beat = a + k / 2
        bar = TURN if int((beat - a) // 8) % 2 else RIFF
        n = bar[k % 16]
        if n is None:
            continue
        accent = 1 if k % 4 == 0 else 0.78
        bells.put(beat, bell(semi(ROOT_BELL, n + 12 * octave)), gain * accent, 0.18 * (-1) ** k)


def groove(a, b, hats=True, low_gain=1.0, claps=True):
    for k in range(int(b - a)):
        hit(a + k)
        if claps and k % 2:
            drums.put(a + k, clap(), 1.05)
    # Doubles coups juste avant les mesures paires.
    for k in range(3, int(b - a), 8):
        hit(a + k + 0.75, 0.7)
    if hats:
        for k in range(int((b - a) * 4)):
            beat = a + k / 4
            off = k % 4 == 2
            drums.put(beat, hat(0.13 if off else 0.035), 0.62 if off else (0.36 if k % 2 == 0 else 0.2), 0.25 if k % 2 else -0.15)
        for bar in range(int(a) + 7, int(b), 8):
            for k in range(6):
                drums.put(bar + 0.5 + k / 12, hat(0.03, 8600), 0.12 + 0.03 * k, -0.3 + 0.1 * k)
    line(a, b, low_gain)


def line(a, b, gain=1.0):
    for bar in np.arange(a, b, 8):
        for start, length, n, to in LINE:
            if bar + start < b:
                f = semi(ROOT_BASS, n)
                low.put(bar + start, bass(f, length * BEAT, None if to is None else semi(ROOT_BASS, to)), 0.78 * gain)


# Accroche : un grand coup dès la première image, le thème nu, des pas de cœur.
effects.put(0, boom(), 1.0)
pads.put(0, drone(ROOT_BASS * 2, 8 * BEAT), 0.5)
riff(0, 8, 0.52)
for b in (0, 1, 2, 3, 4, 5):
    hit(b, 0.85)
line(0, 5.5, 0.7)
# Le ralenti : tout s'étouffe, un seul coup sourd.
effects.put(5.5, boom(1.6, 40), 0.95)

# L'équipe court : horloge, cœur, montée jusqu'au départ.
pads.put(8, drone(ROOT_BASS * 2, 8 * BEAT), 0.42)
for k in range(16):
    effects.put(8 + k / 2, tick(), 0.5 if k % 2 == 0 else 0.28, 0.3 * (-1) ** k)
for b in (8, 8.75, 10, 10.75, 12, 12.75, 13.5, 14, 14.5, 15, 15.25, 15.5, 15.75):
    drums.put(b, kick(0.3, 0.2), 0.5)
effects.put(8, riser(7.7 * BEAT), 0.62)

# La course.
effects.put(DROP, boom(), 1.0)
groove(DROP, MAP)
riff(DROP, MAP, 0.74)
# Le plan : la grosse caisse se retire, la basse reste.
line(MAP, MAP + 8, 0.9)
riff(MAP, MAP + 8, 0.34, 1)
for k in range(32):
    drums.put(MAP + k / 4, hat(0.03), 0.17 if k % 2 == 0 else 0.09, 0.2 * (-1) ** k)
for b in range(0, 8, 2):
    drums.put(MAP + b + 1, clap(), 0.42)
    hit(MAP + b, 0.75)
for i in range(5):
    effects.put(MAP + (1.05 + i * 0.09) / BEAT, blip(1480 - 90 * i), 0.3, -0.4 + 0.2 * i)
effects.put(MAP + 1.66 / BEAT, whoosh(1.1), 0.3)
# Les voitures.
effects.put(CARS, boom(1.4, 44), 0.7)
groove(CARS, BUST)
riff(CARS, BUST, 0.7)
for k in range(len(STORY['cars'])):
    effects.put(CARS + k * STORY['carStep'], ratchet(), 0.5, -0.25 + 0.05 * k)
# Rattrapé : la musique tombe, le cœur reste.
effects.put(BUST, boom(2.2, 30), 1.0)
pads.put(BUST, drone(ROOT_BASS * 2 * 2 ** (1 / 12), 6.2 * BEAT), 0.55)
for b in (1, 1.5, 2.5, 3, 4, 4.5, 5.25, 5.5):
    drums.put(BUST + b, kick(0.3, 0.15), 0.6)
effects.put(BUST + 2, whoosh(4 * BEAT), 0.55)
# Noir : un seul coup, puis rien.
effects.put(BLACK, boom(1.0, 30), 1.0)
effects.put(BLACK + 1, whoosh(1 * BEAT), 0.5)
# Dernière montée : le logo.
effects.put(END, boom(), 1.0)
groove(END, END + 8)
riff(END, END + 8, 0.76)
effects.put(END + 8, boom(2.4), 1.0)
bells.put(END + 8, bell(semi(ROOT_BELL, 0), 1.2), 0.8)
bells.put(END + 8, bell(semi(ROOT_BELL, -12), 1.2), 0.6)
low.put(END + 8, bass(ROOT_BASS, 3.6 * BEAT), 0.8)

# Un souffle avant chaque coupe de la course, un coup sous chaque texte.
for name, n in STORY['shots']:
    if name in ('rush', 'tunnel', 'drift', 'air', 'block', 'map', 'cars'):
        effects.put(AT[name] - 0.75, whoosh(0.75 * BEAT), 0.5)
        effects.put(AT[name], whoosh(0.9 * BEAT, False), 0.3)
for t in STORY['texts']:
    if t['style'] in ('slam', 'giant', 'flat'):
        effects.put(t['at'], slam(), 0.62)
    elif t['style'] == 'type':
        letters = sum(len(s) for s in t['fr'])
        for k in range(letters):
            effects.put(t['at'] + k * 1.4 / letters, tick(), 0.26, -0.2 + 0.4 * k / letters)
    elif t['style'] in ('line', 'button'):
        effects.put(t['at'], slam(), 0.36)


# --- mélange -----------------------------------------------------------------------------------


def duck(depth, release):
    """Creux à chaque grosse caisse : le reste respire avec elle."""
    g = np.ones(LENGTH + RATE * 4)
    n = int(release * RATE)
    shape = 1 - depth * (1 - np.linspace(0, 1, n) ** 1.6)
    for beat, gain in kicks:
        i = round(beat * BEAT * RATE)
        g[i:i + n] = np.minimum(g[i:i + n], (1 - gain * (1 - shape))[:len(g[i:i + n])])
    k = 200
    return np.convolve(g, np.ones(k) / k, 'same')


def room(x, seconds, gain, low_cut=250, high_cut=5200):
    n = int(seconds * 2 * RATE)
    size = 1 << int(np.ceil(np.log2(x.shape[1] + n)))
    wet = []
    for c in range(2):
        tail = band(rng.standard_normal(n), low_cut, high_cut) * np.exp(-np.arange(n) / RATE * 6.9 / seconds)
        tail /= np.sqrt(np.sum(tail ** 2))
        wet.append(np.fft.irfft(np.fft.rfft(x[c], size) * np.fft.rfft(tail, size), size)[:x.shape[1]])
    return np.stack(wet) * gain


pump = duck(0.62, 0.26)
bells.x += room(bells.x, 1.5, 0.34)
# Écho en croches pointées, plus sombre que l'original.
d = round(0.75 * BEAT * RATE)
echo = np.zeros_like(bells.x)
echo[:, d:] += bells.x[::-1, :-d] * 0.24
bells.x += np.stack([band(c, 300, 3800) for c in echo])
effects.x += room(effects.x, 2.0, 0.2)
drums.x += room(drums.x, 0.5, 0.07)
music = drums.x + (low.x * 0.95 + bells.x * 1.5) * pump + effects.x * (0.45 + 0.55 * pump) + pads.x * pump

# Pendant le ralenti de l'accroche, puis le noir, la musique passe sous l'eau.
t_beats = np.arange(music.shape[1]) / RATE / BEAT


def muffle(x, a, b, cutoff, edge=0.3):
    dull = np.stack([band(c, 0, cutoff) for c in x])
    w = np.clip((t_beats - a) / edge, 0, 1) * np.clip((b - t_beats) / 0.06, 0, 1)
    return x * (1 - w) + dull * w * 1.15


music = muffle(music, 5.8, 8, 520)
# Un souffle coupé juste avant le départ : le coup suivant paraît deux fois plus fort.
music *= 1 - np.clip((t_beats - (DROP - 0.42)) / 0.04, 0, 1) * np.clip((DROP - t_beats) / 0.01, 0, 1)
music = music[:, :LENGTH]

game = np.zeros((2, LENGTH))
LEVEL = {'hook': 1.0, 'crew': 1.0, 'go': 1.25, 'rush': 1.0, 'tunnel': 1.0, 'drift': 1.1, 'air': 0.7, 'block': 1.0, 'bust': 1.25, 'end': 0.9}
if with_game:
    for name, n in STORY['shots']:
        path = os.path.join(folder, f'{name}.f32')
        if not os.path.exists(path):
            continue
        x = np.fromfile(path, np.float32).reshape(-1, 2).T.astype(float)
        m = min(x.shape[1], round(n * BEAT * RATE))
        x = x[:, :m]
        fade = int(0.006 * RATE)
        x[:, :fade] *= np.linspace(0, 1, fade)
        x[:, -fade:] *= np.linspace(1, 0, fade)
        rms = np.sqrt(np.mean(x ** 2))
        # Même niveau d'un plan à l'autre, sans gonfler un plan presque muet.
        x = x * min(6, 0.16 / max(rms, 1e-4)) * LEVEL.get(name, 1)
        i = round(AT[name] * BEAT * RATE)
        game[:, i:i + m] += np.stack([band(c, 70, 11000) for c in x])
        print(f'{name} : jeu à {20 * np.log10(rms + 1e-9):.1f} dB')
    game *= 0.35 + 0.65 * duck(0.5, 0.2)[:LENGTH]

mix = music * 0.42 + game * 0.62
mix = np.stack([band(c, 28, 19000) for c in mix])
# Limiteur doux.
mix = np.tanh(mix * 1.25) / np.tanh(1.25) if np.max(np.abs(mix)) < 1 else np.tanh(mix * 1.1)
# Niveau d'écoute des applications de vidéo (-14 LUFS), avec de la marge : la compression relève les crêtes.
mix *= 0.66 / np.max(np.abs(mix))
tail = int(0.25 * RATE)
mix[:, -tail:] *= np.linspace(1, 0, tail) ** 1.5

with wave.open(out, 'wb') as w:
    w.setnchannels(2)
    w.setsampwidth(2)
    w.setframerate(RATE)
    w.writeframes((np.clip(mix.T, -1, 1) * 32767).astype('<i2').tobytes())
print(f'{out} : {LENGTH / RATE:.1f} s, {TOTAL} temps')
