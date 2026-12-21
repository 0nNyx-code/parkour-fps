/**
 * quality.ts — tier grafis + adaptive resolution/quality berbasis EMA frame time.
 *
 * Perubahan v2.1 (riset performa mobile 2026-12):
 * - Pilih tier TIDAK LAGI membekukan adaptasi. Pilihan user menjadi "plafon"
 *   (ceiling): governor selalu boleh turun di bawahnya, dan hanya boleh naik
 *   kembali ke arahnya setelah headroom yang lama + stabil (ada penalti
 *   anti-oscillation setelah auto-downgrade). Ini memperbaiki "lag parah di
 *   mode Tinggi": HP yang kewalahan sekarang otomatis turun dan bertahan.
 * - Tier "Tinggi" di-respec untuk GPU tile-based (Mali/Adreno): bloom OFF
 *   (glow sprite + emissive sudah membawa look), pixel ratio 1.25, shadow map
 *   1024 (power-of-two). Menghapus tiga beban bandwidth/fill-rate terbesar.
 * - Budget pixel total per tier (bukan hanya rasio) supaya layar besar/DPR
 *   tinggi tidak merender jutaan pixel tanpa perlu.
 */
export type TierId = 'ultra' | 'high' | 'balanced' | 'battery';

export interface TierSpec {
  id: TierId;
  label: string;
  maxPixelRatio: number;
  /** Plafon keras total pixel device yang dirender (w*h*pr^2). */
  maxPixels: number;
  bloom: boolean;
  fxaa: boolean;
  shadowSize: number;
  glows: boolean;
  direct: boolean;
}

export const TIERS: Record<TierId, TierSpec> = {
  ultra: {
    id: 'ultra', label: 'Ultra', maxPixelRatio: 2, maxPixels: 4.2e6,
    bloom: true, fxaa: false, shadowSize: 2048, glows: true, direct: false,
  },
  high: {
    id: 'high', label: 'Tinggi', maxPixelRatio: 1.25, maxPixels: 2.3e6,
    bloom: false, fxaa: true, shadowSize: 1024, glows: true, direct: false,
  },
  balanced: {
    id: 'balanced', label: 'Seimbang', maxPixelRatio: 1.0, maxPixels: 1.9e6,
    bloom: false, fxaa: true, shadowSize: 512, glows: true, direct: false,
  },
  battery: {
    id: 'battery', label: 'Hemat', maxPixelRatio: 1.0, maxPixels: 1.5e6,
    bloom: false, fxaa: false, shadowSize: 512, glows: false, direct: true,
  },
};

const ORDER: TierId[] = ['ultra', 'high', 'balanced', 'battery'];

export type QualityPref = 'auto' | TierId;

/**
 * Pixel ratio efektif = cap rasio tier + budget total pixel device.
 * Dipakai applyTier dan handler resize supaya konsisten.
 */
export function effectivePixelRatio(spec: TierSpec, w: number, h: number, dpr: number): number {
  let pr = Math.min(dpr, spec.maxPixelRatio);
  if (w * h * pr * pr > spec.maxPixels) {
    pr = Math.sqrt(spec.maxPixels / Math.max(1, w * h));
  }
  return Math.max(0.75, Math.min(pr, dpr));
}

export class QualityController {
  pref: QualityPref = 'auto';
  tier: TierId = 'high';
  private ema = 16.7;
  private frames = 0;
  private lastChange = -1e9;
  private goodSince = 0;
  private ceiling: TierId = 'high';
  private bootCeiling: TierId = 'high';
  /** Tier yang pernah otomatis kita turunkan karena terlalu berat; jangan buru-buru kembali. */
  private avoidedTier: TierId | null = null;
  private avoidUntil = 0;

  constructor(isTouch: boolean) {
    const dpr = window.devicePixelRatio || 1;
    const cores = navigator.hardwareConcurrency || 4;
    if (isTouch) {
      this.tier = dpr >= 2.5 && cores >= 8 ? 'high' : 'balanced';
      this.ceiling = 'high';
    } else {
      this.tier = cores >= 8 && dpr >= 1.5 ? 'ultra' : 'high';
      this.ceiling = 'ultra';
    }
    this.bootCeiling = this.ceiling;
    this.pref = 'auto';
  }

  applyPref(pref: QualityPref): TierId {
    this.pref = pref;
    if (pref !== 'auto') {
      this.tier = pref;
      this.ceiling = pref; // pilihan manual = plafon, bukan beku
      this.avoidedTier = null; // mulai bersih tanpa penalti
      this.goodSince = 0;
      return this.tier;
    }
    this.ceiling = this.bootCeiling;
    const idx = ORDER.indexOf(this.tier);
    if (idx > ORDER.indexOf(this.ceiling)) this.tier = this.ceiling;
    return this.tier;
  }

  /**
   * Panggil tiap frame dengan waktu frame terukur (ms). Kembalikan tier baru bila berubah.
   * SELALU berjalan — termasuk saat user memilih tier manual (pilihan = plafon).
   */
  onFrame(nowMs: number, dtMs: number): TierId | null {
    if (dtMs > 0 && dtMs < 120) {
      this.frames++;
      this.ema += Math.max(-1.5, Math.min(1.5, 0.12 * (dtMs - this.ema)));
    }
    if (this.frames < 90) return null;
    const idx = ORDER.indexOf(this.tier);

    // --- Turun: sustained over-budget (~<40 fps). Selalu boleh, walau tier manual. ---
    if (this.ema > 25 && idx < ORDER.length - 1 && nowMs - this.lastChange > 2500) {
      this.avoidedTier = this.tier; // ingat tier yang terbukti terlalu berat
      this.avoidUntil = nowMs + 45000; // jangan buru-buru balik selama 45 dtk
      this.tier = ORDER[idx + 1];
      this.lastChange = nowMs;
      this.goodSince = 0;
      this.ema = 21;
      return this.tier;
    }

    // --- Naik: hanya setelah headroom lama (>66 fps sustained 20 dtk), tidak pernah
    //     melebihi plafon, dan tidak kembali ke tier yang baru saja kita turunkan. ---
    if (this.ema < 15) {
      if (this.goodSince === 0) this.goodSince = nowMs;
      if (nowMs - this.goodSince > 20000 && idx > 0 && nowMs - this.lastChange > 20000) {
        const next = ORDER[idx - 1];
        const withinCeiling = ORDER.indexOf(next) >= ORDER.indexOf(this.ceiling);
        const notAvoided = !(next === this.avoidedTier && nowMs < this.avoidUntil);
        if (withinCeiling && notAvoided) {
          this.tier = next;
          this.lastChange = nowMs;
          this.goodSince = 0;
          return this.tier;
        }
      }
    } else {
      this.goodSince = 0;
    }
    return null;
  }

  get emaMs(): number {
    return this.ema;
  }
}