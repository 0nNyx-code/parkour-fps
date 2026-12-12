import { LEVELS, starsForTime } from '../game/levels';
import { formatTime } from './Hud';
import type { SaveData, Settings } from '../game/progress';
import { writeSave } from '../game/progress';

export type ScreenId =
  | 'menu'
  | 'levels'
  | 'settings'
  | 'help'
  | 'pause'
  | 'complete';

export interface ScreensCallbacks {
  onPlayLevel: (index: number) => void;
  onResume: () => void;
  onRestartLevel: () => void;
  onQuitToMenu: () => void;
  onSettings: (settings: Settings) => void;
  onResetProgress: () => void;
}

const SCREEN_ELEMENTS: Record<ScreenId, string> = {
  menu: 'screen-menu',
  levels: 'screen-levels',
  settings: 'screen-settings',
  help: 'screen-help',
  pause: 'screen-pause',
  complete: 'screen-complete',
};

function starsText(n: number): string {
  return '★'.repeat(n) + '☆'.repeat(3 - n);
}

/** All overlay screens: main menu, level select, settings, help, pause, complete. */
export class Screens {
  private save: SaveData;
  private cb: ScreensCallbacks;
  private settingsBack: ScreenId = 'menu';
  private resetArmedUntil = 0;
  private completeIndex = 0;

  constructor(save: SaveData, cb: ScreensCallbacks) {
    this.save = save;
    this.cb = cb;
    this.bind();
    this.syncSettingsControls();
    this.refreshMenu();
  }

  show(screen: ScreenId | null): void {
    for (const [id, elId] of Object.entries(SCREEN_ELEMENTS)) {
      const el = document.getElementById(elId);
      if (el) el.classList.toggle('active', screen === id);
    }
    if (screen === 'levels') this.renderLevelGrid();
    if (screen === 'settings') this.syncSettingsControls();
    if (screen === 'menu') this.refreshMenu();
  }

  refreshMenu(): void {
    const last = this.save.progress.lastLevel;
    const level = LEVELS[last] ?? LEVELS[0];
    const btn = document.getElementById('btn-play') as HTMLButtonElement;
    const finishedAll =
      this.save.progress.unlockedMax >= LEVELS.length - 1 &&
      this.save.progress.best[level.id] !== undefined &&
      last === LEVELS.length - 1;
    btn.textContent = finishedAll
      ? '▶ MAIN LAGI — Sky Tower'
      : `▶ MAIN — ${level.name}`;
    const muteBtn = document.getElementById('btn-mute-menu') as HTMLButtonElement;
    muteBtn.textContent = this.save.settings.muted ? '🔇 Mati' : '🔊 Suara';
  }

  private renderLevelGrid(): void {
    const grid = document.getElementById('level-grid')!;
    grid.innerHTML = '';
    LEVELS.forEach((level, i) => {
      const locked = i > this.save.progress.unlockedMax;
      const best = this.save.progress.best[level.id];
      const stars = this.save.progress.stars[level.id] ?? 0;
      const gems = this.save.progress.gems[level.id] ?? 0;
      const card = document.createElement('button');
      card.type = 'button';
      card.className =
        'level-card' + (locked ? ' locked' : '') + (i === this.save.progress.lastLevel && !locked ? ' current' : '');
      card.style.borderLeft = `6px solid ${level.accent}`;
      card.disabled = locked;
      const meta = locked
        ? '🔒 Selesaikan level sebelumnya'
        : best !== undefined
          ? `${starsText(stars)} · Terbaik ${formatTime(best)} · 💎 ${gems} · Par ${formatTime(level.parTime)}`
          : `Par ${formatTime(level.parTime)} · 3★ di bawah ${formatTime(level.parTime * 0.7)}`;
      card.innerHTML = `
        <div class="level-name">${locked ? '🔒 ' : ''}Level ${i + 1} — ${level.name}</div>
        <div class="level-sub">${level.sub}</div>
        <div class="level-meta">${meta}</div>`;
      card.addEventListener('click', () => {
        if (!locked) this.cb.onPlayLevel(i);
      });
      grid.appendChild(card);
    });
  }

  showComplete(args: {
    levelIndex: number;
    time: number;
    best: number;
    isNewBest: boolean;
    gems: number;
    totalOrbs: number;
  }): void {
    this.completeIndex = args.levelIndex;
    const level = LEVELS[args.levelIndex];
    const stars = starsForTime(level, args.time);
    (document.getElementById('complete-level')!).textContent =
      `Level ${args.levelIndex + 1} — ${level.name}`;
    (document.getElementById('complete-stars')!).textContent = starsText(stars);
    (document.getElementById('complete-time')!).textContent = formatTime(args.time);
    (document.getElementById('complete-best')!).textContent = args.isNewBest
      ? args.best !== args.time
        ? `🏆 Rekor baru! (sebelumnya ${formatTime(args.best)})`
        : '🏆 Rekor baru!'
      : `Terbaik: ${formatTime(args.best)} · Par: ${formatTime(level.parTime)}`;
    (document.getElementById('complete-gems')!).textContent =
      `💎 Orb terkumpul: ${args.gems}/${args.totalOrbs}`;
    const nextBtn = document.getElementById('btn-next') as HTMLButtonElement;
    nextBtn.style.display =
      args.levelIndex < LEVELS.length - 1 ? '' : 'none';
    this.show('complete');
  }

