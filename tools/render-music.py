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
        self.n = int((seconds + 3) * SR); self.bus = {k: np.zeros((2, self.n)) for k in ("drum", "bass", "chord", "lead", "tune", "fx")}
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
    def sing(self, t, d, m, g=1., glide=None):
        """The main melody: bright, up front, and never ducked."""
        n = int((d + .06) * SR); x = np.arange(n) / SR; f = np.full(n, hz(m))
        if glide: f = hz(glide + (m - glide) * np.clip(x / d, 0, 1) ** 1.5)
        f = f * (1 + .006 * np.sin(2 * np.pi * 5.6 * x) * np.clip((x - .18) * 5, 0, 1))
        ph = np.cumsum(f) / SR; y = np.zeros(n)
        for k in range(1, int(9000 / f.max()) + 1): y += (1 / k) * (1 + .5 * (k % 2)) * np.sin(2 * np.pi * k * ph)
        y = y * .5 + .45 * np.sin(4 * np.pi * ph) * np.exp(-x * 9) + .5 * np.sin(2 * np.pi * ph)
        y *= np.minimum(1, x / .003) * (.55 + .45 * np.exp(-x * 9)) * np.clip((n / SR - x) / .05, 0, 1)
        self.put("tune", t, y, .3 * g)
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
        send = b["lead"] * .4 + b["tune"] * .4 + b["chord"] * p * .25 + b["fx"] * .3
        n = int(1.1 * SR); t = np.arange(n) / SR
        wet = np.stack([fftconvolve(send[c], filt(rng.normal(size=n), "bandpass", [350, 7000]) * np.exp(-t * 5.5))[:self.n] for c in (0, 1)]) * .028
        y = b["drum"] * .5 + b["bass"] * 1.05 * (.35 + .65 * p) + b["chord"] * p * d * 1.7 + b["lead"] * 1.15 + b["tune"] * 1.12 + b["fx"] * .8 + wet
        y = np.stack([filt(c, "high", 32) for c in y])
        rms = np.sqrt(np.mean(y[:, :self.n - 3 * SR] ** 2)); y *= .25 / rms * gain
        return np.tanh(y * 1.1) * .93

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
PROG = ["F", "G", "Em", "Am", "F", "G", "C", "C"]
LINE = [77, 79, 76, 81, 77, 83, 79, 84]          # target tone of each call; the kiss lands on it
STYLE = [dict(prog=PROG, line=LINE, key=0, energy=1), dict(prog=PROG, line=[81, 79, 83, 81, 81, 83, 79, 84], key=2, energy=2),
         dict(prog=["Am", "F", "Bb", "E7"] * 2, line=[81, 77, 82, 80, 84, 81, 82, 83], key=2, energy=2),
         dict(prog=["F", "G", "E7", "Am", "F", "G", "C", "F", "G"], line=[77, 79, 80, 81, 77, 79, 79, 84], key=5, energy=3)]

def bar(s, t, beat, chord, tune, key, energy, fill=False, tune_gain=1.):
    tune = tune or []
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
    for a in (2, 6, 10, 14): s.chord(t + a * st, 1.8 * st, notes, 1.05, 3400 + 700 * energy)
    for a, m, l in tune: s.sing(t + a * st, l * st * .9, m + key, .75 * tune_gain)
    if energy >= 2:
        for i in range(16): s.pluck(t + i * st, notes[[0, 2, 1, 3][i % 4]] + 12, .28 if energy == 2 else .4, .5 if i % 2 else -.5)
    if fill:
        for k in (12, 13, 14, 15): s.put("drum", t + k * st, SNARE, .45)

