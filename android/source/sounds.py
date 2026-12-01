"""Makes the alarm ringtones as WAV files (same recipes as the web app's sounds).

Usage: python3 sounds.py <output folder>   (e.g. app/src/main/res/raw)
"""
import array
import math
import pathlib
import sys
import wave

RATE = 22050
out = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else "raw")
out.mkdir(parents=True, exist_ok=True)


def blank(seconds):
    return [0.0] * int(RATE * seconds)


def square(phase):
    return 1.0 if (phase % 1.0) < 0.5 else -1.0


def saw(phase):
    return 2.0 * (phase % 1.0) - 1.0


def env(i, n, attack=0.01, release=0.03):
    t, d = i / RATE, n / RATE
    a = min(1.0, t / attack) if attack else 1.0
    r = min(1.0, (d - t) / release) if release else 1.0
    return max(0.0, min(a, r))


def add_tone(buf, start, dur, freq, vol, shape="sine", decay=False, sweep=None):
    s0, n = int(start * RATE), int(dur * RATE)
    phase = 0.0
    for i in range(n):
        if s0 + i >= len(buf):
            break
        f = freq if sweep is None else sweep(i / n)
        phase += f / RATE
        v = math.sin(2 * math.pi * phase) if shape == "sine" else square(phase) if shape == "square" else saw(phase)
        g = math.exp(-6 * i / n) if decay else env(i, n)
        buf[s0 + i] += v * vol * g


def siren():
    b = blank(3.6)
    for k in range(3):
        add_tone(b, k * 1.2, 1.2, 0, .9, "saw", sweep=lambda x: 620 + 880 * (1 - abs(2 * x - 1)))
    return b


def beeps():
    b = blank(3.0)
    for k in range(3):
        for i in range(4):
            add_tone(b, k + i * .14, .09, 2050, .9, "square")
    return b


def bell():
    b = blank(3.2)
    t, n = 0.0, 0
    while t < 2.7:
        f = 1240 if n % 2 else 1180
        for m, v in ((1, .9), (2.76, .45), (5.4, .25)):
            add_tone(b, t, .5, f * m, v * .6, "sine", decay=True)
        t += .16
        n += 1
    return b


def buzzer():
    b = blank(3.0)
    for k in range(3):
        add_tone(b, k, .7, 140, .9, "square")
        add_tone(b, k, .7, 147, .7, "square")
    return b


def chirps():
    b = blank(3.0)
    for k in range(3):
        for i in range(3):
            add_tone(b, k + i * .16, .12, 0, .9, "sine", sweep=lambda x: 2000 * (1.9 ** x))
    return b


def grabby():
    b = blank(3.2)
    notes = [1047, 1319, 1568, 2093, 1568, 1319, 1568, 2093]
    for k in range(2):
        for i, f in enumerate(notes):
            add_tone(b, k * 1.6 + i * .2, .17, f, .7, "square")
    return b


def save(name, buf):
    peak = max(1e-9, max(abs(x) for x in buf))
    data = array.array("h", (int(max(-1.0, min(1.0, math.tanh(1.4 * x / peak))) * 30000) for x in buf))
    with wave.open(str(out / f"{name}.wav"), "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(RATE)
        w.writeframes(data.tobytes())
    print(f"{name}.wav  {len(buf) / RATE:.1f}s")


for name, fn in (("siren", siren), ("beeps", beeps), ("bell", bell), ("buzzer", buzzer), ("chirps", chirps), ("grabby", grabby)):
    save(name, fn())
