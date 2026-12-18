/**
 * Screens.ts — overlay menu: poster utama, pilih level, pengaturan, cara
 * main, jeda, dan layar finish; termasuk binding tombol + tampilan progres.
 */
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
  return '◆'.repeat(n) + '◇'.repeat(3 - n);
}

function pipsHtml(n: number): string {
  let out = '';
  for (let i = 0; i < 3; i++) {
    out += i < n ? '<span class="pip-on">◆</span>' : '<span class="pip-off">◇</span>';
  }
  return out;
}

/** All overlay screens: main menu, level select, settings, help, pause, complete. */
export class Screens {
  private save: SaveData;
  private cb: ScreensCallbacks;
  private settingsBack: ScreenId = 'menu';
  private resetArmedUntil = 0;
  private completeIndex = 0;
  private menuSubDefault = '';

  constructor(save: SaveData, cb: ScreensCallbacks) {
    this.save = save;
    this.cb = cb;
    this.menuSubDefault =
      document.getElementById('menu-sub')?.textContent?.trim() ?? '';
    this.bind();
    this.syncSettingsControls();
    this.refreshMenu();
  }

  show(screen: ScreenId | null): void {
    for (const [id, elId] of Object.entries(SCREEN_ELEMENTS)) {
      const el = document.getElementById(elId);
      if (el) el.classList.toggle('active', screen === id);
    }
    document.body.classList.toggle('is-playing', screen === null);
    if (screen === 'levels') this.renderLevelGrid();
    if (screen === 'settings') this.syncSettingsControls();
    if (screen === 'menu') this.refreshMenu();
  }

  private setText(id: string, text: string): void {
    const el = document.getElementById(id);
    if (el) el.textContent = text;
  }

  /**
   * Segarkan poster menu utama: kartu PLAY (level terakhir, accent, rekor,
   * par), ringkasan progres, dan footer. Tidak menimpa struktur HTML kartu.
   */
  refreshMenu(): void {
    const progress = this.save.progress;
    const last = Math.min(
      Math.max(progress.lastLevel, 0),
      LEVELS.length - 1,
    );
    const level = LEVELS[last] ?? LEVELS[0];
    const best = progress.best[level.id];
    const stars = progress.stars[level.id] ?? 0;
    const finishedAll =
      progress.unlockedMax >= LEVELS.length - 1 &&
      best !== undefined &&
      last === LEVELS.length - 1;
    const num = String(last + 1).padStart(2, '0');
    const btn = document.getElementById('btn-play');
    if (btn) btn.style.setProperty('--level-accent', level.accent);
    this.setText(
      'play-kicker',
      finishedAll ? `LEVEL ${num} — SELESAI` : `LEVEL BERIKUTNYA — ${num}`,
    );
    this.setText('play-label', finishedAll ? 'MAIN LAGI' : 'MAIN');
    this.setText('play-level-name', level.name);
    this.setText(
      'play-level-meta',
      best !== undefined
        ? `Terbaik ${formatTime(best)} · ◆ ${stars}/3 · Par ${formatTime(level.parTime)}`
        : `Par ${formatTime(level.parTime)} · 3 ◆ di bawah ${formatTime(level.parTime * 0.7)}`,
    );
    const muteBtn = document.getElementById('btn-mute-menu');
    if (muteBtn) {
      muteBtn.textContent = this.save.settings.muted
        ? 'Suara — Mati'
        : 'Suara — Hidup';
    }
    const sub = document.getElementById('menu-sub');
    if (sub) sub.textContent = this.menuSubDefault;
    let done = 0;
    let starSum = 0;
    let orbSum = 0;
    for (const lv of LEVELS) {
      if (progress.best[lv.id] !== undefined) done++;
      starSum += progress.stars[lv.id] ?? 0;
      orbSum += progress.gems[lv.id] ?? 0;
    }
    this.setText(
      'menu-progress',
      `Progres — ${done}/${LEVELS.length} level · ◆ ${starSum}/${LEVELS.length * 3} pip · Orb ${orbSum}`,
    );
    this.setText('menu-foot', 'AUTO-RUN AKTIF · DOUBLE JUMP · WALL-RUN');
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
      const isCurrent = i === this.save.progress.lastLevel && !locked;
      card.className =
        'level-card' + (locked ? ' locked' : '') + (isCurrent ? ' current' : '');
      card.disabled = locked;
      card.setAttribute(
        'aria-label',
        locked
          ? `Level ${i + 1}, ${level.name}, terkunci`
          : `Level ${i + 1}, ${level.name}, pip ${stars} dari 3${best !== undefined ? `, terbaik ${formatTime(best)}` : ''}`,
      );
      const meta = locked
        ? 'TERKUNCI — selesaikan level sebelumnya'
        : best !== undefined
          ? `Terbaik ${formatTime(best)} · Orb ${gems} · Par ${formatTime(level.parTime)}`
          : `Par ${formatTime(level.parTime)} · 3 pip di bawah ${formatTime(level.parTime * 0.7)}`;
      card.innerHTML = `
        <span class="level-topline"><span class="level-swatch" style="background:${level.accent}" aria-hidden="true"></span><span class="level-name">Level ${i + 1} — ${level.name}</span>${isCurrent ? '<span class="level-tag">Terakhir</span>' : ''}<span class="level-pips" aria-hidden="true">${locked ? '' : pipsHtml(stars)}</span></span>
        <span class="level-sub">${level.sub}</span>
        <span class="level-meta">${meta}</span>`;
      const thumb = document.createElement('span');
      thumb.className = 'level-thumb';
      thumb.style.backgroundImage = `url(thumbs/level${i + 1}.svg)`;
      thumb.setAttribute('aria-hidden', 'true');
      card.prepend(thumb);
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
        ? `Rekor baru! Sebelumnya ${formatTime(args.best)}`
        : 'Rekor baru!'
      : `Terbaik: ${formatTime(args.best)} · Par: ${formatTime(level.parTime)}`;
    (document.getElementById('complete-gems')!).textContent =
      `Orb terkumpul: ${args.gems}/${args.totalOrbs}`;
    const stamp = document.getElementById('complete-stamp');
    if (stamp) stamp.hidden = !args.isNewBest;
    const nextBtn = document.getElementById('btn-next') as HTMLButtonElement;
    const nextLevel = LEVELS[args.levelIndex + 1];
    nextBtn.style.display = nextLevel ? '' : 'none';
    if (nextLevel) {
      nextBtn.textContent = `Level Berikutnya — ${nextLevel.name}`;
    }
    this.show('complete');
  }

  /** Isi baris konteks di layar jeda (level + waktu berjalan). */
  setPauseInfo(text: string): void {
    this.setText('pause-info', text);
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
