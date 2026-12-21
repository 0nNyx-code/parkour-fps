/**
 * materials.ts — pustaka material PBR untuk level.
 *
 * Semua permukaan besar (beton, panel logam, pelat industri) memakai texture
 * CC0 ambientCG (color + normal + roughness) dengan UV world-scale 1 tile per
 * beberapa meter, sehingga texel density konsisten di semua mesh GLB.
 * Material emissif (wallrun, boost, checkpoint, finish, ...) tetap memakai
 * warna emissive dari GLB tetapi di-boost agar terbaca di HDR + bloom.
 */
import * as THREE from 'three';

type TexName = 'concrete' | 'concrete_dirty' | 'metal_dark' | 'metal_plates';

interface TexSet {
  color: THREE.Texture;
  normal: THREE.Texture;
  rough: THREE.Texture;
}

interface Recipe {
  tex?: TexName;
  color?: number;
  metal?: number;
  rough?: number;
  uv?: number;
  emissive?: number;
  emissiveIntensity?: number;
  pulse?: number;
}

interface RecipeFull extends Recipe {
  stripe?: boolean;
  hazardStripe?: boolean;
  arrows?: boolean;
  chevron?: boolean;
  doubleSided?: boolean;
}

const RECIPES: Record<string, RecipeFull> = {
  concrete: { tex: 'concrete_dirty', color: 0x868c95, metal: 0.0, uv: 1 / 3.0 },
  parapet: { tex: 'concrete_dirty', color: 0x9c968e, metal: 0.05, uv: 1 / 3.0 },
  facade: { tex: 'concrete', color: 0x8f949c, metal: 0.0, uv: 1 / 3.4 },
  dome: { tex: 'concrete', color: 0x8a8f98, metal: 0.0, uv: 1 / 3.4 },
  gate: { tex: 'metal_plates', color: 0x8a93a4, metal: 0.7, uv: 1 / 2.4 },
  bumper: { tex: 'metal_dark', color: 0x6a707c, metal: 0.4, uv: 1 / 2.0 },
  bumper_red: { tex: 'metal_dark', color: 0xb0453c, metal: 0.3, uv: 1 / 2.0 },
  dark: { tex: 'metal_dark', color: 0xaeb5c2, metal: 0.22, uv: 1 / 2.4 },
  deco_dark: { tex: 'metal_dark', color: 0x626978, metal: 0.3, uv: 1 / 2.0 },
  deco_metal: { tex: 'metal_plates', color: 0xaab4c6, metal: 0.7, uv: 1 / 2.2 },
  steel: { tex: 'metal_dark', color: 0x9aa2ae, metal: 0.75, uv: 1 / 2.0 },
  clocksteel: { tex: 'metal_plates', color: 0x7e8898, metal: 0.8, uv: 1 / 2.0 },
  tank: { tex: 'metal_dark', color: 0x8a9aa0, metal: 0.6, uv: 1 / 2.4 },
  tankroof: { tex: 'metal_dark', color: 0x5a646c, metal: 0.55, uv: 1 / 2.4 },
  handrail: { tex: 'metal_dark', color: 0x8a929c, metal: 0.8, uv: 1 / 1.4 },
  shaftframe: { tex: 'metal_plates', color: 0x7d8798, metal: 0.75, uv: 1 / 2.4 },
  gravframe: { tex: 'metal_dark', color: 0x6a7a92, metal: 0.65, uv: 1 / 2.2 },
  bracket: { tex: 'metal_dark', color: 0x59606c, metal: 0.6, uv: 1 / 1.6 },
  crate: { tex: 'concrete_dirty', color: 0x8d8578, metal: 0.05, uv: 1 / 2.0 },
  planter: { tex: 'concrete_dirty', color: 0x9a9488, metal: 0.0, uv: 1 / 2.0 },
  deco_wood: { tex: 'concrete_dirty', color: 0x8a6a48, metal: 0.0, uv: 1 / 1.8 },
  deco_stone: { tex: 'concrete_dirty', color: 0x8c8a84, metal: 0.0, uv: 1 / 1.8 },
  deco_lunar: { tex: 'concrete', color: 0xb8b6ac, metal: 0.0, uv: 1 / 3.0 },
  lunar: { tex: 'concrete', color: 0xa9a89e, metal: 0.0, uv: 1 / 3.0 },
  deco_barrel: { tex: 'metal_plates', color: 0x9a6a3a, metal: 0.6, uv: 1 / 1.4 },
  deco_brass: { tex: 'metal_dark', color: 0xc9a24a, metal: 0.9, uv: 1 / 1.2 },
  brass: { tex: 'metal_dark', color: 0xc9a24a, metal: 0.9, uv: 1 / 1.2 },
  deco_buoy: { tex: 'metal_plates', color: 0xc85a3a, metal: 0.4, uv: 1 / 1.4 },
  deco_dish: { tex: 'metal_dark', color: 0xc0c6cc, metal: 0.55, uv: 1 / 2.0 },
  deco_red: { tex: 'metal_dark', color: 0xa83a30, metal: 0.35, uv: 1 / 1.6 },
  sign: { tex: 'metal_dark', color: 0x4a505c, metal: 0.5, uv: 1 / 1.4 },
  mover: { uv: 1 / 1.25, stripe: true, color: 0xffffff, metal: 0.25, rough: 0.6 },
  hazard: { uv: 1 / 1.25, hazardStripe: true, color: 0xffffff, metal: 0.2, rough: 0.55, emissive: 0xff2418, emissiveIntensity: 0.7 },
  crumble: { tex: 'concrete_dirty', color: 0xb09a88, metal: 0.0, uv: 1 / 2.2 },
  speedline: { color: 0xfff1d6, emissive: 0xffd9a0, emissiveIntensity: 1.4, rough: 0.5 },
  windstreak: { color: 0xdfeeff, emissive: 0xbfe4ff, emissiveIntensity: 1.1, rough: 0.5 },
  // --- nature ---
  palm: { color: 0x6d5a40, rough: 0.95, metal: 0 },
  frond: { color: 0x3f7a3a, rough: 0.9, metal: 0, doubleSided: true },
  grassblade: { color: 0x4a8a44, rough: 0.9, metal: 0 },
  deco_leaf: { color: 0x4a8a3c, rough: 0.9, metal: 0 },
  deco_soil: { color: 0x4a3a2c, rough: 1, metal: 0 },
  garden: { tex: 'concrete_dirty', color: 0x8a8a72, metal: 0, uv: 1 / 2.2 },
  // --- emissive accents ---
  edgeglow: { tex: 'metal_plates', color: 0x7f8794, metal: 0.55, rough: 0.5, uv: 1 / 2.2, emissive: 0xff5a1a, emissiveIntensity: 0.22, pulse: 0.08 },
  deco_glow: { tex: 'metal_plates', color: 0x565d6a, metal: 0.5, rough: 0.5, uv: 1 / 2.4, emissive: 0xff5a1a, emissiveIntensity: 0.05 },
  moverglow: { color: 0xffc23a, emissive: 0xffb020, emissiveIntensity: 1.9, pulse: 0.3, rough: 0.4 },
  telegraph: { color: 0xffb020, emissive: 0xffa010, emissiveIntensity: 1.8, pulse: 0.7, rough: 0.4 },
  helipad: { color: 0xff5a1a, emissive: 0xff4a12, emissiveIntensity: 1.9, pulse: 0.2, rough: 0.45 },
  chev: { color: 0xffb02a, emissive: 0xffa018, emissiveIntensity: 1.7, pulse: 0.2, rough: 0.45 },
  finish: { color: 0xffc23a, emissive: 0xffae22, emissiveIntensity: 2.0, pulse: 0.45, rough: 0.4 },
  finish_finial: { color: 0xffd25a, emissive: 0xffbe32, emissiveIntensity: 2.2, pulse: 0.45, rough: 0.35 },
  finish_gem: { color: 0xffd98a, emissive: 0xffc050, emissiveIntensity: 2.0, pulse: 0.5, rough: 0.25 },
  halo: { color: 0xffe2a8, emissive: 0xffd080, emissiveIntensity: 1.6, pulse: 0.35, rough: 0.4 },
  ringglow: { color: 0xff8a3a, emissive: 0xff7020, emissiveIntensity: 2.0, pulse: 0.4, rough: 0.4 },
  lamp: { color: 0xffe9c0, emissive: 0xffd28a, emissiveIntensity: 1.7, pulse: 0.1, rough: 0.4 },
  jumppad: { color: 0xff6a20, emissive: 0xff5a14, emissiveIntensity: 2.2, pulse: 0.6, rough: 0.4 },
  boost: { color: 0x2ad8ff, emissive: 0x18c8ff, emissiveIntensity: 2.3, pulse: 0.45, rough: 0.35, arrows: true },
  checkpoint: { color: 0x2bff8a, emissive: 0x18f07a, emissiveIntensity: 1.15, pulse: 0.3, rough: 0.4 },
  pickup: { color: 0x63e6ff, emissive: 0x50dcff, emissiveIntensity: 2.4, pulse: 0.5, rough: 0.3 },
  cone: { color: 0xff7a22, emissive: 0xff6a14, emissiveIntensity: 1.6, pulse: 0.15, rough: 0.5 },
  wallrun: { color: 0xff5a1a, emissive: 0xff4a12, emissiveIntensity: 1.5, pulse: 0.3, rough: 0.5, chevron: true },
  deco_sock: { color: 0xd8cfbc, rough: 0.95, metal: 0 },
};

