/**
 * menu.ts — semua layar overlay (menu utama, pilih level, pengaturan, cara
 * main, jeda, selesai) + binding tombol, kartu level, dan settings.
 */
import { LEVELS, starsForTime } from '../game/levels';
import { formatTime } from './hud';
import type { QualityPref, SaveData, Settings } from '../game/progress';
import { writeSave } from '../game/progress';

export type ScreenId = 'loading' | 'menu' | 'levels' | 'settings' | 'help' | 'pause' | 'complete';

export interface MenuCallbacks {
  onPlayLevel: (index: number) => void;
  onResume: () => void;
  onRestartLevel: () => void;
  onQuitToMenu: () => void;
  onSettings: (settings: Settings) => void;
  onResetProgress: () => void;
}

const SCREENS: Record<ScreenId, string> = {
  loading: 'screen-loading',
  menu: 'screen-menu',
  levels: 'screen-levels',
  settings: 'screen-settings',
  help: 'screen-help',
  pause: 'screen-pause',
  complete: 'screen-complete',
};

const QUALITY_NOTE: Record<QualityPref, string> = {
  auto: 'Otomatis: resolusi & efek menyesuaikan FPS HP-mu.',
  ultra: 'Ultra: pixel ratio 2×, bloom, bayangan 2048 — butuh HP kencang.',
  high: 'Tinggi: pixel ratio 1.5×, bloom + FXAA, bayangan 1536.',
  balanced: 'Seimbang: pixel ratio 1.25×, FXAA, tanpa bloom.',
  battery: 'Hemat: pixel ratio 1×, tanpa pasca-proses, bayangan 512.',
};

function starsText(n: number): string {
  return '◆'.repeat(n) + '◇'.repeat(3 - n);
}

export class Menu {
  private save: SaveData;
  private cb: MenuCallbacks;
  private settingsBack: ScreenId = 'menu';
  private resetArmedUntil = 0;
  private completeIndex = 0;
  private current: ScreenId | null = 'loading';
  private parallaxBound = false;

  constructor(save: SaveData, cb: MenuCallbacks) {
    this.save = save;
    this.cb = cb;
    this.bind();
    this.syncSettings();
    this.refreshMenu();
  }

