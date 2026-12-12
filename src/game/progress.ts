export type SprintMode = 'stick' | 'pad';

export interface Settings {
  /** Look sensitivity multiplier (0.4 .. 2.2). */
  sens: number;
  invertY: boolean;
  quality: 'high' | 'low';
  volume: number;
  muted: boolean;
  /**
   * Touch sprint scheme:
   * - 'stick': push the floating joystick to its rim to sprint (original).
   * - 'pad': dedicated LARI button; the joystick never sprints.
   */
  sprintMode: SprintMode;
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
    quality: 'high',
    volume: 0.9,
    muted: false,
    sprintMode: 'stick',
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
    return {
      settings: { ...DEFAULTS.settings, ...(parsed.settings ?? {}) },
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
