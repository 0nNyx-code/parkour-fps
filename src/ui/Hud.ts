/**
 * Hud.ts — pembaruan DOM HUD saat bermain (waktu, level, checkpoint, orb,
 * momentum/speedbar, jarak finish, pesan). Ditulis hemat: hanya berubah saat
 * nilai terkuantisasi berubah.
 */
export function formatTime(sec: number): string {
  const safe = Math.max(0, sec);
  const totalCs = Math.round(safe * 100);
  const m = Math.floor(totalCs / 6000);
  const rem = totalCs - m * 6000;
  const s = Math.floor(rem / 100);
  const cs = rem % 100;
  return `${m}:${String(s).padStart(2, '0')}.${String(cs).padStart(2, '0')}`;
}

const CHECKPOINT_LABELS: Record<string, string> = {
  cp_0: 'Start',
  cp_1: 'Checkpoint 1',
  cp_2: 'Checkpoint 2',
  cp_3: 'Checkpoint 3',
  cp_4: 'Checkpoint 4',
  cp_wall: 'Wall-run',
  cp_summit: 'Summit',
  cp_ledge: 'Ledge',
  cp_wallland: 'Wall-run 1',
  cp_tower1: 'Tower',
  cp_0b: 'Shaft',
  cp_2b: 'High Ledge',
  cp_runway: 'Runway',
  cp_f3: 'Feri',
  cp_plat_a: 'Platform',
  cp_teach: 'Wall-run',
  cp_mid: 'Spiral',
  cp_top: 'Puncak',
};

export class Hud {
  private timeEl = document.getElementById('hud-time')!;
  private levelEl = document.getElementById('hud-level')!;
  private cpEl = document.getElementById('hud-cp')!;
  private gemsEl = document.getElementById('hud-gems')!;
  private msgEl = document.getElementById('hud-msg')!;
  private stateEl = document.getElementById('hud-state')!;
  private speedEl = document.getElementById('hud-speed')!;
  private speedFill = document.getElementById('hud-speedbar-fill')!;
  private momentumEl = document.getElementById('hud-momentum');
  private flowEl = document.getElementById('hud-flow');
  private distEl = document.getElementById('hud-dist');
  private pauseBtn = document.getElementById('btn-pause')!;
  private lastState = '';
  private msgTimer: number | undefined;
  private lastMomentumKey = '';
  private lastTimeStr = '';
  private lastDistInt = -1;

  onPauseClick(handler: () => void): void {
    this.pauseBtn.addEventListener('click', handler);
  }

  setTime(sec: number): void {
    const t = formatTime(sec);
    if (t !== this.lastTimeStr) {
      this.lastTimeStr = t;
      this.timeEl.textContent = t;
    }
  }

  setLevel(text: string): void {
    this.levelEl.textContent = text;
  }

  /** Jarak ke finish (m). Opsional: elemen tetap sembunyi sampai dipanggil. */
  setDistance(meters: number): void {
    if (!this.distEl) return;
    const m = Math.round(Math.max(0, meters));
    if (m === this.lastDistInt && !this.distEl.hidden) return;
    this.lastDistInt = m;
    this.distEl.hidden = false;
    this.distEl.textContent = `◆ ${m} m`;
  }

  setGems(collected: number, total: number): void {
    this.gemsEl.textContent = `○ ${collected}/${total}`;
  }

  /**
   * Speedbar momentum: m01 = fraksi 0..1, flow = tier atas saja,
   * speedMs dipakai untuk label angka + sembunyi saat diam.
   */
  setMomentum(m01: number, flow: boolean, speedMs: number): void {
    const clamped = Math.min(1, Math.max(0, Number.isFinite(m01) ? m01 : 0));
    const idle = speedMs < 0.4;
    const showFlow = flow && !idle;
    // Quantize BEFORE formatting so unchanged buckets cost no DOM writes.
    const q = Math.round(clamped * 20) / 20;
    const qs = Math.round(speedMs * 2) / 2;
    const key = `${q}|${qs}|${showFlow ? 1 : 0}|${idle ? 1 : 0}`;
    if (key === this.lastMomentumKey) return;
    this.lastMomentumKey = key;
    this.speedFill.style.transform = `scaleX(${q})`;
    this.speedEl.textContent = `${qs.toFixed(1)} m/s`;
    if (this.momentumEl) {
      this.momentumEl.classList.toggle('is-idle', idle);
      this.momentumEl.classList.toggle('is-flow', showFlow);
    }
    if (this.flowEl) this.flowEl.hidden = !showFlow;
  }

  setState(label: string): void {
    if (label === this.lastState) return;
    this.lastState = label;
    this.stateEl.textContent = label;
    this.stateEl.style.opacity = label ? '1' : '0';
  }

  setCheckpoint(name: string): void {
    const label = CHECKPOINT_LABELS[name] ?? 'Checkpoint';
    this.cpEl.textContent = `◆ ${label}`;
  }

  showMessage(text: string, ms = 2200): void {
    this.msgEl.textContent = text;
    this.msgEl.classList.add('show');
    window.clearTimeout(this.msgTimer);
    this.msgTimer = window.setTimeout(() => {
      this.msgEl.classList.remove('show');
    }, ms);
  }
}
