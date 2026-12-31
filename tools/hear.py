"""Mesure un enregistrement de tools/listen.mts : python3 -I tools/hear.py fichier.wav [...]

Pour chacun : crête, échantillons écrêtés, niveau, dynamique, claquements, pompage, équilibre du spectre.
"""
import sys
import numpy as np

RATE = 48000
BANDS = [(20, 60), (60, 120), (120, 250), (250, 500), (500, 1000), (1000, 2000), (2000, 4000), (4000, 8000), (8000, 16000)]


def db(v):
    return 20 * np.log10(np.maximum(v, 1e-9))


def spectrum(x, size=8192):
    w = np.hanning(size)
    frames = [np.abs(np.fft.rfft(x[i:i + size] * w)) ** 2 for i in range(0, len(x) - size, size // 2)]
    return np.fft.rfftfreq(size, 1 / RATE), np.mean(frames, axis=0)


def clicks(x):
    """Sauts brusques : dérivée seconde très au-dessus de ce qui l'entoure (5 ms)."""
    d = np.abs(np.diff(x, 2))
    k = 240
    local = np.sqrt(np.convolve(d ** 2, np.ones(k) / k, 'same')) + 1e-5
    hits = np.flatnonzero((d > 9 * local) & (d > 0.01))
    hits = hits[(hits > k) & (hits < len(d) - k)]
    return 0 if not len(hits) else 1 + int(np.sum(np.diff(hits) > 480))


def flutter(x):
    """Tremblement du niveau entre 8 et 40 Hz (part de l'enveloppe) : ce qui s'entend comme un son haché."""
    k = 96
    e = np.sqrt(np.mean(x[:len(x) // k * k].reshape(-1, k) ** 2, axis=1))
    r = RATE / k
    s = np.abs(np.fft.rfft((e - e.mean()) * np.hanning(len(e))))
    f = np.fft.rfftfreq(len(e), 1 / r)
    return float(np.sqrt(np.sum(s[(f > 8) & (f < 40)] ** 2)) / (e.mean() * np.sqrt(np.sum(np.hanning(len(e)) ** 2)) * np.sqrt(len(e) / 2)) * 100)


for path in sys.argv[1:]:
    x = np.fromfile(path + '.f32', dtype='<f4').reshape(-1, 2)
    m = x.mean(axis=1)
    peak, rms = np.abs(x).max(), np.sqrt(np.mean(x ** 2))
    f, p = spectrum(m)
    total = p[(f > 20)].sum()
    print(f"{path.split('/')[-1]}: crête {db(peak):.1f} dB, écrêtés {int((np.abs(x) > 1).sum())}, niveau {db(rms):.1f} dB, dynamique {db(peak / rms):.1f} dB, "
          f"claquements {clicks(m)}, tremblement {flutter(m):.1f} %, stéréo {np.sqrt(np.mean((x[:, 0] - x[:, 1]) ** 2)) / 2 / (rms + 1e-9) * 100:.0f} %, silences {int((np.abs(m[:len(m)//480*480].reshape(-1, 480)).max(axis=1) < 1e-5).sum())}")
    print('   ' + '  '.join(f"{a}-{b} {10 * np.log10(p[(f >= a) & (f < b)].sum() / total + 1e-12):.0f}" for a, b in BANDS))