function seededRand(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function canvasTex(c: HTMLCanvasElement, repeat = true): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c);
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** Diagonal hazard stripes (tileable). */
function makeStripeTex(colorA: string, colorB: string, bands = 4): THREE.CanvasTexture {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = colorB;
  ctx.fillRect(0, 0, size, size);
  const period = (size * 2) / bands;
  ctx.fillStyle = colorA;
  for (let x = -size; x < size * 2; x += period) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x + period / 2, 0);
    ctx.lineTo(x + period / 2 + size, size);
    ctx.lineTo(x + size, size);
    ctx.closePath();
    ctx.fill();
  }
  // subtle wear
  const rnd = seededRand(77);
  for (let i = 0; i < 500; i++) {
    ctx.fillStyle = rnd() > 0.5 ? 'rgba(0,0,0,0.08)' : 'rgba(255,255,255,0.06)';
    ctx.fillRect(rnd() * size, rnd() * size, 1 + rnd() * 3, 1 + rnd() * 2);
  }
  return canvasTex(c);
}

/** Dark run-panel with orange chevrons pointing along +U. */
function makeChevronTex(): THREE.CanvasTexture {
  const size = 512;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#0b0d12';
  ctx.fillRect(0, 0, size, size);
  // panel seams
  ctx.strokeStyle = 'rgba(255,255,255,0.07)';
  ctx.lineWidth = 3;
  for (let i = 0; i <= size; i += 128) {
    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(size, i);
    ctx.stroke();
  }
  // chevrons
  ctx.strokeStyle = '#ff5a1a';
  ctx.lineWidth = 26;
  ctx.lineJoin = 'miter';
  ctx.lineCap = 'butt';
  for (let col = 0; col < 2; col++) {
    for (let row = 0; row < 2; row++) {
      const cx = col * 256 + 128;
      const cy = row * 256 + 128;
      ctx.beginPath();
      ctx.moveTo(cx - 56, cy - 84);
      ctx.lineTo(cx + 44, cy);
      ctx.lineTo(cx - 56, cy + 84);
      ctx.stroke();
    }
  }
  // inner hot line
  ctx.strokeStyle = '#ffd0a0';
  ctx.lineWidth = 5;
  for (let col = 0; col < 2; col++) {
    for (let row = 0; row < 2; row++) {
      const cx = col * 256 + 128;
      const cy = row * 256 + 128;
      ctx.beginPath();
      ctx.moveTo(cx - 56, cy - 84);
      ctx.lineTo(cx + 44, cy);
      ctx.lineTo(cx - 56, cy + 84);
      ctx.stroke();
    }
  }
  return canvasTex(c);
}