  private syncSettingsControls(): void {
    const s = this.save.settings;
    const sens = document.getElementById('set-sens') as HTMLInputElement;
    const vol = document.getElementById('set-vol') as HTMLInputElement;
    const sound = document.getElementById('set-sound') as HTMLInputElement;
    const invert = document.getElementById('set-invert') as HTMLInputElement;
    const quality = document.getElementById('set-quality') as HTMLSelectElement;
    sens.value = String(s.sens);
    vol.value = String(Math.round(s.volume * 100));
    sound.checked = !s.muted;
    invert.checked = s.invertY;
    quality.value = s.quality;
    const sprintMode = document.getElementById('set-sprint-mode') as HTMLSelectElement;
    sprintMode.value = s.sprintMode;
    this.updateSettingLabels();
    this.refreshMenu();
  }

  private updateSettingLabels(): void {
    const s = this.save.settings;
    (document.getElementById('set-sens-val')!).textContent = `x${s.sens.toFixed(2)}`;
    (document.getElementById('set-vol-val')!).textContent = `${Math.round(s.volume * 100)}%`;
  }

  private applySettings(): void {
    writeSave(this.save);
    this.cb.onSettings({ ...this.save.settings });
    this.refreshMenu();
  }

  private bind(): void {
    const byId = (id: string) => document.getElementById(id)!;
    byId('btn-play').addEventListener('click', () => {
      this.cb.onPlayLevel(this.save.progress.lastLevel);
    });
    byId('btn-levels').addEventListener('click', () => this.show('levels'));
    byId('btn-settings-menu').addEventListener('click', () => {
      this.settingsBack = 'menu';
      this.show('settings');
    });
    byId('btn-help-menu').addEventListener('click', () => this.show('help'));
    byId('btn-mute-menu').addEventListener('click', () => {
      this.save.settings.muted = !this.save.settings.muted;
      this.applySettings();
    });
    byId('btn-levels-back').addEventListener('click', () => this.show('menu'));

    byId('btn-resume').addEventListener('click', () => this.cb.onResume());
    byId('btn-restart').addEventListener('click', () => this.cb.onRestartLevel());
    byId('btn-pause-settings').addEventListener('click', () => {
      this.settingsBack = 'pause';
      this.show('settings');
    });
    byId('btn-quit').addEventListener('click', () => this.cb.onQuitToMenu());

    byId('btn-replay').addEventListener('click', () => {
      this.cb.onRestartLevel();
    });
    byId('btn-complete-levels').addEventListener('click', () => this.show('levels'));
    byId('btn-complete-menu').addEventListener('click', () => this.cb.onQuitToMenu());
    byId('btn-next').addEventListener('click', () => {
      const next = Math.min(this.completeIndex + 1, LEVELS.length - 1);
      this.cb.onPlayLevel(next);
    });

    byId('btn-settings-back').addEventListener('click', () => {
      this.show(this.settingsBack);
    });
    byId('btn-help-back').addEventListener('click', () => this.show('menu'));

    const sens = byId('set-sens') as HTMLInputElement;
    sens.addEventListener('input', () => {
      this.save.settings.sens = parseFloat(sens.value);
      this.updateSettingLabels();
      this.applySettings();
    });
    const vol = byId('set-vol') as HTMLInputElement;
    vol.addEventListener('input', () => {
      this.save.settings.volume = parseFloat(vol.value) / 100;
      this.updateSettingLabels();
      this.applySettings();
    });
    (byId('set-sound') as HTMLInputElement).addEventListener('change', (e) => {
      this.save.settings.muted = !(e.target as HTMLInputElement).checked;
      this.applySettings();
    });
    (byId('set-invert') as HTMLInputElement).addEventListener('change', (e) => {
      this.save.settings.invertY = (e.target as HTMLInputElement).checked;
      this.applySettings();
    });
    (byId('set-quality') as HTMLSelectElement).addEventListener('change', (e) => {
      this.save.settings.quality = (e.target as HTMLSelectElement).value as Settings['quality'];
      this.applySettings();
    });
    (byId('set-sprint-mode') as HTMLSelectElement).addEventListener('change', (e) => {
      this.save.settings.sprintMode = (e.target as HTMLSelectElement).value as Settings['sprintMode'];
      this.applySettings();
    });

    const resetBtn = byId('btn-reset') as HTMLButtonElement;
    resetBtn.addEventListener('click', () => {
      const now = Date.now();
      if (now < this.resetArmedUntil) {
        this.resetArmedUntil = 0;
        resetBtn.textContent = 'Reset semua progres';
        resetBtn.classList.remove('armed');
        this.cb.onResetProgress();
      } else {
        this.resetArmedUntil = now + 3000;
        resetBtn.textContent = 'Yakin? Klik sekali lagi buat reset';
        resetBtn.classList.add('armed');
        window.setTimeout(() => {
          if (Date.now() >= this.resetArmedUntil) {
            resetBtn.textContent = 'Reset semua progres';
            resetBtn.classList.remove('armed');
          }
        }, 3100);
      }
    });
  }
}