def ending(s, t, beat, key):
    for b, notes, d in ((0, CH["G"][1], .45), (.75, CH["G"][1], .3), (1.5, CH["C"][1], 2.6)):
        s.chord(t + b * beat, d * beat, [m + key for m in notes] + [notes[-1] + key + 5 * (b > 1)], 1.3, 7500); s.kick(t + b * beat); s.put("drum", t + b * beat, CLAP, .8)
    s.bass(t + 1.5 * beat, 2.4 * beat, 36 + key, 1.); s.put("drum", t + 1.5 * beat, CRASH, .9)
    for i, m in enumerate((72, 76, 79, 84, 88, 91)): s.pluck(t + (1.5 + i * .25) * beat, m + key, 1.3)

def melody(s, cues, line, chord_of, key_of):
    """The tune IS the chart: ハッ・ピー are its pick-up notes and every press is a melody note,
    climbing the chord to a target tone. Nothing else in the lead plays, so following the tune is playing the game."""
    groups = []
    for c in cues:
        if "noteId" in c: groups[-1][1].append(c)
        else: groups.append((c, []))
    count = {}
    for call, moves in groups:
        L = call["level"]; i = count.get(L, 0); count[L] = i + 1; key = key_of(L); beat = call["beat"]; t = call["time"]; half = call["half"]
        top = line[L % len(line)][i % len(line[L % len(line)])]; tones = sorted({(m % 12) for m in chord_of(L, i)})
        ladder = [m for m in range(top - 26, top + 1) if m % 12 in tones and m < top] + [top]
        kisses = [m for m in moves if m["kind"] in "cde"]; steps = ladder[-len(kisses):] if i % 2 == 0 or len(kisses) < 3 else [ladder[-2]] + [ladder[-3 + (k % 2)] for k in range(len(kisses) - 2)] + [top]
        if len(steps) < len(kisses): steps = [ladder[-4:][k % 4] for k in range(len(kisses) - 1)] + [top]
        low = [m for m in ladder if m <= top - 7][-2:]
        times = [m["time"] for m in moves] + [t + 99]
        s.sing(t, beat * .38, low[0] + key, .8)
        if times[0] - t > beat * .55 or call["type"] != "charge": s.sing(t + beat * half, min(beat * .7, max(.09, times[0] - t - beat * half - .02) if times[0] > t + beat * half else beat * .3), low[1] + key, .8) if not any(abs(x - t - beat * half) < .02 for x in times) else None
        k = 0
        for j, m in enumerate(moves):
            room = times[j + 1] - m["time"]
            if m["kind"] == "n": s.sing(m["time"], min(.16, room * .7), low[(j + 1) % 2] + key, .85)
            elif m["kind"] == "s": s.sing(m["time"], room, top + key, .75, glide=low[0] + key)
            else: s.sing(m["time"], min(beat * .95, room * .92), steps[k] + key, 1.15); k += 1
        end = moves[-1]["time"]; nxt = next((c["time"] for c, _ in groups if c["time"] > t), t + 4 * beat)
        if nxt - end >= 1.9 * beat:  # a small answer where Popo speaks
            for a, m in ((1, top - 12), (1.5, top - 12 + 0)): s.pluck(end + a * beat, m + key + 12, .9, .3)

def intro(s, sec, key):
    beat = 60 / sec["bpm"]; t = sec["start"]; n = sec["beats"]
    s.put("drum", t, CRASH, .6); s.riser(t, n * beat, .9)
    for i in range(n * 2):
        for k, m in enumerate((65, 72, 77)): s.pluck(t + (i * .5 + k * .1666) * beat, m + key + (2 if i >= n else 0), .5 + .5 * i / n / 2, (-.4, 0, .4)[k])
    for b in range(n - 4, n): s.kick(t + b * beat); s.put("drum", t + b * beat, CLAP, .5); s.lead(t + b * beat, beat * .3, (67, 67, 67, 79)[b - n + 4] + key, 1.2)
    if n > 4:
        for b in range(4): s.kick(t + b * beat, .8); s.chord(t + b * beat, beat * .4, [m + key for m in CH["F" if b < 2 else "G"][1]], .8, 2600)

