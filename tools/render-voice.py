"""Render the cue voices (src/voice.js).  pip install pyopenjtalk scipy numpy

ピピ星人「ハッピー！」「チュッ！」「おでこ！」「チャージ！」「ハイ！」 / ポポ星人「ヌイー！」「イ゛エ゛ッ！」
Voice: HTS Voice "Mei" (c) 2009-2013 Nagoya Institute of Technology, CC BY 3.0, pitch-shifted.
"""
import base64, io, json, wave
from pathlib import Path
import numpy as np, pyopenjtalk
from scipy.signal import butter, resample, resample_poly, sosfilt

SR = 48000
ROOT = Path(__file__).resolve().parents[1]

def say(text, speed, half, rate):
    """rate > 1 also moves the formants up: smaller mouth, more alien."""
    x, _ = pyopenjtalk.tts(text, speed=speed, half_tone=half)
    x = resample(x / np.abs(x).max(), int(len(x) / rate))
    env = np.convolve(np.abs(x), np.ones(400) / 400, "same")
    idx = np.where(env > .012)[0]
    x = x[max(0, idx[0] - 150):idx[-1] + 600]
    x[:100] *= np.linspace(0, 1, 100); x[-500:] *= np.linspace(1, 0, 500)
    return x / np.abs(x).max()

def mix(*parts):
    out = np.zeros(max(len(p) for p, _ in parts))
    for p, g in parts: out[:len(p)] += p * g
    return out

def polish(x, drive=1.8, air=.5):
    """Flatten the level and add presence, so it cuts through the song."""
    env = np.sqrt(np.convolve(x * x, np.ones(1400) / 1400, "same")) + .06
    x = x / env ** .55
    x = sosfilt(butter(2, 160, "high", fs=SR, output="sos"), x)
    x = x + air * sosfilt(butter(1, 2500, "high", fs=SR, output="sos"), x)
    x = np.tanh(x / np.abs(x).max() * drive)
    return x / np.abs(x).max()

def smack():
    """A tiny lip pop placed on the attack of チュッ."""
    t = np.arange(int(.05 * SR)) / SR
    return np.sin(2 * np.pi * (900 * t + 16000 * t * t)) * np.exp(-t * 90) * np.minimum(1, t * 900)

def strangle(x):
    """イ゛エ゛ッ: a sagging pitch plus a rough, gargling throat."""
    n = len(x); warp = np.cumsum(np.linspace(1, .93, n)); y = np.interp(warp[warp < n], np.arange(n), x)
    t = np.arange(len(y)) / SR; rough = .5 + .5 * np.tanh(4 * np.sin(2 * np.pi * (45 * t)))
    return y * (.4 + .6 * rough)

def join(a, b, x=.03):
    n = int(x * SR); f = np.linspace(0, 1, n)
    return np.concatenate([a[:-n], a[-n:] * (1 - f) + b[:n] * f, b[n:]])

def nui():
    """ヌ and イー are spoken separately: said in one go, the ヌ is too short to hear."""
    a = say("ヌー", .7, 0, 1.)[:int(.25 * SR)]; b = say("イー！", .7, 2, 1.)[int(.02 * SR):int(.27 * SR)].copy()
    b[-1500:] *= np.linspace(1, 0, 1500)
    return polish(join(a, b), 1.5, .3)

def voices():
    """Settings picked by checking many variants with a speech recogniser."""
    pipi = lambda text, speed, half=4, rate=1.1: polish(say(text, speed, half, rate), 1.6, .4)
    chu = mix((pipi("チュッ！", .6, 3), 1), (np.concatenate([np.zeros(500), smack()]), .22))
    return {
        "happy": pipi("ハッピー！", .75), "chu": chu / np.abs(chu).max(),
        "odeko": pipi("おでこ！", .95), "charge": pipi("チャージ！", 1.), "hai": pipi("ハイ！", 1.1),
        "nui": nui(),
        "ieh": polish(strangle(say("イエエッ！", .6, -3, .97)), 2.6, .4),
    }

if __name__ == "__main__":
    out, lead = {}, {}
    for name, x in voices().items():
        env = np.convolve(np.abs(x), np.ones(240) / 240, "same")
        lead[name] = round(float(np.argmax(env > env.max() * .5) / SR), 3)
        y = np.clip(resample_poly(x, 2, 3) * .93, -1, 1)
        buf = io.BytesIO()
        with wave.open(buf, "wb") as w:
            w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR * 2 // 3)
            w.writeframes((y * 32767).astype("<i2").tobytes())
        out[name] = base64.b64encode(buf.getvalue()).decode()
        print(name, "%.2fs" % (len(x) / SR), "lead", lead[name])
        if name == "happy":  # where ピー starts, so the game can put it exactly on the half beat
            quiet = np.where((env < env.max() * .04) & (np.arange(len(env)) > .1 * SR))[0]; gap = quiet[0]
            pi = gap + np.argmax(env[gap:] > env.max() * .12); split = [round(gap / SR, 3), round(float(pi / SR), 3)]
            print("  ハッ ends %.3f, ピー starts %.3f" % tuple(split))
    (ROOT / "src/voice.js").write_text(
        '// Voice: HTS Voice "Mei" (c) 2009-2013 Nagoya Institute of Technology, CC BY 3.0, modified. See tools/render-voice.py\n'
        "// VOICE_LEAD: seconds from the start of the clip to its audible attack.\n"
        "window.CUE_VOICES = " + json.dumps(out, separators=(",", ":")) + ";\nwindow.VOICE_LEAD = " + json.dumps(lead) + ";\nwindow.HAPPY_SPLIT = " + json.dumps(split) + ";\n")
