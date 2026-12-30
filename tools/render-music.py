"""Render the songs (assets/music/*.mp3) from src/chart.js.
Needs: node, ffmpeg, numpy, scipy.   python3 tools/render-music.py

Each file starts with a short click at MARK seconds; the game finds it after decoding, so
MP3 encoder delay never shifts the beat. The song itself starts LEAD seconds after the click.
"""
import json, subprocess, tempfile, wave
from pathlib import Path
import numpy as np
from scipy.signal import butter, sosfilt, fftconvolve

SR = 44100; MARK = .10; LEAD = .20
ROOT = Path(__file__).resolve().parents[1]
rng = np.random.default_rng(7)
hz = lambda m: 440 * 2 ** ((m - 69) / 12)
filt = lambda x, kind, f, o=2: sosfilt(butter(o, f, kind, fs=SR, output="sos"), x)

def saw(f, n, ph=0.):
    """PolyBLEP saw: bright without digital aliasing."""
    dt = f / SR; p = (ph + dt * np.arange(n)) % 1; y = 2 * p - 1
    a = p < dt; q = p[a] / dt; y[a] -= q + q - q * q - 1
    a = p > 1 - dt; q = (p[a] - 1) / dt; y[a] -= q * q + q + q + 1
    return y
square = lambda f, n, w=.5: saw(f, n) - saw(f, n, w)

def env(n, a=.004, d=.2, s=.5, r=.04):
    t = np.arange(n) / SR; T = n / SR
    return np.minimum(1, t / a) * (s + (1 - s) * np.exp(-t / d)) * np.clip((T - t) / r, 0, 1)

# ---- one-shots
def kick():
    t = np.arange(int(.32 * SR)) / SR
    return np.tanh(2.2 * np.sin(2 * np.pi * (47 * t + 5.6 * (1 - np.exp(-t * 32)))) * np.exp(-t * 9)) + .25 * np.exp(-t * 700)
def clap():
    n = int(.26 * SR); t = np.arange(n) / SR; e = np.exp(-t * 17)
    for d in (0, .011, .022): e += (t >= d) * np.exp(-np.maximum(0, t - d) * 190)
    return filt(rng.normal(size=n), "bandpass", [900, 6500]) * e * .55
def snare():
    n = int(.17 * SR); t = np.arange(n) / SR
    return filt(rng.normal(size=n), "high", 1300) * np.exp(-t * 26) * .4 + np.sin(2 * np.pi * 205 * t) * np.exp(-t * 32) * .6
def hat(d):
    n = int(.22 * SR); t = np.arange(n) / SR
    return filt(rng.normal(size=n), "high", 8200) * np.exp(-t * d) * .5
def crash():
    n = int(1.9 * SR); t = np.arange(n) / SR
    return filt(rng.normal(size=n), "high", 4200) * np.exp(-t * 2.8) * .4
KICK, CLAP, SNARE, HAT, OPEN, CRASH = kick(), clap(), snare(), hat(75), hat(17), crash()