def skit(s, t, beat, n, key, i):
    """Four light beats under the little cartoon between stages: pizzicato and tiptoe bass."""
    tune = [(0, 72), (.5, 76), (1, 79), (1.5, 76), (2, 81), (2.5, 79), (3, 76), (3.5, 74)] if i % 2 else [(0, 79), (.5, 77), (1, 76), (1.5, 72), (2, 74), (2.5, 77), (3, 81), (3.5, 83)]
    s.put("drum", t, CRASH, .5)
    for a, m in tune: s.pluck(t + a * beat, m + key, 2.6, .25); s.pluck(t + a * beat, m + key - 12, 1.6, -.25)
    for b in range(n): s.bass(t + b * beat, beat * .3, 36 + key + (7 if b % 2 else 0), 1.1); s.put("drum", t + (b + .5) * beat, HAT, .5); s.put("drum", t + b * beat, CLAP, .3 if b % 2 else 0)

def afterglow(s, t, beat, notes, key):
    for k in range(8): s.pluck(t + k * beat / 2, sorted(notes)[k % len(notes)] + 12, 1.5 * (1 - k / 11), .5 * (-1) ** k)

def play(sections, cues, styles, key0=0):
    end = sections[-1]["start"] + sections[-1]["beats"] * 60 / sections[-1]["bpm"]; s = Song(end)
    for sec in sections:
        st = styles[sec["level"]]; beat = 60 / sec["bpm"]; t = sec["start"]
        if sec["kind"] == "intro": intro(s, sec, st["key"])
        elif sec["kind"] == "fill":
            n = sec["beats"]
            if n > 4: skit(s, t, beat, n - 4, st["key"], sec["level"]); t += (n - 4) * beat
            s.roll(t, beat); s.riser(t, 4 * beat, 1.2); s.put("drum", t, CRASH, .6 if n <= 4 else .25)
            for b in range(4): s.kick(t + b * beat, .8); s.chord(t + b * beat, beat * .6, [m + st["key"] - (4 - b if b < 3 else 0) for m in CH["G"][1]], 1., 3000 + b * 1500)
        elif sec["kind"] == "outro":
            ending(s, t, beat, st["key"])
            if sec["beats"] > 4: afterglow(s, t + 4 * beat, beat, [m + st["key"] for m in CH["F"][1] + CH["C"][1]], st["key"])
        else:
            s.put("drum", t, CRASH, .9); n = sec["beats"] // 4
            for i in range(n): bar(s, t + i * 4 * beat, beat, st["prog"][i % len(st["prog"])], None, st["key"], st["energy"], fill=i % 4 == 3 and i < n - 1)
    s.duck[:] = 1.
    melody(s, cues, [st["line"] for st in styles], lambda L, i: CH[styles[L]["prog"][i % len(styles[L]["prog"])]][1], lambda L: styles[L]["key"])
    for c in cues:
        if c["type"] == "chu": s.put("drum", c["time"], CLAP, .7); s.pluck(c["time"], 84 + styles[c["level"]]["key"], .8)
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

# ---- song 2: space techno in F minor
CS = {"Fm": (41, [56, 60, 65, 68]), "Db": (37, [56, 61, 65, 68]), "Ab": (44, [56, 60, 63, 68]), "Eb": (39, [55, 58, 63, 67]), "Bbm": (46, [58, 61, 65, 70]), "C": (36, [55, 58, 64, 67])}
RIFF = [0, 12, 0, 3, 12, 0, 10, 0, 0, 12, 7, 0, 15, 0, 12, 10]
ACC = [1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 1, 0]

def biquad(x, fc, q):
    w = 2 * np.pi * min(fc, 15000) / SR; al = np.sin(w) / (2 * q); c = np.cos(w); a0 = 1 + al
    return sosfilt(np.array([[(1 - c) / 2 / a0, (1 - c) / a0, (1 - c) / 2 / a0, 1, -2 * c / a0, (1 - al) / a0]]), x)

