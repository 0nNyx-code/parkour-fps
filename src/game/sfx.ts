/**
 * Procedural WebAudio SFX — no audio files. Recipes (oscillator/noise
 * sweeps + envelopes) adapted from the shipped-code recipes collected in
 * docs/research/2026-12-12-upgrade-research.md. Context is created lazily
 * on the first user gesture; a compressor acts as the master limiter.
 */
export class Sfx {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private noiseBuf: AudioBuffer | null = null;
  private windGain: GainNode | null = null;
  private windFilter: BiquadFilterNode | null = null;
  private windBucket = -1;
  private lastPlayAt = new Map<string, number>();
  private pickupCombo = 0;
  private pickupLastAt = 0;
  volume = 0.9;
  muted = false;

  init(): void {
    if (this.ctx) {
      void this.ctx.resume();
      return;
    }
    const AC =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    const limiter = this.ctx.createDynamicsCompressor();
    limiter.threshold.value = -6;
    limiter.ratio.value = 8;
    limiter.attack.value = 0.003;
    limiter.release.value = 0.15;
    limiter.connect(this.ctx.destination);
    this.master = this.ctx.createGain();
    this.master.gain.value = this.muted ? 0 : this.volume;
    this.master.connect(limiter);

    const len = this.ctx.sampleRate * 2;
    this.noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    this.startWind();
  }