  show(screen: ScreenId | null): void {
    this.current = screen;
    for (const [id, elId] of Object.entries(SCREENS)) {
      const el = document.getElementById(elId);
      if (!el) continue;
      const on = screen === id;
      if (on && !el.classList.contains('active')) {
        el.classList.remove('active');
        // restart CSS entrance animations reliably
        void el.offsetWidth;
      }
      el.classList.toggle('active', on);
    }
    document.body.classList.toggle('is-playing', screen === null);
    if (screen === 'levels') this.renderLevels();
    if (screen === 'settings') this.syncSettings();
    if (screen === 'menu') this.refreshMenu();
    if (screen === 'menu') this.bindParallax();
    if (screen === 'menu') {
      // Keyboard/controller: primary action starts focused; touch devices skip
      // this so the first tap is never consumed by a focus ring/hidden target.
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          const play = document.getElementById('btn-play');
          const canKeyboard = window.matchMedia('(pointer: fine)').matches || navigator.maxTouchPoints === 0;
          if (play && canKeyboard) play.focus({ preventScroll: true });
        });
      });
    }
  }

  /* ------------------------------- loading ------------------------------- */

  setLoading(pct: number, label?: string): void {
    const fill = document.getElementById('load-fill');
    const pctEl = document.getElementById('load-pct');
    if (fill) fill.style.width = `${Math.max(0, Math.min(100, pct))}%`;
    if (pctEl) pctEl.textContent = `${Math.round(pct)}%`;
    if (label) {
      const l = document.getElementById('load-label');
      if (l) l.textContent = label;
    }
  }

  /* -------------------------------- menu -------------------------------- */

  refreshMenu(): void {
    const progress = this.save.progress;
    const last = Math.min(Math.max(progress.lastLevel, 0), LEVELS.length - 1);
    const level = LEVELS[last];
    const best = progress.best[level.id];
    const stars = progress.stars[level.id] ?? 0;
    const gems = progress.gems[level.id] ?? 0;
    const num = String(last + 1).padStart(2, '0');
    const finishedAll =
      progress.unlockedMax >= LEVELS.length - 1 && best !== undefined && last === LEVELS.length - 1;

    const hasProgress = progress.unlockedMax > 0 || last > 0 || best !== undefined;
    const canContinue = !finishedAll && hasProgress;
    this.setText('play-label', finishedAll ? 'MAIN LAGI' : canContinue ? 'LANJUT' : 'MULAI LARI');
    this.setText(
      'play-meta',
      `LEVEL ${num} — ${level.name.toUpperCase()}${best !== undefined ? ` · TERBAIK ${formatTime(best)}` : last > 0 ? ' · BARU' : ''}`,
    );
    this.setText('card-num', num);
    this.setText('card-name', level.name);
    this.setText('card-sub', level.sub);
    this.setText('card-stars', starsText(stars));
    this.setText('card-best', best !== undefined ? formatTime(best) : '—');
    this.setText('card-par', formatTime(level.parTime));
    this.setText('card-orbs', `${gems}◆`);
    const card = document.getElementById('menu-card');
    if (card) {
      card.style.setProperty('--accent', level.accent);
      const menuEl = document.getElementById('screen-menu');
      if (menuEl) {
        const glow = /^#[0-9a-f]{6}$/i.test(level.accent) ? `${level.accent}4d` : 'rgba(255, 90, 31, 0.3)';
        menuEl.style.setProperty('--menu-glow', glow);
      }
    }

    let done = 0;
    let starSum = 0;
    for (const lv of LEVELS) {
      if (progress.best[lv.id] !== undefined) done++;
      starSum += progress.stars[lv.id] ?? 0;
    }
    this.setText(
      'menu-progress',
      `${done}/${LEVELS.length} LEVEL · ◆ ${starSum}/${LEVELS.length * 3}`,
    );
    const bar = document.getElementById('menu-progress-bar');
    if (bar) bar.style.transform = `scaleX(${done / LEVELS.length})`;

    const mute = document.getElementById('btn-mute-menu');
    if (mute) mute.classList.toggle('is-muted', this.save.settings.muted);
  }

  private bindParallax(): void {
    if (this.parallaxBound) return;
    this.parallaxBound = true;
    const el = document.getElementById('screen-menu');
    if (!el) return;
    let raf = 0;
    el.addEventListener('pointermove', (e) => {
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        const r = el.getBoundingClientRect();
        const mx = ((e.clientX - r.left) / r.width - 0.5) * 2;
        const my = ((e.clientY - r.top) / r.height - 0.5) * 2;
        el.style.setProperty('--mx', mx.toFixed(3));
        el.style.setProperty('--my', my.toFixed(3));
      });
    });
    el.addEventListener('pointerleave', () => {
      el.style.setProperty('--mx', '0');
      el.style.setProperty('--my', '0');
    });
  }

  /* ------------------------------ level grid ----------------------------- */

  private renderLevels(): void {
    const grid = document.getElementById('level-grid');
    if (!grid) return;
    grid.innerHTML = '';
    LEVELS.forEach((level, i) => {
      const locked = i > this.save.progress.unlockedMax;
      const best = this.save.progress.best[level.id];
      const stars = this.save.progress.stars[level.id] ?? 0;
      const card = document.createElement('button');
      card.type = 'button';
      card.className = `lvl-card${locked ? ' locked' : ''}`;
      card.disabled = locked;
      card.style.setProperty('--accent', level.accent);
      card.setAttribute(
        'aria-label',
        locked ? `Level ${i + 1}, ${level.name}, terkunci` : `Level ${i + 1}, ${level.name}`,
      );
      card.innerHTML = `
        <span class="lvl-thumb" style="background-image:url(thumbs/level${i + 1}.svg)">
          <span class="lvl-num">${String(i + 1).padStart(2, '0')}</span>
          <span class="lvl-stars">${locked ? '' : starsText(stars)}</span>
          ${locked ? '<span class="lvl-lock" aria-hidden="true">⌁</span>' : ''}
        </span>
        <span class="lvl-body">
          <span class="lvl-name">${level.name}</span>
          <span class="lvl-sub">${locked ? 'Selesaikan level sebelumnya' : level.sub}</span>
          <span class="lvl-meta">${
            locked
              ? 'TERKUNCI'
              : best !== undefined
                ? `TERBAIK ${formatTime(best)} · PAR ${formatTime(level.parTime)}`
                : `PAR ${formatTime(level.parTime)} · 3◆ < ${formatTime(level.parTime * 0.7)}`
          }</span>
        </span>`;
      card.addEventListener('click', () => {
        if (!locked) this.cb.onPlayLevel(i);
      });
      grid.appendChild(card);
    });
  }

  /* ------------------------------ complete ------------------------------ */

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
    this.setText('complete-level', `LEVEL ${args.levelIndex + 1} — ${level.name}`);
    this.setText('complete-stars', starsText(stars));
    this.setText('complete-time', formatTime(args.time));
    this.setText(
      'complete-best',
      args.isNewBest
        ? `REKOR BARU · sebelumnya ${formatTime(args.best)}`
        : `TERBAIK ${formatTime(args.best)} · PAR ${formatTime(level.parTime)}`,
    );
    this.setText('complete-gems', `ORB ${args.gems}/${args.totalOrbs}`);
    const stamp = document.getElementById('complete-stamp');
    if (stamp) stamp.hidden = !args.isNewBest;
    const nextBtn = document.getElementById('btn-next') as HTMLButtonElement | null;
    const next = LEVELS[args.levelIndex + 1];
    if (nextBtn) {
      nextBtn.style.display = next ? '' : 'none';
      if (next) nextBtn.textContent = `LEVEL BERIKUTNYA — ${next.name.toUpperCase()}`;
    }
    this.show('complete');
  }

  setPauseInfo(text: string): void {
    this.setText('pause-info', text);
  }

  /* ------------------------------ settings ------------------------------ */

  private syncSettings(): void {
    const s = this.save.settings;
    const sens = document.getElementById('set-sens') as HTMLInputElement | null;
    const vol = document.getElementById('set-vol') as HTMLInputElement | null;
    const sound = document.getElementById('set-sound') as HTMLInputElement | null;
    const invert = document.getElementById('set-invert') as HTMLInputElement | null;
    if (sens) sens.value = String(s.sens);
    if (vol) vol.value = String(Math.round(s.volume * 100));
    if (sound) sound.checked = !s.muted;
    if (invert) invert.checked = s.invertY;
    this.setText('set-sens-val', `x${s.sens.toFixed(2)}`);
    this.setText('set-vol-val', `${Math.round(s.volume * 100)}%`);
    document.querySelectorAll<HTMLButtonElement>('#quality-row button').forEach((b) => {
      b.classList.toggle('active', b.dataset.q === s.quality);
    });
    this.setText('quality-note', QUALITY_NOTE[s.quality] ?? QUALITY_NOTE.auto);
    this.refreshMenu();
  }

  private applySettings(): void {
    writeSave(this.save);
    this.cb.onSettings({ ...this.save.settings });
  }

  private bind(): void {
    const byId = (id: string) => document.getElementById(id);
    const click = (id: string, fn: () => void): void => {
      byId(id)?.addEventListener('click', fn);
    };

    click('btn-play', () => this.cb.onPlayLevel(this.save.progress.lastLevel));
    click('btn-levels', () => this.show('levels'));
    click('btn-settings-menu', () => {
      this.settingsBack = 'menu';
      this.show('settings');
    });
    click('btn-help-menu', () => this.show('help'));
    click('btn-mute-menu', () => {
      this.save.settings.muted = !this.save.settings.muted;
      this.applySettings();
      this.syncSettings();
    });
    click('btn-levels-back', () => this.show('menu'));
    click('btn-settings-back', () => this.show(this.settingsBack));
    click('btn-help-back', () => this.show('menu'));
    click('btn-help-back2', () => this.show('menu'));

    click('btn-resume', () => this.cb.onResume());
    click('btn-restart', () => this.cb.onRestartLevel());
    click('btn-pause-settings', () => {
      this.settingsBack = 'pause';
      this.show('settings');
    });
    click('btn-quit', () => this.cb.onQuitToMenu());

    click('btn-replay', () => this.cb.onRestartLevel());
    click('btn-complete-levels', () => this.show('levels'));
    click('btn-complete-menu', () => this.cb.onQuitToMenu());
    click('btn-next', () => {
      const next = Math.min(this.completeIndex + 1, LEVELS.length - 1);
      this.cb.onPlayLevel(next);
    });

    const sens = byId('set-sens') as HTMLInputElement | null;
    sens?.addEventListener('input', () => {
      this.save.settings.sens = parseFloat(sens.value);
      this.syncSettings();
      this.applySettings();
    });
    const vol = byId('set-vol') as HTMLInputElement | null;
    vol?.addEventListener('input', () => {
      this.save.settings.volume = parseFloat(vol.value) / 100;
      this.syncSettings();
      this.applySettings();
    });
    const sound = byId('set-sound') as HTMLInputElement | null;
    sound?.addEventListener('change', () => {
      this.save.settings.muted = !sound.checked;
      this.syncSettings();
      this.applySettings();
    });
    const invert = byId('set-invert') as HTMLInputElement | null;
    invert?.addEventListener('change', () => {
      this.save.settings.invertY = invert.checked;
      this.applySettings();
    });

    document.querySelectorAll<HTMLButtonElement>('#quality-row button').forEach((b) => {
      b.addEventListener('click', () => {
        this.save.settings.quality = (b.dataset.q as QualityPref) ?? 'auto';
        this.syncSettings();
        this.applySettings();
      });
    });

    const resetBtn = byId('btn-reset') as HTMLButtonElement | null;
    resetBtn?.addEventListener('click', () => {
      const now = Date.now();
      if (now < this.resetArmedUntil) {
        this.resetArmedUntil = 0;
        resetBtn.textContent = 'RESET SEMUA PROGRES';
        resetBtn.classList.remove('armed');
        this.cb.onResetProgress();
        this.refreshMenu();
      } else {
        this.resetArmedUntil = now + 3000;
        resetBtn.textContent = 'YAKIN? KLIK LAGI UNTUK RESET';
        resetBtn.classList.add('armed');
        window.setTimeout(() => {
          if (Date.now() >= this.resetArmedUntil) {
            resetBtn.textContent = 'RESET SEMUA PROGRES';
            resetBtn.classList.remove('armed');
          }
        }, 3100);
      }
    });
  }

  private setText(id: string, text: string): void {
    const el = document.getElementById(id);
    if (el) el.textContent = text;
  }
}