class Song:
    def __init__(self, seconds):
        self.n = int((seconds + 3) * SR); self.bus = {k: np.zeros((2, self.n)) for k in ("drum", "bass", "chord", "lead", "fx")}
        self.pump = np.ones(self.n); self.duck = np.ones(self.n)
    def put(self, bus, t, x, g=1., pan=0.):
        i = int(round(t * SR)); x = x[:max(0, self.n - i)]
        for c, k in ((0, 1 - max(0, pan)), (1, 1 + min(0, pan))): self.bus[bus][c, i:i + len(x)] += x * g * k
    def kick(self, t, g=1.):
        self.put("drum", t, KICK, .95 * g); i = int(t * SR); n = min(int(.24 * SR), self.n - i)
        self.pump[i:i + n] = np.minimum(self.pump[i:i + n], .22 + .78 * np.linspace(0, 1, n) ** 1.3)
    def chord(self, t, d, notes, g=1., bright=5200):
        n = int(d * SR)
        for c in (0, 1):
            y = np.zeros(n)
            for m in notes:
                for cents in (-17, -9, 0, 8, 16): y += saw(hz(m + cents / 100), n, rng.random())
            y = filt(filt(y, "low", bright), "high", 190) * env(n, .004, .22, .55, .05)
            i = int(t * SR); y = y[:self.n - i]; self.bus["chord"][c, i:i + len(y)] += y * g * .045
    def bass(self, t, d, m, g=1.):
        n = int(d * SR); y = saw(hz(m), n) * .7 + np.sin(2 * np.pi * hz(m) * np.arange(n) / SR)
        self.put("bass", t, np.tanh(1.5 * filt(y, "low", 900) * env(n, .003, .12, .6, .02)), .36 * g)
    def lead(self, t, d, m, g=1., soft=False):
        n = int(d * SR); e = env(n, .004, .16, .5, .03)
        y = square(hz(m), n, .25) * .32
        if not soft: y = y + (saw(hz(m) * 1.004, n) + saw(hz(m) * .996, n) + saw(hz(m - 12), n) * .6) * .2
        self.put("lead", t, filt(y, "low", 7500 if not soft else 4200) * e, .42 * g)
    def pluck(self, t, m, g=1., pan=0.):
        n = int(.3 * SR); x = np.arange(n) / SR; f = hz(m)
        self.put("lead", t, (np.sin(2 * np.pi * f * x + 1.6 * np.exp(-x * 22) * np.sin(4 * np.pi * f * x)) * np.exp(-x * 13)), .2 * g, pan)
    def riser(self, t, d, g=1.):
        n = int(d * SR); x = np.arange(n) / n; e = x ** 2
        w = filt(rng.normal(size=n), "high", 2500) * e * .22 + np.sin(2 * np.pi * np.cumsum(220 * 2 ** (x * 2.6)) / SR) * e * .16
        self.put("fx", t, w, g)
    def roll(self, t, beat, g=1.):
        for i, s in enumerate([0, .5, 1, 1.5, 2, 2.25, 2.5, 2.75] + [3 + k / 8 for k in range(8)]): self.put("drum", t + s * beat, SNARE, g * (.28 + .035 * i))
    def master(self, gain=1.):
        b = self.bus; p, d = self.pump, self.duck
        send = b["lead"] * d * .5 + b["chord"] * p * .25 + b["fx"] * .3
        n = int(1.1 * SR); t = np.arange(n) / SR
        wet = np.stack([fftconvolve(send[c], filt(rng.normal(size=n), "bandpass", [350, 7000]) * np.exp(-t * 5.5))[:self.n] for c in (0, 1)]) * .028
        y = b["drum"] * .62 + b["bass"] * .85 * (.35 + .65 * p) + b["chord"] * p * d * 2.1 + b["lead"] * d * (.6 + .4 * p) * 1.7 + b["fx"] + wet
        y = np.stack([filt(c, "high", 32) for c in y])
        rms = np.sqrt(np.mean(y[:, :self.n - 3 * SR] ** 2)); y *= .22 / rms * gain
        return np.tanh(y * 1.05) * .93

# ---- the tune (key of C; other stages transpose it)
CH = {"F": (41, [57, 60, 65, 69]), "G": (43, [59, 62, 67, 71]), "Em": (40, [59, 64, 67, 71]), "E7": (40, [56, 62, 64, 71]),
      "Am": (45, [57, 60, 64, 72]), "C": (48, [60, 64, 67, 72]), "Dm": (38, [57, 62, 65, 69]), "Bb": (46, [58, 62, 65, 70])}
HOOK = [  # (16th step, midi, length in 16ths) — 3-3-2 bounce
    [(0, 69, 3), (3, 72, 3), (6, 74, 2), (8, 76, 4), (12, 74, 2), (14, 72, 2)],
    [(0, 74, 3), (3, 71, 3), (6, 67, 2), (8, 74, 4), (12, 76, 2), (14, 74, 2)],
    [(0, 71, 3), (3, 76, 3), (6, 74, 2), (8, 79, 4), (12, 76, 2), (14, 74, 2)],
    [(0, 72, 6), (6, 69, 2), (8, 76, 6), (14, 74, 2)],
    [(0, 69, 3), (3, 72, 3), (6, 74, 2), (8, 77, 4), (12, 76, 2), (14, 74, 2)],
    [(0, 79, 3), (3, 77, 3), (6, 74, 2), (8, 71, 2), (10, 74, 2), (12, 79, 4)],
    [(0, 76, 3), (3, 79, 3), (6, 76, 2), (8, 84, 6), (14, 79, 2)],
    [(0, 84, 2), (4, 79, 2), (8, 72, 2), (10, 76, 2), (12, 79, 2), (14, 83, 2)]]
