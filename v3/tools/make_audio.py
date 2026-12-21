#!/usr/bin/env python3
"""PARKOUR//ZERO v3 — procedural audio: synthesizes all SFX + two music loops.
Pure numpy synthesis -> WAV -> OGG (via ffmpeg). Run from v3/:  python3 tools/make_audio.py
"""
import numpy as np, wave, subprocess, os, math, sys

SR = 44100
OUT = "assets/audio"
TMP = "build/audio_tmp"
os.makedirs(OUT, exist_ok=True)
os.makedirs(TMP, exist_ok=True)
rng = np.random.default_rng(7)


def t_axis(dur):
    return np.arange(int(dur * SR)) / SR


def env_adsr(n, a=0.01, d=0.1, s=0.6, r=0.2, sr=SR):
    a_n, d_n, r_n = int(a * sr), int(d * sr), int(r * sr)
    s_n = max(0, n - a_n - d_n - r_n)
    e = np.concatenate([
        np.linspace(0, 1, max(a_n, 1)) if a_n > 0 else np.array([]),
        np.linspace(1, s, max(d_n, 1)) if d_n > 0 else np.array([]),
        np.full(s_n, s),
        np.linspace(s, 0, max(r_n, 1)) if r_n > 0 else np.array([]),
    ])
    if len(e) < n: e = np.pad(e, (0, n - len(e)))
    return e[:n]


def exp_env(n, decay=6.0, sr=SR):
    return np.exp(-np.linspace(0, decay, n))


def sine(f, n, ph=0.0):
    t = np.arange(n) / SR
    if np.isscalar(f): return np.sin(2 * np.pi * f * t + ph)
    return np.sin(2 * np.pi * np.cumsum(f) / SR + ph)


def saw(f, n, ph=0.0, harm=12):
    t = np.arange(n) / SR
    x = np.zeros(n)
    if np.isscalar(f):
        for k in range(1, harm + 1):
            x += np.sin(2 * np.pi * f * k * t + ph * k) / k
    else:
        phs = 2 * np.pi * np.cumsum(f) / SR + ph
        for k in range(1, harm + 1):
            x += np.sin(phs * k) / k
    return x * (2 / np.pi)


def square(f, n, duty=0.5, harm=16):
    t = np.arange(n) / SR
    x = np.zeros(n)
    for k in range(1, harm + 1, 2):
        x += np.sin(2 * np.pi * f * k * t) / k
        if duty != 0.5:
            pass
    return x * (4 / np.pi)