/** Cyan speed-pad surface: arrow chevrons on dark metal. */
function makeArrowTex(): THREE.CanvasTexture {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#061018';
  ctx.fillRect(0, 0, size, size);
  ctx.strokeStyle = '#25d6ff';
  ctx.lineWidth = 16;
  ctx.lineJoin = 'miter';
  for (let k = 0; k < 2; k++) {
    const y = 60 + k * 128;
    ctx.beginPath();
    ctx.moveTo(40, y + 46);
    ctx.lineTo(128, y);
    ctx.lineTo(216, y + 46);
    ctx.stroke();
  }
  return canvasTex(c);
}

export class MaterialLibrary {
  private loader = new THREE.TextureLoader();
  private sets = new Map<TexName, TexSet>();
  private mats = new Map<string, THREE.MeshStandardMaterial>();
  private pulses: Array<{ mat: THREE.MeshStandardMaterial; base: number; amp: number; speed: number; phase: number }> = [];
  private proc = new Map<string, THREE.Texture>();
  private ready = false;

  async load(): Promise<void> {
    if (this.ready) return;
    const names: TexName[] = ['concrete', 'concrete_dirty', 'metal_dark', 'metal_plates'];
    await Promise.all(
      names.map(async (n) => {
        const base = `${import.meta.env.BASE_URL}textures/${n}/`;
        const [color, normal, rough] = await Promise.all([
          this.loader.loadAsync(base + 'color.jpg'),
          this.loader.loadAsync(base + 'normal.jpg'),
          this.loader.loadAsync(base + 'rough.jpg'),
        ]);
        color.colorSpace = THREE.SRGBColorSpace;
        normal.colorSpace = THREE.NoColorSpace;
        rough.colorSpace = THREE.NoColorSpace;
        for (const t of [color, normal, rough]) {
          t.wrapS = t.wrapT = THREE.RepeatWrapping;
          t.anisotropy = 4;
          t.userData.shared = true;
        }
        this.sets.set(n, { color, normal, rough });
      }),
    );
    this.ready = true;
  }

