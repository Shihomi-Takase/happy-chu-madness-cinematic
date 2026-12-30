"""Render the cue voices (src/voice.js).  pip install pyopenjtalk scipy numpy

ピピ星人「ハッピー！」「チュッ！」 / ポポ星人「すき」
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

def voices():
    """Settings picked by checking many variants with a speech recogniser."""
    happy = polish(say("ハッピー！", .75, 4, 1.1), 1.6, .4)
    chu = polish(say("チュッ！", .6, 3, 1.1), 1.6, .4)
    chu = mix((chu, 1), (np.concatenate([np.zeros(500), smack()]), .22))
    return {"happy": happy, "chu": chu / np.abs(chu).max(), "suki": polish(say("すき。", .95, -3, .97), 1.4, .3)}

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
    (ROOT / "src/voice.js").write_text(
        '// Voice: HTS Voice "Mei" (c) 2009-2013 Nagoya Institute of Technology, CC BY 3.0, modified. See tools/render-voice.py\n'
        "// VOICE_LEAD: seconds from the start of the clip to its audible attack.\n"
        "window.CUE_VOICES = " + json.dumps(out, separators=(",", ":")) + ";\nwindow.VOICE_LEAD = " + json.dumps(lead) + ";\n")