  setVolume(v: number): void {
    this.volume = v;
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(
        this.muted ? 0 : v,
        this.ctx.currentTime,
        0.03,
      );
    }
  }

  setMuted(m: boolean): void {
    this.muted = m;
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(m ? 0 : this.volume, this.ctx.currentTime, 0.03);
    }
  }

  private startWind(): void {
    if (!this.ctx || !this.master || !this.noiseBuf) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    src.loop = true;
    this.windFilter = this.ctx.createBiquadFilter();
    this.windFilter.type = 'bandpass';
    this.windFilter.frequency.value = 500;
    this.windFilter.Q.value = 0.9;
    this.windGain = this.ctx.createGain();
    this.windGain.gain.value = 0;
    src.connect(this.windFilter).connect(this.windGain).connect(this.master);
    src.start();
  }

  setWind(speed: number): void {
    if (!this.ctx || !this.windGain || !this.windFilter) return;
    // Throttle: only re-target audio params when the 0.5 m/s bucket changes.
    const bucket = Math.round(speed * 2);
    if (bucket === this.windBucket) return;
    this.windBucket = bucket;
    const t = this.ctx.currentTime;
    const s = Math.min(1, Math.max(0, (speed - 5) / 13));
    this.windGain.gain.setTargetAtTime(Math.pow(s, 1.5) * 0.16, t, 0.15);
    this.windFilter.frequency.setTargetAtTime(
      Math.min(1800, 400 + speed * 55),
      t,
      0.15,
    );
  }

  private minGap(key: string, gapSec: number): boolean {
    if (!this.ctx) return false;
    const now = this.ctx.currentTime;
    const last = this.lastPlayAt.get(key) ?? -Infinity;
    if (now - last < gapSec) return true;
    this.lastPlayAt.set(key, now);
    return false;
  }

  private tone(opts: {
    type?: OscillatorType;
    f0: number;
    f1?: number;
    dur: number;
    gain: number;
    at?: number;
    lp?: number;
  }): void {
    if (!this.ctx || !this.master) return;
    const ctx = this.ctx;
    const t0 = ctx.currentTime + (opts.at ?? 0);
    const osc = ctx.createOscillator();
    osc.type = opts.type ?? 'sine';
    osc.frequency.setValueAtTime(Math.max(1, opts.f0), t0);
    if (opts.f1) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(1, opts.f1), t0 + opts.dur);
    }
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, opts.gain), t0 + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + opts.dur);
    if (opts.lp) {
      const f = ctx.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.value = opts.lp;
      osc.connect(f).connect(g).connect(this.master);
    } else {
      osc.connect(g).connect(this.master);
    }
    osc.start(t0);
    osc.stop(t0 + opts.dur + 0.05);
  }

  private noise(opts: {
    dur: number;
    gain: number;
    at?: number;
    type?: BiquadFilterType;
    f0: number;
    f1?: number;
    q?: number;
  }): void {
    if (!this.ctx || !this.master || !this.noiseBuf) return;
    const ctx = this.ctx;
    const t0 = ctx.currentTime + (opts.at ?? 0);
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    src.playbackRate.value = 0.9 + Math.random() * 0.2;
    const f = ctx.createBiquadFilter();
    f.type = opts.type ?? 'lowpass';
    f.Q.value = opts.q ?? 0.9;
    f.frequency.setValueAtTime(opts.f0, t0);
    if (opts.f1) {
      f.frequency.exponentialRampToValueAtTime(Math.max(10, opts.f1), t0 + opts.dur);
    }
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, opts.gain), t0 + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + opts.dur);
    src.connect(f).connect(g).connect(this.master);
    src.start(t0, Math.random() * 1.5);
    src.stop(t0 + opts.dur + 0.05);
  }

  uiClick(): void {
    this.tone({ type: 'square', f0: 660, dur: 0.06, gain: 0.05 });
  }

  jump(): void {
    if (this.minGap('jump', 0.05)) return;
    const j = 0.97 + Math.random() * 0.06;
    this.tone({ type: 'triangle', f0: 380 * j, f1: 720 * j, dur: 0.15, gain: 0.18, lp: 3200 });
    this.tone({ f0: 760 * j, f1: 1040 * j, dur: 0.09, gain: 0.06 });
  }

  doubleJump(): void {
    if (this.minGap('djump', 0.05)) return;
    const j = 0.97 + Math.random() * 0.06;
    this.tone({ type: 'triangle', f0: 560 * j, f1: 1180 * j, dur: 0.2, gain: 0.17, lp: 4200 });
    this.tone({ f0: 1180 * j, f1: 880 * j, dur: 0.14, gain: 0.07, at: 0.1 });
    this.noise({ dur: 0.18, gain: 0.04, type: 'bandpass', f0: 900, f1: 3800, q: 1.2 });
  }

  land(impact: number): void {
    if (this.minGap('land', 0.08)) return;
    const k = Math.min(1, Math.max(0.15, impact));
    this.noise({ dur: 0.12, gain: 0.1 * (0.7 + 0.5 * k), f0: 1100, f1: 320 });
    this.tone({ f0: 210, f1: 105, dur: 0.12, gain: 0.13 * k });
  }

  footstep(surface = ''): void {
    if (this.minGap('step', 0.09)) return;
    let f0 = 700 + Math.random() * 500;
    let gain = 0.05;
    let dur = 0.035;
    if (surface.startsWith('mover_')) {
      f0 = 1500 + Math.random() * 300;
      gain = 0.045;
      dur = 0.05;
    } else if (surface.startsWith('crumble_')) {
      f0 = 380 + Math.random() * 200;
      gain = 0.06;
      dur = 0.07;
    } else if (surface.startsWith('wall_')) {
      f0 = 900 + Math.random() * 300;
      gain = 0.04;
    }
    this.noise({ dur, gain, type: 'bandpass', f0, q: 1.0 });
  }

  checkpoint(): void {
    this.tone({ f0: 880, dur: 0.34, gain: 0.12 });
    this.tone({ f0: 1318, dur: 0.42, gain: 0.12, at: 0.09 });
    this.tone({ f0: 2636, dur: 0.2, gain: 0.035, at: 0.09 });
    this.noise({ dur: 0.25, gain: 0.02, type: 'highpass', f0: 6000 });
  }

  pickup(): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    if (now - this.pickupLastAt > 1.6) this.pickupCombo = 0;
    this.pickupLastAt = now;
    const steps = [0, 2, 4, 7, 9];
    const semi = steps[this.pickupCombo % steps.length] + 12 * Math.floor(this.pickupCombo / steps.length);
    this.pickupCombo = Math.min(this.pickupCombo + 1, 10);
    const freq = 1046 * Math.pow(2, Math.min(24, semi) / 12);
    this.tone({ f0: freq, dur: 0.2, gain: 0.14 });
    this.tone({ f0: freq * 2, dur: 0.1, gain: 0.045 });
  }

  jumpPad(): void {
    this.noise({ dur: 0.3, gain: 0.12, type: 'bandpass', f0: 400, f1: 3000, q: 1.1 });
    this.tone({ f0: 280, f1: 880, dur: 0.26, gain: 0.09, type: 'triangle' });
  }

  boost(): void {
    this.noise({ dur: 0.35, gain: 0.11, type: 'bandpass', f0: 350, f1: 2400, q: 1.3 });
    this.tone({ type: 'sawtooth', f0: 170, f1: 520, dur: 0.3, gain: 0.045, lp: 2000 });
  }

  hit(): void {
    this.tone({ f0: 170, f1: 58, dur: 0.2, gain: 0.24 });
    this.noise({ dur: 0.16, gain: 0.18, f0: 800, f1: 240 });
  }

  finish(): void {
    const notes = [587.33, 659.25, 783.99, 1046.5];
    notes.forEach((f, i) => {
      this.tone({ type: 'triangle', f0: f, dur: 0.55, gain: 0.12, at: i * 0.11 });
    });
    this.tone({ f0: 2093, dur: 0.5, gain: 0.05, at: 0.44 });
  }
}
