/**
 * progress.ts — penyimpanan lokal (localStorage): settings pemain dan
 * progres level (unlockedMax, best time, pip, orb, level terakhir).
 */
export type QualityPref = 'auto' | 'ultra' | 'high' | 'balanced' | 'battery';

export interface Settings {
  /** Look sensitivity multiplier (0.4 .. 2.2). */
  sens: number;
  invertY: boolean;
  quality: QualityPref;
  volume: number;
  muted: boolean;
}

export interface Progress {
  unlockedMax: number;
  best: Record<string, number>;
  stars: Record<string, number>;
  gems: Record<string, number>;
  lastLevel: number;
}

export interface SaveData {
  settings: Settings;
  progress: Progress;
}

const SAVE_KEY = 'parkourfps-save-v1';

const DEFAULTS: SaveData = {
  settings: {
    sens: 1.0,
    invertY: false,
    quality: 'auto',
    volume: 0.9,
    muted: false,
  },
  progress: {
    unlockedMax: 0,
    best: {},
    stars: {},
    gems: {},
    lastLevel: 0,
  },
};

export function loadSave(): SaveData {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return structuredClone(DEFAULTS);
    const parsed = JSON.parse(raw) as Partial<SaveData>;
    // Pick known settings fields explicitly: fields from older saves that
    // are no longer part of Settings are simply ignored.
    const ps: Partial<Settings> = parsed.settings ?? {};
    // migrate v1 values ('high' / 'low')
    const rawQ = (ps.quality as string | undefined) ?? '';
    const quality: QualityPref =
      rawQ === 'low' ? 'battery' : rawQ === 'high' || rawQ === '' ? 'auto' : (rawQ as QualityPref);
    return {
      settings: {
        sens: ps.sens ?? DEFAULTS.settings.sens,
        invertY: ps.invertY ?? DEFAULTS.settings.invertY,
        quality,
        volume: ps.volume ?? DEFAULTS.settings.volume,
        muted: ps.muted ?? DEFAULTS.settings.muted,
      },
      progress: { ...DEFAULTS.progress, ...(parsed.progress ?? {}) },
    };
  } catch {
    return structuredClone(DEFAULTS);
  }
}

/** Write on meaningful events only (finish, settings change, unlock). */
export function writeSave(data: SaveData): void {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(data));
  } catch {
    /* storage unavailable (private mode): progress lives for the session */
  }
}