ODD = [  # stage 3: chromatic, lopsided alien radio
    [(0, 69, 2), (3, 70, 1), (4, 69, 2), (8, 76, 3), (11, 75, 3), (14, 69, 2)],
    [(0, 65, 2), (3, 66, 1), (4, 65, 2), (8, 72, 3), (11, 71, 3), (14, 65, 2)],
    [(0, 70, 2), (3, 71, 1), (4, 70, 2), (8, 77, 3), (11, 76, 3), (14, 70, 2)],
    [(0, 68, 2), (2, 71, 2), (4, 74, 2), (6, 76, 2), (8, 80, 3), (11, 79, 3), (14, 76, 2)]] * 2
PROG = ["F", "G", "Em", "Am", "F", "G", "C", "C"]
STYLE = [dict(prog=PROG, tune=HOOK, key=0, energy=1), dict(prog=PROG, tune=HOOK, key=2, energy=2),
         dict(prog=["Am", "F", "Bb", "E7"] * 2, tune=ODD, key=2, energy=2),
         dict(prog=["F", "G", "E7", "Am", "F", "G", "C", "F", "G"], tune=HOOK[:7] + [HOOK[4], HOOK[5]], key=5, energy=3)]

def bar(s, t, beat, chord, tune, key, energy, fill=False, tune_gain=1.):
    st = beat / 4; root, notes = CH[chord]; root += key; notes = [m + key for m in notes]
    while root > 47: root -= 12
    for b in range(4):
        s.kick(t + b * beat)
        s.put("drum", t + (b + .5) * beat, OPEN, .5, .2)
        if b % 2: s.put("drum", t + b * beat, CLAP, .8)
    if energy >= 3: s.kick(t + 3.5 * beat, .8)
    for i in range(16):
        if energy >= 2 or i % 2 == 0: s.put("drum", t + i * st, HAT, .3 if i % 4 else .16, -.3 if i % 2 else .3)
        if i % 4: s.bass(t + i * st, st * .92, root + (12 if i % 4 == 2 else 0), .95 if i % 2 == 0 else .7)
    s.bass(t, st * .8, root, .5)
    hits = [(0, 3), (3, 3), (6, 2), (8, 3), (11, 3), (14, 2)]
    for a, l in hits: s.chord(t + a * st, l * st * .93, notes, .95, 4200 + 900 * energy)
    for a, m, l in tune: s.lead(t + a * st, l * st * .95, m + key, tune_gain, energy == 0)
    if energy >= 2:
        for i in range(16): s.pluck(t + i * st, notes[[0, 2, 1, 3][i % 4]] + 12 + (12 if i % 8 > 5 else 0), .5 if energy == 2 else .75, .5 if i % 2 else -.5)
    if fill:
        for k in (12, 13, 14, 15): s.put("drum", t + k * st, SNARE, .45)

def ending(s, t, beat, key):
    for b, notes, d in ((0, CH["G"][1], .45), (.75, CH["G"][1], .3), (1.5, CH["C"][1], 2.6)):
        s.chord(t + b * beat, d * beat, [m + key for m in notes] + [notes[-1] + key + 5 * (b > 1)], 1.3, 7500); s.kick(t + b * beat); s.put("drum", t + b * beat, CLAP, .8)
    s.bass(t + 1.5 * beat, 2.4 * beat, 36 + key, 1.); s.put("drum", t + 1.5 * beat, CRASH, .9)
    for i, m in enumerate((72, 76, 79, 84, 88, 91)): s.pluck(t + (1.5 + i * .25) * beat, m + key, 1.3)

def intro(s, sec, key):
    beat = 60 / sec["bpm"]; t = sec["start"]; n = sec["beats"]
    s.put("drum", t, CRASH, .6); s.riser(t, n * beat, .9)
    for i in range(n * 2):
        for k, m in enumerate((65, 72, 77)): s.pluck(t + (i * .5 + k * .1666) * beat, m + key + (2 if i >= n else 0), .5 + .5 * i / n / 2, (-.4, 0, .4)[k])
    for b in range(n - 4, n): s.kick(t + b * beat); s.put("drum", t + b * beat, CLAP, .5); s.lead(t + b * beat, beat * .3, (67, 67, 67, 79)[b - n + 4] + key, 1.2)
    if n > 4:
        for b in range(4): s.kick(t + b * beat, .8); s.chord(t + b * beat, beat * .4, [m + key for m in CH["F" if b < 2 else "G"][1]], .8, 2600)

