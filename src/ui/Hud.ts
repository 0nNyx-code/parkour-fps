export function formatTime(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec - m * 60;
  return `${m}:${s.toFixed(1).padStart(4, '0')}`;
}

const CHECKPOINT_LABELS: Record<string, string> = {
  cp_0: 'Start',
  cp_1: 'Checkpoint 1',
  cp_2: 'Checkpoint 2',
  cp_3: 'Checkpoint 3',
  cp_4: 'Checkpoint 4',
  cp_wall: 'Wall-run',
  cp_summit: 'Summit',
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
  private pauseBtn = document.getElementById('btn-pause')!;
  private lastState = '';
  private msgTimer: number | undefined;

  onPauseClick(handler: () => void): void {
    this.pauseBtn.addEventListener('click', handler);
  }

  setTime(sec: number): void {
    this.timeEl.textContent = formatTime(sec);
  }

  setLevel(text: string): void {
    this.levelEl.textContent = text;
  }

  setGems(collected: number, total: number): void {
    this.gemsEl.textContent = `💎 ${collected}/${total}`;
  }

  setSpeed(v: number): void {
    this.speedEl.textContent = `${v.toFixed(1)} m/s`;
    const pct = Math.min(100, Math.max(0, (v / 16) * 100));
    this.speedFill.style.width = `${pct.toFixed(1)}%`;
  }

  setState(label: string): void {
    if (label === this.lastState) return;
    this.lastState = label;
    this.stateEl.textContent = label;
    this.stateEl.style.opacity = label ? '1' : '0';
  }

  setCheckpoint(name: string): void {
    const label = CHECKPOINT_LABELS[name] ?? name;
    this.cpEl.textContent = `Checkpoint: ${label}`;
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