class Space(Song):
    def acid(self, t, d, m, cut, accent, g=1.):
        n = int(d * SR); x = saw(hz(m), n); e = np.exp(-np.arange(n) / SR * (14 if accent else 26))
        y = biquad(x, cut * (3.2 if accent else 2.), 5) * e + biquad(x, cut, 4) * (1 - e)
        self.put("lead", t, np.tanh(y * 1.5) * env(n, .002, .15, .6, .012), (.2 if accent else .13) * g, .15)
    def pad(self, t, d, notes, g=1., bright=1800):
        n = int(d * SR); shape = np.minimum(1, np.arange(n) / (.35 * SR)) * np.clip((n - np.arange(n)) / (.3 * SR), 0, 1)
        for c in (0, 1):
            y = sum(saw(hz(m + k / 100), n, rng.random()) for m in notes for k in (-14, 5, 13)); i = int(t * SR); y = (filt(filt(y, "low", bright), "high", 160) * shape)[:self.n - i]
            self.bus["chord"][c, i:i + len(y)] += y * g * .04
    def zap(self, t, f0, f1, d, g=1., pan=0.):
        n = int(d * SR); x = np.arange(n) / SR; f = f1 + (f0 - f1) * np.exp(-x * 5 / d)
        self.put("fx", t, np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-x * 3.2 / d) * np.minimum(1, x * 600), .3 * g, pan)
    def tom(self, t, f, g=1., pan=0.):
        n = int(.16 * SR); x = np.arange(n) / SR
        self.put("drum", t, np.sin(2 * np.pi * (f * x + f * .05 * (1 - np.exp(-x * 40)))) * np.exp(-x * 20), .5 * g, pan)
    def echo(self, beat):
        b = self.bus["lead"]; dry = b.copy(); d = int(.75 * beat * SR)
        for k in range(1, 4): b[:, d * k:] += dry[::-1 if k % 2 else 1, :-d * k] * .34 ** k

SPROG = [["Fm", "Fm", "Db", "Eb"], ["Fm", "Db", "Ab", "Eb"], ["Db", "Eb", "Fm", "Fm"], ["Fm", "Db", "Ab", "Eb"]]
SLINE = [[80, 84, 80, 82, 80, 84, 85, 87], [77, 80, 84, 82, 80, 85, 87, 79], [80, 82, 84, 80, 80, 82, 84, 89], [84, 85, 87, 82, 84, 80, 84, 87, 89, 85, 87, 82, 84, 85, 89]]

def space_bar(s, t, beat, i, n, stage, key, trip=False):
    st = beat / 4; prog = SPROG[stage]
    root, notes = CS[prog[i % 4]]; root += key; notes = [m + key for m in notes]; half = stage == 2; full = stage == 3
    last = i % 4 == 3
    for b in ([0, 1.5, 2.5] if half else [0, 1, 2, 3] + ([3.5] if last else [])): s.kick(t + b * beat)
    for b in ([2] if half else [1, 3]): s.put("drum", t + b * beat, CLAP, .85)
    if trip:  # the whole bar switches to triplets together with the presses
        for k in range(12):
            u = t + k * beat / 3; s.put("drum", u, HAT, .36 if k % 3 else .16, -.35 if k % 2 else .35)
            if k % 3: s.bass(u, beat / 3 * .85, root, .95)
            s.acid(u, beat / 3 * .8, root + 12 + [0, 7, 12][k % 3], 1100, k % 3 == 0, .7)
    else:
        for k in range(16):
            s.put("drum", t + k * st, HAT, (.34 if k % 4 == 2 else .15) * (1.2 if stage else 1), -.35 if k % 2 else .35)
            if k % 4 == 2 and not half: s.put("drum", t + k * st, OPEN, .5, .15)
            if not half and k % 4: s.bass(t + k * st, st * .9, root + (12 if last and k > 11 else 0), 1. if k % 4 == 2 else .75)
            cut = 350 + 1300 * (i % 8 * 16 + k) / 128
            if not half: s.acid(t + k * st, st * (1.6 if ACC[k] else .85), root + 12 + RIFF[(k + 5 * (i % 2)) % 16], cut, ACC[k], .75)
    for k, f, p in ((3, 190, -.6), (6, 240, .6), (11, 160, -.4), (13, 280, .5)): s.tom(t + k * st, f, .4 if not trip else 0, p)  # lopsided percussion
    if half:
        s.pad(t, 4 * beat, notes, 1.2, 1500 + 350 * i)
        for a, l in ((0, 6), (6, 4), (10, 6)): s.bass(t + a * st, l * st * .95, root, 1.15)
        for k in range(16): s.pluck(t + k * st, notes[[0, 2, 3, 1, 2, 0, 3, 2][k % 8]] + 12 + (12 if k % 6 == 5 else 0), .45, .7 * (-1) ** k)
    else:
        for a, l in ((2, 1.9), (6, 1.9), (10, 1.9), (14, 1.9)): s.chord(t + a * st, l * st * .92, notes, .75 if not full else 1.1, 3400 + 900 * stage)
    if full and not trip:
        for k in range(16): s.pluck(t + k * st, notes[k * 3 % 4] + 12, .3, .6 * (-1) ** k)
    if last:
        for k in (12, 13, 14, 15): s.put("drum", t + k * st, SNARE, .2 + .02 * k)
        s.zap(t + 3 * beat, 3000, 200, beat, .5)