def play(sections, cues, styles, key0=0):
    end = sections[-1]["start"] + sections[-1]["beats"] * 60 / sections[-1]["bpm"]; s = Song(end)
    for sec in sections:
        st = styles[sec["level"]]; beat = 60 / sec["bpm"]; t = sec["start"]
        if sec["kind"] == "intro": intro(s, sec, st["key"])
        elif sec["kind"] == "fill":
            s.roll(t, beat); s.riser(t, 4 * beat, 1.2); s.put("drum", t, CRASH, .6)
            for b in range(4): s.kick(t + b * beat, .8); s.chord(t + b * beat, beat * .6, [m + st["key"] - (4 - b if b < 3 else 0) for m in CH["G"][1]], 1., 3000 + b * 1500)
        elif sec["kind"] == "outro": ending(s, t, beat, st["key"])
        else:
            s.put("drum", t, CRASH, .9); n = sec["beats"] // 4
            for i in range(n): bar(s, t + i * 4 * beat, beat, st["prog"][i % len(st["prog"])], st["tune"][i % len(st["tune"])], st["key"], st["energy"], fill=i % 4 == 3 and i < n - 1)
    calls = [c for c in cues if c["type"] == "happy"]; chus = [c for c in cues if c["type"] == "chu"]
    for i, c in enumerate(calls):  # leave room for the voices
        last = max(x["time"] for x in chus if x["time"] < (calls[i + 1]["time"] if i + 1 < len(calls) else 1e9))
        a, b = int((c["time"] - .02) * SR), int((last + .16) * SR); s.duck[a:b] = .42
    k = int(.03 * SR); s.duck = np.convolve(s.duck, np.ones(k) / k, "same")
    for c in chus:  # a sparkle exactly on every "press now"
        key = styles[c["level"]]["key"]
        s.put("drum", c["time"], CLAP, .35)
        for m in (84, 91): s.pluck(c["time"], m + key, 1.5)
    return s.master()[:, :int((end + 1.4) * SR)]

def title():
    beat = 60 / 124; bars = 16; L = bars * 4 * beat; s = Song(2 * L)
    for r in (0, 1):  # render twice and keep pass two, so tails wrap around the loop point
        for i in range(bars):
            t = r * L + i * 4 * beat; full = i >= 8; c = PROG[i % 8]
            if full: bar(s, t, beat, c, HOOK[i % 8], 0, 1, fill=i in (11, 15), tune_gain=.8)
            else:
                st = beat / 4; root, notes = CH[c]
                for b in range(4):
                    s.put("drum", t + (b + .5) * beat, HAT, .5)
                    if b % 2: s.put("drum", t + b * beat, CLAP, .5)
                    s.bass(t + b * beat, beat * .45, root - (12 if root > 47 else 0), 1.); s.bass(t + (b + .5) * beat, beat * .4, root, .8)
                    if i >= 4 or b % 2 == 0: s.kick(t + b * beat, .8)
                for a, m, l in HOOK[i % 8]: s.pluck(t + a * st, m + 12, 1.5, .15); s.lead(t + a * st, l * st * .8, m, .5, True)
                for a in (2, 6, 10, 14): s.chord(t + a * st, st * 1.5, notes, .7, 2400)
                if i == 7: s.roll(t, beat, .8); s.riser(t, 4 * beat, .8)
            if i in (0, 8): s.put("drum", t, CRASH, .6)
    a = int(round(L * SR)); y = s.master(.8)
    return np.concatenate([y[:, a:2 * a], y[:, a:a + SR // 2]], 1), L

def save(name, y):
    pre = np.zeros((2, int(round((MARK + LEAD) * SR)))); m = int(MARK * SR); pre[:, m:m + 12] = .95
    y = np.concatenate([pre, y, np.zeros((2, SR // 4))], 1); out = ROOT / "assets/music"; out.mkdir(exist_ok=True, parents=True)
    with tempfile.TemporaryDirectory() as d:
        p = d + "/a.wav"
        with wave.open(p, "wb") as w:
            w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes((np.clip(y.T, -1, 1) * 32767).astype("<i2").tobytes())
        subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", p, "-b:a", "160k", str(out / (name + ".mp3"))], check=True)
    print(name, "%.2fs" % (y.shape[1] / SR))

if __name__ == "__main__":
    js = 'const c=require("./src/chart.js");console.log(JSON.stringify([c.chart(),c.practiceChart()]))'
    main, prac = json.loads(subprocess.check_output(["node", "-e", js], cwd=ROOT))
    save("game", play(main["sections"], main["cues"], STYLE))
    save("practice", play(prac["sections"], prac["cues"], [dict(prog=["F", "G"], tune=HOOK[:2], key=0, energy=1), dict(prog=["F", "G", "C", "C"], tune=HOOK[4:8], key=0, energy=1)]))
    y, L = title(); save("title", y); print("title loop length", L)