  private procTex(kind: 'stripe' | 'hazard' | 'chevron' | 'arrows'): THREE.Texture {
    let t = this.proc.get(kind);
    if (!t) {
      if (kind === 'stripe') t = makeStripeTex('#e8b422', '#14161c');
      else if (kind === 'hazard') t = makeStripeTex('#e23a2a', '#f0e6da', 6);
      else if (kind === 'chevron') t = makeChevronTex();
      else t = makeArrowTex();
      t.userData.shared = true;
      this.proc.set(kind, t);
    }
    return t;
  }

  /** World-space UV scale (UV units per metre) for a material name. */
  uvScale(name: string): number {
    const r = RECIPES[name] as RecipeFull | undefined;
    return r?.uv ?? 1 / 2.6;
  }

  materialFor(name: string, src: THREE.MeshStandardMaterial | null): THREE.MeshStandardMaterial {
    const hit = this.mats.get(name);
    if (hit) return hit;

    const recipe = (RECIPES[name] ?? {}) as RecipeFull;
    let mat: THREE.MeshStandardMaterial;
    if (recipe.tex || recipe.stripe || recipe.hazardStripe || recipe.chevron || recipe.arrows) {
      mat = new THREE.MeshStandardMaterial({
        color: recipe.color ?? 0xffffff,
        metalness: recipe.metal ?? 0.1,
        roughness: recipe.rough ?? 1.0,
        vertexColors: true,
      });
      if (recipe.tex) {
        const s = this.sets.get(recipe.tex);
        if (s) {
          mat.map = s.color;
          mat.normalMap = s.normal;
          mat.roughnessMap = s.rough;
          mat.normalScale.set(0.85, 0.85);
        }
      }
      if (recipe.stripe) {
        mat.map = this.procTex('stripe');
        mat.roughness = recipe.rough ?? 0.6;
      }
      if (recipe.hazardStripe) {
        mat.map = this.procTex('hazard');
        mat.roughness = recipe.rough ?? 0.55;
      }
      if (recipe.chevron) {
        mat.map = this.procTex('chevron');
        mat.emissiveMap = this.procTex('chevron');
      }
      if (recipe.arrows) {
        mat.map = this.procTex('arrows');
        mat.emissiveMap = this.procTex('arrows');
      }
      if (recipe.emissive !== undefined) {
        mat.emissive.setHex(recipe.emissive);
        mat.emissiveIntensity = recipe.emissiveIntensity ?? 1;
      }
    } else {
      // Emissive / plain recipe, or unknown material → clone source look.
      const color = recipe.color ?? (src ? src.color.getHex() : 0x888888);
      const metal = recipe.metal ?? (src ? src.metalness : 0.2);
      const rough = recipe.rough ?? (src ? src.roughness : 0.7);
      const emissive = recipe.emissive ?? (src && src.emissiveIntensity > 0 ? src.emissive.getHex() : 0x000000);
      const ei = recipe.emissiveIntensity ?? (src && src.emissiveIntensity > 0 ? 1.7 : 0);
      mat = new THREE.MeshStandardMaterial({
        color,
        metalness: Math.min(1, metal),
        roughness: Math.min(1, rough),
        emissive,
        emissiveIntensity: ei,
        vertexColors: true,
      });
      if (recipe.doubleSided || src?.side === THREE.DoubleSide) mat.side = THREE.DoubleSide;
      // preserve transparency of special GLB volumes (lowgrav, etc.)
      if (src && (src.transparent || src.opacity < 1)) {
        mat.transparent = true;
        mat.opacity = src.opacity;
        mat.depthWrite = false;
      }
    }

    if (recipe.pulse) {
      this.pulses.push({
        mat,
        base: recipe.emissiveIntensity ?? 1.8,
        amp: recipe.pulse,
        speed: 1.6 + (this.pulses.length % 5) * 0.31,
        phase: this.pulses.length * 1.71,
      });
    }

    mat.name = name;
    mat.userData.shared = true;
    this.mats.set(name, mat);
    return mat;
  }

  /** Sinkronkan pulse emissive dengan waktu game. */
  tick(time: number): void {
    for (const p of this.pulses) {
      p.mat.emissiveIntensity = p.base + Math.sin(time * p.speed + p.phase) * p.amp;
    }
  }

  get pulseCount(): number {
    return this.pulses.length;
  }
}