def tri(f, n):
    t = np.arange(n) / SR
    x = np.zeros(n)
    for k in range(1, 12, 2):
        sgn = 1 if ((k - 1) // 2) % 2 == 0 else -1
        x += sgn * np.sin(2 * np.pi * f * k * t) / (k * k)
    return x * (8 / np.pi ** 2)


def noise(n):
    return rng.standard_normal(n)


def lp_fft(x, cutoff, sr=SR):
    """static one-pole-ish lowpass via FFT (zero-phase, gentle)"""
    n = len(x)
    X = np.fft.rfft(x)
    freqs = np.fft.rfftfreq(n, 1 / sr)
    H = 1.0 / (1.0 + (freqs / cutoff) ** 2)
    return np.fft.irfft(X * H, n)


def hp_fft(x, cutoff, sr=SR):
    n = len(x)
    X = np.fft.rfft(x)
    freqs = np.fft.rfftfreq(n, 1 / sr)
    H = 1.0 - 1.0 / (1.0 + (freqs / cutoff) ** 2)
    return np.fft.irfft(X * H, n)


def bp_fft(x, lo, hi, sr=SR):
    n = len(x)
    X = np.fft.rfft(x)
    f = np.fft.rfftfreq(n, 1 / sr)
    H = (1.0 / (1.0 + (f / hi) ** 2)) * (1.0 - 1.0 / (1.0 + (f / max(lo, 1.0)) ** 2))
    return np.fft.irfft(X * H, n)


def mix(dst, src, at=0.0, gain=1.0):
    i = int(at * SR)
    if i >= len(dst): return dst
    m = min(len(src), len(dst) - i)
    dst[i:i + m] += src[:m] * gain
    return dst


def reverb(x, decay=1.6, wet=0.22, seed=3):
    r = np.random.default_rng(seed)
    ir_n = int(decay * SR)
    ir = r.standard_normal(ir_n) * np.exp(-np.linspace(0, 7, ir_n))
    ir[: int(0.012 * SR)] = 0
    ir = lp_fft(ir, 5200)
    ir /= np.sqrt(np.sum(ir ** 2)) + 1e-9
    n = len(x) + ir_n
    X = np.fft.rfft(x, n); I = np.fft.rfft(ir, n)
    y = np.fft.irfft(X * I, n)[: len(x)]
    return x * (1 - wet) + y * wet * 2.2


def echo(x, delay, fb=0.35, mixv=0.3, reps=4):
    out = np.copy(x)
    d = int(delay * SR)
    for k in range(1, reps + 1):
        g = mixv * (fb ** (k - 1))
        if d * k < len(out):
            out[d * k:] += x[: len(x) - d * k] * g
    return out


def soft_clip(x, drive=1.0):
    return np.tanh(x * drive) / np.tanh(drive) if drive > 0 else x


def norm(x, peak=0.92):
    m = np.max(np.abs(x)) + 1e-9
    return x / m * peak


def write_wav(path, x, sr=SR):
    x = np.clip(x, -1, 1)
    d = (x * 32767).astype(np.int16)
    with wave.open(path, "wb") as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(sr)
        w.writeframes(d.tobytes())


def finish(name, x, peak=0.9, ogg_q="4"):
    x = norm(x, peak)
    wav = os.path.join(TMP, name + ".wav")
    ogg = os.path.join(OUT, name + ".ogg")
    write_wav(wav, x)
    subprocess.run(["ffmpeg", "-y", "-v", "error", "-i", wav, "-c:a", "libvorbis", "-q:a", ogg_q, ogg], check=True)
    print("  ", name, "%.2fs" % (len(x) / SR))


def midi(m):
    return 440.0 * 2 ** ((m - 69) / 12.0)


# ============================================================ SFX
def sfx_ui_move():
    n = int(0.07 * SR); t = np.arange(n) / SR
    f = 900 + 500 * (t / t[-1])
    x = sine(f, n) * exp_env(n, 7) * 0.5 + noise(n) * exp_env(n, 30) * 0.08
    return lp_fft(x, 6000)


def sfx_ui_select():
    out = np.zeros(int(0.4 * SR))
    for i, m in enumerate([76, 83, 88]):
        n = int(0.25 * SR)
        tone = (tri(midi(m), n) * 0.6 + sine(midi(m), n) * 0.4) * exp_env(n, 6)
        mix(out, tone, i * 0.055, 0.8)
    return reverb(out, 0.8, 0.18)


def sfx_ui_back():
    out = np.zeros(int(0.3 * SR))
    for i, m in enumerate([76, 69]):
        n = int(0.2 * SR)
        tone = (tri(midi(m), n) * 0.6 + sine(midi(m), n) * 0.3) * exp_env(n, 6)
        mix(out, tone, i * 0.06, 0.7)
    return out


def sfx_deny():
    n = int(0.18 * SR)
    return lp_fft(square(140, n) * exp_env(n, 4) * 0.6, 1400)


def sfx_jump():
    n = int(0.22 * SR); t = np.arange(n) / SR
    f = 260 + 600 * (t / t[-1]) ** 0.6
    x = sine(f, n) * exp_env(n, 5) * 0.5 + bp_fft(noise(n), 500, 3500, ) * (exp_env(n, 4) * 0.3) * (t / t[-1])
    return x


def sfx_djump():
    n = int(0.30 * SR); t = np.arange(n) / SR
    f = 480 + 1100 * (t / t[-1]) ** 0.5
    x = sine(f, n) * exp_env(n, 5) * 0.45 + sine(f * 1.5, n) * exp_env(n, 9) * 0.15 + bp_fft(noise(n), 1200, 6000) * exp_env(n, 6) * 0.25
    return x


def sfx_land():
    n = int(0.22 * SR)
    x = sine(95 + 40 * exp_env(n, 8), n) * exp_env(n, 7) * 0.9 + lp_fft(noise(n), 1200) * exp_env(n, 14) * 0.35
    return x


def sfx_hard():
    n = int(0.42 * SR)
    x = sine(70 + 50 * exp_env(n, 6), n) * exp_env(n, 5) * 1.0 + lp_fft(noise(n), 900) * exp_env(n, 9) * 0.6
    return x


def sfx_slide():
    n = int(0.45 * SR); t = np.arange(n) / SR
    nz = noise(n)
    f = np.linspace(2600, 700, n)
    # crude swept bandpass by mixing two filtered noise layers
    a = bp_fft(nz, 1500, 5000); b = bp_fft(nz, 500, 1600)
    k = np.clip(t / t[-1], 0, 1)
    x = (a * (1 - k * 0.8) + b * (k * 0.9)) * (np.sin(np.pi * np.clip(t / 0.45, 0, 1)) ** 0.8)
    return x * 0.8


def sfx_wall():
    n = int(0.32 * SR); t = np.arange(n) / SR
    x = bp_fft(noise(n), 700, 3200) * np.sin(np.pi * t / t[-1]) * 0.6 + sine(220, n) * exp_env(n, 5) * 0.2
    return x


def sfx_walljump():
    out = np.zeros(int(0.35 * SR))
    n = int(0.22 * SR)
    mix(out, sine(110, n) * exp_env(n, 8) * 0.8, 0, 1)
    n2 = int(0.3 * SR); t = np.arange(n2) / SR
    mix(out, (sine(300 + 900 * t / t[-1], n2) * 0.35 + bp_fft(noise(n2), 800, 5000) * 0.3) * exp_env(n2, 4), 0.02, 1)
    return out


def sfx_orbfx():
    out = np.zeros(int(0.55 * SR))
    for i, m in enumerate([84, 88, 91, 96]):
        n = int(0.35 * SR)
        tone = (sine(midi(m), n) * 0.6 + tri(midi(m), n) * 0.3) * exp_env(n, 7)
        mix(out, tone, i * 0.045, 0.55)
    return reverb(out, 0.9, 0.25)


def sfx_check():
    out = np.zeros(int(0.6 * SR))
    for i, m in enumerate([69, 76, 81]):
        n = int(0.5 * SR)
        tone = (sine(midi(m), n) * 0.5 + tri(midi(m), n) * 0.3) * exp_env(n, 5)
        mix(out, tone, i * 0.03, 0.5)
    return reverb(out, 1.1, 0.25)


def sfx_finish():
    out = np.zeros(int(1.2 * SR))
    seq = [72, 76, 79, 84, 88]
    for i, m in enumerate(seq):
        n = int(0.7 * SR)
        tone = (saw(midi(m), n, harm=6) * 0.35 + sine(midi(m), n) * 0.4) * env_adsr(n, 0.005, 0.15, 0.5, 0.4)
        mix(out, tone, i * 0.085, 0.5)
    n = int(1.0 * SR)
    mix(out, (saw(midi(72), n, harm=8) * 0.5 + saw(midi(79), n, harm=8) * 0.5) * env_adsr(n, 0.01, 0.2, 0.5, 0.6) * 0.35, 0.43, 1)
    return reverb(out, 1.3, 0.22)


def sfx_rank():
    out = np.zeros(int(1.6 * SR))
    n = int(1.3 * SR)
    chord = (saw(midi(60), n, harm=6) + saw(midi(64), n, harm=6) + saw(midi(67), n, harm=6) + saw(midi(72), n, harm=6)) * 0.22
    mix(out, lp_fft(chord, 3000) * env_adsr(n, 0.02, 0.4, 0.55, 0.6), 0, 1)
    for i, m in enumerate([84, 88, 91, 96, 100]):
        nn = int(0.4 * SR)
        mix(out, sine(midi(m), nn) * exp_env(nn, 7) * 0.3, 0.12 + i * 0.07, 1)
    return reverb(out, 1.6, 0.28)


def sfx_fall():
    n = int(0.55 * SR); t = np.arange(n) / SR
    f = 520 * np.exp(-2.2 * t / t[-1]) + 70
    x = (sine(f, n) * 0.6 + tri(f * 0.5, n) * 0.3) * env_adsr(n, 0.01, 0.2, 0.6, 0.2)
    return x


def sfx_boost():
    n = int(0.4 * SR); t = np.arange(n) / SR
    f = 180 + 1400 * (t / t[-1]) ** 1.3
    x = (saw(f, n, harm=8) * 0.35 + sine(f, n) * 0.3 + bp_fft(noise(n), 900, 6000) * 0.45) * env_adsr(n, 0.02, 0.1, 0.6, 0.18)
    return lp_fft(x, 5000)


def sfx_pad():
    n = int(0.4 * SR); t = np.arange(n) / SR
    f = 240 + 700 * (t / t[-1]) ** 0.45 + 18 * np.sin(2 * np.pi * 28 * t)
    x = (sine(f, n) * 0.6 + tri(f, n) * 0.3) * exp_env(n, 3.5)
    return x


def sfx_laser():
    n = int(0.3 * SR); t = np.arange(n) / SR
    f = 1800 * np.exp(-6 * t / t[-1]) + 160
    x = (square(f, n) * 0.35 + saw(f * 0.5, n, harm=6) * 0.25 + bp_fft(noise(n), 1500, 7000) * 0.3) * exp_env(n, 4)
    return lp_fft(x, 6500)


def sfx_mantle():
    n = int(0.3 * SR)
    x = sine(120 + 60 * exp_env(n, 10), n) * exp_env(n, 8) * 0.7 + bp_fft(noise(n), 300, 1800) * exp_env(n, 7) * 0.35
    return x


# ============================================================ MUSIC
def pad_chord(notes, dur, cutoff=1400, detune=0.006, gain=0.5, atk=0.6, rel=0.8):
    n = int(dur * SR)
    x = np.zeros(n)
    for m in notes:
        f = midi(m)
        x += saw(f * (1 + detune), n, harm=8, ph=0.3) + saw(f * (1 - detune), n, harm=8, ph=1.7)
    x = lp_fft(x, cutoff) * env_adsr(n, atk, 0.3, 0.85, rel)
    return x / max(1, len(notes)) * gain


def kick(dur=0.24, f0=120, f1=44, decay=9, gain=1.0):
    n = int(dur * SR); t = np.arange(n) / SR
    f = f1 + (f0 - f1) * np.exp(-t * 38)
    x = sine(f, n) * exp_env(n, decay) + noise(n) * exp_env(n, 60) * 0.12
    return lp_fft(x, 2500) * gain


def hat(dur=0.06, cutoff=7000, decay=30, gain=0.3):
    n = int(dur * SR)
    return hp_fft(noise(n), cutoff) * exp_env(n, decay) * gain


def snare(dur=0.22, gain=0.6):
    n = int(dur * SR)
    x = bp_fft(noise(n), 900, 5000) * exp_env(n, 9) * 0.8 + sine(190, n) * exp_env(n, 12) * 0.4
    return x * gain


def pluck(m, dur=0.35, gain=0.5, cutoff=3200, kind="tri"):
    n = int(dur * SR)
    f = midi(m)
    if kind == "tri": raw = tri(f, n) * 0.7 + sine(f, n) * 0.4
    elif kind == "saw": raw = saw(f, n, harm=8) * 0.6 + sine(f, n) * 0.3
    else: raw = square(f, n) * 0.4 + sine(f, n) * 0.4
    x = lp_fft(raw, cutoff) * exp_env(n, 5.5)
    return x * gain


def bass_note(m, dur=0.25, gain=0.8, cutoff=380, kind="saw"):
    n = int(dur * SR)
    f = midi(m)
    raw = (saw(f, n, harm=6) * 0.45 + sine(f, n) * 0.5 + tri(f, n) * 0.25) if kind == "saw" else (sine(f, n) * 0.9 + tri(f, n) * 0.2)
    return lp_fft(raw, cutoff) * env_adsr(n, 0.004, 0.08, 0.7, 0.06) * gain


def make_menu():
    bpm = 92.0
    beat = 60.0 / bpm
    bars = 18
    total = bars * 4 * beat
    out = np.zeros(int(total * SR) + SR)
    prog = [(45, [57, 60, 64, 67, 71]),  # Am9  (A2 root, A3 C4 E4 G4 B4)
            (41, [53, 57, 60, 64, 67]),  # Fmaj9
            (48, [55, 59, 60, 64, 67]),  # Cmaj7/9
            (43, [55, 59, 62, 64, 69])]  # G6/9
    for bar in range(bars):
        root, chord = prog[bar % 4]
        t0 = bar * 4 * beat
        # pad (bar + reverb tail)
        mix(out, pad_chord(chord, 4 * beat + 1.2, cutoff=1200, gain=0.42, atk=0.5, rel=1.0), t0, 1.0)
        # sub bass: beat 1 (long), beat 2.5, beat 4
        mix(out, bass_note(root, beat * 1.8, 0.55, 220, "sine"), t0, 1)
        mix(out, bass_note(root, beat * 0.8, 0.42, 220, "sine"), t0 + beat * 2.5, 1)
        mix(out, bass_note(root + 7, beat * 0.6, 0.3, 260, "sine"), t0 + beat * 3.5, 1)
        # arp 16ths from chord tones (up 2 octaves)
        pat = [0, 2, 1, 3, 2, 4, 3, 1, 0, 2, 1, 4, 2, 3, 4, 2]
        for i in range(16):
            if (bar % 4 == 0 and i < 2): continue
            m = chord[pat[i] % len(chord)] + 12
            g = 0.20 if i % 4 else 0.26
            mix(out, pluck(m, 0.42, g, 2400, "tri"), t0 + i * beat / 4, 1)
        # soft kick on 1 & 3
        mix(out, kick(0.28, 90, 44, 11, 0.55), t0, 1)
        mix(out, kick(0.28, 82, 44, 12, 0.45), t0 + beat * 2, 1)
        # hats on 8ths with swing-ish accents
        for i in range(8):
            mix(out, hat(0.05, 6500, 34, 0.16 if i % 2 else 0.10), t0 + i * beat / 2, 1)
        # rim on 3.75
        if bar % 2 == 1:
            n = int(0.08 * SR)
            mix(out, bp_fft(noise(n), 1200, 4200) * exp_env(n, 20) * 0.3, t0 + beat * 3.5, 1)
    # echo on a copy for the plucks region
    wet = echo(out, beat * 0.75, 0.42, 0.22, 5)
    out = out * 0.75 + wet * 0.35
    out = reverb(out, 2.2, 0.2, seed=11)
    # loop crossfade: fold the tail into the loop head
    N = int(total * SR)
    tail = out[N:]
    out = out[:N]
    out[: len(tail)] += tail[: N] * 0.9
    return soft_clip(out, 0.9)


def make_run():
    bpm = 128.0
    beat = 60.0 / bpm
    bars = 26
    total = bars * 4 * beat
    N = int(total * SR)
    out = np.zeros(N + SR)
    roots = [41, 41, 43, 43, 45, 45, 48, 48]  # F F G G A A C C (two bars each)
    chords = [[65, 68, 72, 75], [67, 71, 74, 79], [69, 72, 76, 79], [72, 76, 79, 84]]
    for bar in range(bars):
        t0 = bar * 4 * beat
        ri = (bar // 2) % 4
        root = roots[(bar // 2) % 8]
        ch = chords[ri]
        # kick 4 on the floor
        for b in range(4):
            mix(out, kick(0.26, 150, 46, 10, 0.95), t0 + b * beat, 1)
        # clap/snare on 2 & 4
        mix(out, snare(0.24, 0.55), t0 + beat, 1)
        mix(out, snare(0.24, 0.55), t0 + 3 * beat, 1)
        # hats: 16ths with accents, open hat on offbeat 8ths
        for i in range(16):
            g = 0.22 if i % 4 == 2 else 0.10
            mix(out, hat(0.045, 7500, 36, g), t0 + i * beat / 4, 1)
        for b in range(4):
            mix(out, hat(0.16, 6000, 14, 0.22), t0 + (b + 0.5) * beat, 1)
        # bass: driving 16ths with octave pops
        pat = [0, 0, 12, 0, 0, 12, 0, 7, 0, 0, 12, 0, 7, 12, 0, 0]
        for i in range(16):
            m = root + pat[i] - 12
            if i % 4 == 3: continue
            mix(out, bass_note(m, beat / 4 * 0.92, 0.62, 420, "saw"), t0 + i * beat / 4, 1)
        # chord stabs on offbeats (short saw)
        for b in (1.5, 2.5, 3.5):
            n = int(0.16 * SR)
            stab = sum(saw(midi(m + 12), n, harm=6) for m in ch) / len(ch)
            mix(out, lp_fft(stab, 2600) * exp_env(n, 9) * 0.30, t0 + b * beat, 1)
        # lead arp (16ths) with 2-bar phrase, only from bar 4
        if bar >= 4:
            seq = [0, 2, 1, 3, 2, 1, 3, 2, 0, 3, 2, 1, 3, 2, 1, 0]
            for i in range(16):
                if (bar % 8) >= 6 and i % 2 == 0: continue  # breathing gap
                m = ch[seq[i]] + 12
                mix(out, pluck(m, 0.28, 0.24, 3800, "saw"), t0 + i * beat / 4, 1)
    wet = echo(out, beat * 0.5, 0.3, 0.14, 3)
    out = out * 0.8 + wet * 0.3
    out = reverb(out, 1.4, 0.14, seed=23)
    tail = out[N:]
    out = out[:N]
    out[: len(tail)] += tail[:N] * 0.9
    return soft_clip(out, 1.3)


if __name__ == "__main__":
    print("SFX:")
    for name, fn in [("ui_move", sfx_ui_move), ("ui_select", sfx_ui_select), ("ui_back", sfx_ui_back), ("deny", sfx_deny),
                     ("jump", sfx_jump), ("djump", sfx_djump), ("land", sfx_land), ("hard", sfx_hard), ("slide", sfx_slide),
                     ("wall", sfx_wall), ("walljump", sfx_walljump), ("orb", sfx_orbfx), ("check", sfx_check), ("finish", sfx_finish),
                     ("rank", sfx_rank), ("fall", sfx_fall), ("boost", sfx_boost), ("pad", sfx_pad), ("laser", sfx_laser), ("mantle", sfx_mantle)]:
        finish(name, fn(), 0.85)
    print("MUSIC:")
    finish("music_menu", make_menu(), 0.82, "3")
    finish("music_run", make_run(), 0.86, "3")
    print("done")
