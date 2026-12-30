"""Regenerate embedded alien cue voice from a locally installed Flite TTS.

Requires Linux's libflite and libflite_cmu_us_slt shared libraries, plus NumPy.
Run from any directory: python tools/render-voice.py
The game does not depend on these developer tools at runtime.
"""
import base64
import ctypes as C
import io
import json
from pathlib import Path
import tempfile
import wave
import numpy as np

root = Path(__file__).resolve().parents[1]
flite = C.CDLL("libflite.so.1", mode=C.RTLD_GLOBAL)
flite.flite_init()
model = C.CDLL("libflite_cmu_us_slt.so.1", mode=C.RTLD_GLOBAL)
model.register_cmu_us_slt.argtypes = [C.c_char_p]
model.register_cmu_us_slt.restype = C.c_void_p
voice = model.register_cmu_us_slt(None)
flite.flite_text_to_speech.argtypes = [C.c_char_p, C.c_void_p, C.c_char_p]
flite.flite_text_to_speech.restype = C.c_float
samples = {}
with tempfile.TemporaryDirectory() as tmp:
    for name, phrase, pitch in [("happy", "Happy!", 1.55), ("chu", "Choo!", 1.6)]:
        p = Path(tmp) / (name + ".wav")
        flite.flite_text_to_speech(phrase.encode(), voice, str(p).encode())
        with wave.open(str(p), "rb") as w:
            a = np.frombuffer(w.readframes(w.getnframes()), dtype=np.int16)
            sr = w.getframerate()
        env = np.convolve(np.abs(a.astype(float)), np.ones(80)/80, mode="same")
        idx = np.where(env > max(env)*0.025)[0]
        a = a[max(0,idx[0]-90):min(len(a),idx[-1]+130)]
        z = a.astype(float)
        z[:45] *= np.linspace(0,1,45)
        z[-85:] *= np.linspace(1,0,85)
        z = z/max(abs(z))*24000
        output = io.BytesIO()
        with wave.open(output,"wb") as w:
            w.setnchannels(1)
            w.setsampwidth(2)
            w.setframerate(int(sr*pitch))
            w.writeframes(z.astype(np.int16).tobytes())
        samples[name] = base64.b64encode(output.getvalue()).decode()
(root/"src"/"voice.js").write_text("// Offline, pitch-shifted synthetic cue voices. No remote audio requests.\nwindow.CUE_VOICES = "+json.dumps(samples,separators=(",",":"))+";\n")