def space(sections, cues, keys):
    beat = 60 / sections[0]["bpm"]; end = sections[-1]["start"] + sections[-1]["beats"] * beat; s = Space(end)
    for sec in sections:
        t = sec["start"]; key = keys[sec["level"]]; n = sec["beats"]; lv = min(3, sec["level"])
        if sec["kind"] == "intro":
            s.riser(t, n * beat, 1.); s.zap(t, 90, 1200, min(3, n / 2) * beat, .6)
            for b in range(0, n, 4):
                ch = CS[["Fm", "Db", "Ab", "Eb"][b // 4 % 4]][1]; s.pad(t + b * beat, 4 * beat, ch, 1., 700 + 250 * b)
                for k in range(16): s.pluck(t + (b + k / 4) * beat, ch[[0, 2, 3, 1, 2, 0, 3, 2][k % 8]] + 12, .35 + .5 * b / n, .7 * (-1) ** k); s.put("drum", t + (b + k / 4) * beat, HAT, .05 + .2 * b / n)
            for b in range(n // 2, n): s.kick(t + b * beat)
            for b in range(4): s.zap(t + (n - 4 + b) * beat, 1800 if b == 3 else 900, 1700 if b == 3 else 880, .18, 1.)
        elif sec["kind"] == "fill":
            s.put("drum", t, CRASH, .8); s.put("bass", t, np.tanh(2 * KICK), .6); s.zap(t, 1600, 50, 3 * beat, 1.2); s.riser(t, n * beat, 1.3)
            for b in range(0, n, 2): s.pad(t + b * beat, 2 * beat, [m + key for m in CS["C" if b >= n - 2 else "Bbm"][1]], 1., 900 + 500 * b)
            s.roll(t + (n - 4) * beat, beat, 1.1)
            if n > 4:
                for k in range(16): s.tom(t + k / 4 * beat, 330 - 12 * k, .7 if k % 3 == 0 else .3, .7 * (-1) ** k)
        elif sec["kind"] == "outro":
            for b, d in ((0, .4), (.75, .4), (1.5, 2.6)): s.chord(t + b * beat, d * beat, [m + key for m in CS["Eb" if b < 1 else "Fm"][1]], 1.3, 7000); s.kick(t + b * beat); s.put("drum", t + b * beat, CLAP, .8)
            if n > 4: s.pad(t + 3.5 * beat, 4.5 * beat, [m + key for m in CS["Ab"][1]], 1., 2200); afterglow(s, t + 4 * beat, beat, [m + key for m in CS["Fm"][1] + CS["Ab"][1]], key)
            s.bass(t + 1.5 * beat, 2.4 * beat, 41 + key, 1.2); s.put("drum", t + 1.5 * beat, CRASH, 1.); s.zap(t + 1.5 * beat, 2400, 40, 2.4 * beat, 1.2)
        else:
            s.put("drum", t, CRASH, 1.)
            for i in range(n // 4):
                u = t + i * 4 * beat; inside = [(c["time"] - u) / beat * 4 for c in cues if "noteId" in c and u - .01 <= c["time"] < u + 4 * beat - .01]
                space_bar(s, u, beat, i, n // 4, lv, key, any(abs(x - round(x)) > .05 for x in inside))
    moves = [c for c in cues if "noteId" in c]; hold = None
    melody(s, cues, SLINE if len(keys) == 4 else [[80, 84, 80, 82]], lambda L, i: CS[SPROG[min(3, L)][i % 4]][1] if len(keys) == 4 else CS[["Fm", "Fm", "Db", "Eb"][i % 4]][1], lambda L: keys[L])
    for c in moves:  # every move has its own sound in the song
        t, kind = c["time"], c["kind"]; key = keys[c["level"]]
        if kind == "n": s.tom(t, 420, .8); s.put("drum", t, HAT, .9)
        elif kind == "s": hold = t; s.zap(t, 200, 500, .15, 1.)
        elif kind == "d": s.pluck(t, 96 + key, .9); s.put("drum", t, CLAP, .8)
        else: s.put("drum", t, CLAP, .8)
        if kind == "e":
            n = int((t - hold) * SR); x = np.arange(n) / n
            s.put("fx", hold, np.tanh(2 * np.sin(2 * np.pi * np.cumsum(170 * 2 ** (x * 2.4)) / SR)) * (.25 + .75 * x) * (1 - .5 * np.sin(2 * np.pi * np.cumsum(5 + 14 * x) / SR)) * np.clip((1 - x) * 30, 0, 1), .07)
            s.put("drum", t, CRASH, .55); s.kick(t)
    s.echo(beat)
    return s.master()[:, :int((end + 1.4) * SR)]

# ---- song 3: chill. Swung lo-fi, seventh chords, no pumping, everything soft
CL = {"FM7": (41, [57, 60, 64, 69]), "Em7": (40, [55, 59, 62, 67]), "Dm7": (38, [53, 57, 60, 65]), "CM7": (36, [55, 59, 64, 67]), "Am7": (45, [55, 60, 64, 67]), "G7": (43, [53, 59, 62, 65])}
CPROG = [["FM7", "Em7", "Dm7", "CM7"], ["FM7", "Em7", "Am7", "CM7", "FM7", "G7", "Em7", "Am7"], ["Dm7", "G7", "CM7", "Am7", "FM7", "Em7", "Dm7", "G7"], ["FM7", "Em7", "Dm7", "CM7", "CM7"]]
CLINE = [[76, 74, 72, 76], [76, 79, 76, 79, 81, 77, 79, 79], [77, 74, 79, 76, 81, 79, 77, 74], [81, 79, 77, 83]]

class Chill(Song):
    def ep(self, t, d, notes, g=1.):
        """A soft electric piano, strummed by a few milliseconds."""
        n = int((d + .5) * SR); x = np.arange(n) / SR
        for k, m in enumerate(notes):
            f = hz(m); y = np.sin(2 * np.pi * f * x + (.9 * np.exp(-x * 5) + .25) * np.sin(2 * np.pi * f * x)) + .12 * np.sin(2 * np.pi * f * 4 * x) * np.exp(-x * 14)
            y *= np.minimum(1, x / .006) * np.exp(-x * 1.5) * np.clip((d + .5 - x) / .45, 0, 1); pan = .35 * np.sin(2 * np.pi * 3.1 * x + k)
            i = int((t + k * .009) * SR)
            for c, sgn in ((0, -1), (1, 1)):
                z = (y * (1 + sgn * pan))[:self.n - i]; self.bus["chord"][c, i:i + len(z)] += z * .145 * g
    def sing(self, t, d, m, g=1., glide=None):
        """Melody: a breathy whistle over a vibraphone strike."""
        n = int((d + .28) * SR); x = np.arange(n) / SR; f = np.full(n, hz(m))
        if glide: f = hz(glide + (m - glide) * np.clip(x / d, 0, 1) ** 1.3)
        f = f * (1 + .005 * np.sin(2 * np.pi * 4.6 * x) * np.clip((x - .2) * 4, 0, 1)); ph = 2 * np.pi * np.cumsum(f) / SR
        y = (np.sin(ph) + .22 * np.sin(2 * ph) + .06 * np.sin(3 * ph)) * np.minimum(1, x / .012) * (.6 + .4 * np.exp(-x * 4))
        y += (.8 * np.sin(ph) + .35 * np.sin(4 * ph)) * np.exp(-x * 7) * np.minimum(1, x / .002)
        self.put("tune", t, y * np.clip((n / SR - x) / .26, 0, 1), .26 * g)
    def soft(self, t, kind, g=1.):
        n = int(.3 * SR); x = np.arange(n) / SR
        if kind == "kick": y = np.sin(2 * np.pi * (50 * x + 2.2 * (1 - np.exp(-x * 38)))) * np.exp(-x * 11)
        elif kind == "snare": y = filt(rng.normal(size=n), "bandpass", [500, 4200]) * np.exp(-x * 19) * .5 + np.sin(2 * np.pi * 190 * x) * np.exp(-x * 30) * .4
        else: y = filt(rng.normal(size=n), "bandpass", [5200, 11000]) * np.exp(-x * (60 if kind == "hat" else 16)) * .45
        self.put("drum", t, y, g * (1.1 if kind == "kick" else 2.3))
    def low(self, t, d, m, g=1.):
        n = int(d * SR); x = np.arange(n) / SR
        self.put("bass", t, np.tanh(1.3 * (np.sin(2 * np.pi * hz(m) * x) + .35 * np.sin(4 * np.pi * hz(m) * x) * np.exp(-x * 5))) * env(n, .008, .3, .7, .06), .42 * g)

def chill(sections, cues, key=1):
    beat = 60 / sections[0]["bpm"]; end = sections[-1]["start"] + sections[-1]["beats"] * beat; s = Chill(end); sw = 2 / 3
    def comp(t, name, g=1.):
        root, notes = CL[name]; notes = [m + key for m in notes]
        s.ep(t, 1.6 * beat, notes, g); s.ep(t + (1 + sw) * beat, 1.9 * beat, notes[1:], .7 * g); return root + key
    def groove(t, name, full, last):
        root = comp(t, name); s.low(t, 1.4 * beat, root); s.low(t + (1 + sw) * beat, beat * .9, root + 7, .7); s.low(t + (2 + sw) * beat, beat * .9, root + (12 if root < 42 else 0), .75)
        for b in (0, 1 + sw, 2) if full else (0, 2): s.soft(t + b * beat, "kick", .95 if b in (0, 2) else .55)
        for b in (1, 3): s.soft(t + b * beat, "snare", .62)
        for b in range(4): s.soft(t + b * beat, "hat", .32); s.soft(t + (b + sw) * beat, "hat" if b < 3 or not last else "open", .2)
        if last: s.soft(t + (3 + sw) * beat, "snare", .25)
    count = {}
    for sec in sections:
        t = sec["start"]; n = sec["beats"]; L = min(3, sec["level"])
        if sec["kind"] == "stage":
            for i in range(n // 4):
                p = CPROG[L]; groove(t + i * 4 * beat, p[i % len(p)], L > 0, i % 4 == 3)
                if L >= 2:
                    ch = CL[p[i % len(p)]][1]
                    for k in range(4): s.pluck(t + (i * 4 + k + sw) * beat, ch[(k * 2 + 1) % 4] + key + 24, .35, .6 * (-1) ** k)
        elif sec["kind"] == "outro":
            comp(t, "CM7", 1.1); s.low(t, 3.5 * beat, 36 + key); s.soft(t, "kick", .8); s.soft(t, "open", .5)
            if n > 4: s.ep(t + 4 * beat, 4 * beat, [m + key for m in (48, 55, 59, 64, 67, 74)], .9); s.low(t + 4 * beat, 3.5 * beat, 36 + key, .7)
            for k, m in enumerate((79, 83, 86, 88, 91, 95)): s.pluck(t + (.5 + k * .5) * beat, m + key, .8 - k * .08, .5 * (-1) ** k)
        else:  # intro / interlude: radio-quiet, no beat until the last bar
            for b in range(0, n, 4): comp(t + b * beat, ["FM7", "G7"][b // 4 % 2] if n > 4 else "G7", .9); s.low(t + b * beat, 3 * beat, [41, 43][b // 4 % 2] + key, .6)
            tune = [(0, 76), (sw, 79), (1, 81), (2, 79), (2 + sw, 76), (3, 72)] if n > 4 else []
            for a, m in tune: s.sing(t + a * beat, .45 * beat, m + key, .5)
            if n > 4 and sec["level"] >= 2:
                for k in range(14): s.pluck(t + (1 + k * .11) * beat, 100 - k * 2 + key, .5 * (1 - k / 18), -.8 + k * .12)   # a shooting star
            for b in range(n - 4, n): s.soft(t + b * beat, "hat", .4); s.soft(t + (b + sw) * beat, "hat", .2)
            for b in range(4):
                if sec["kind"] == "intro": s.pluck(t + (n - 4 + b) * beat, (79 if b < 3 else 91) + key, 1.4)
            s.soft(t + (n - 1) * beat, "snare", .4); s.soft(t + (n - 1 + sw) * beat, "snare", .3)
    melody(s, cues, CLINE, lambda L, i: CL[CPROG[L][i % len(CPROG[L])]][1], lambda L: key)
    for c in cues:
        if c["type"] == "chu": s.soft(c["time"], "snare", .55); s.pluck(c["time"], 88 + key, .9); s.pluck(c["time"], 95 + key, .5)
    # vinyl dust: sparse ticks and a breath of noise, far below the music
    dust = np.zeros(s.n); at = rng.integers(0, s.n, int(s.n / SR * 7)); dust[at] = rng.normal(size=len(at)); hiss = filt(rng.normal(size=s.n), "bandpass", [900, 6000]) * .012
    for c in (0, 1): s.bus["fx"][c] += filt(dust, "bandpass", [1200, 6000]) * .35 + hiss
    y = s.master(.74); return np.stack([filt(c, "low", 9500, 1) for c in y])[:, :int((end + 1.4) * SR)]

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
    js = 'const c=require("./src/chart.js");console.log(JSON.stringify(Object.keys(c.songs).map(k=>c.chart(k))))'
    data = {c["song"]["id"]: c for c in json.loads(subprocess.check_output(["node", "-e", js], cwd=ROOT))}
    args = lambda k: (data[k]["sections"], data[k]["cues"])
    save("game", play(*args("happy"), STYLE))
    save("practice", play(*args("practiceHappy"), [dict(prog=["F", "G"], line=[77, 79], key=0, energy=1), dict(prog=["F", "G", "C", "C"], line=[77, 83, 79, 84], key=0, energy=1)]))
    save("space", space(*args("space"), [0, 0, 0, 2]))
    save("practice2", space(*args("practiceSpace"), [0] * 6))
    save("chill", chill(*args("chill")))
    save("practice3", chill(*args("practiceChill")))
    y, L = title(); save("title", y); print("title loop length", L)
