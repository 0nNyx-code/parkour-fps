import * as THREE from 'three';

/**
 * Pool sprite debu landing (visual saja, tanpa collider).
 * Tiap sprite dapat material clone sendiri agar opacity-nya bebas,
 * tetapi tekstur radial lembutnya dishare satu untuk semua pool.
 */

const POOL_SIZE = 14;
const DURATION = 0.45;
const START_SCALE = 0.5;
const END_SCALE = 1.7;
const MAX_OPACITY = 0.4;
const RISE = 0.4;

let sharedDustTexture: THREE.Texture | null = null;
function getDustTexture(): THREE.Texture {
  if (sharedDustTexture) return sharedDustTexture;
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.4, 'rgba(255,255,255,0.5)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  sharedDustTexture = new THREE.CanvasTexture(c);
  sharedDustTexture.colorSpace = THREE.SRGBColorSpace;
  return sharedDustTexture;
}

/* ---------------- AmbientMotes: debu melayang di sekitar pemain ---------------- */

const MOTE_COUNT = 140;
const MOTE_HALF_X = 13;
const MOTE_HALF_Y = 5;
const MOTE_HALF_Z = 13;

/** PRNG seeded lokal (mulberry32) agar pola drift konsisten antar-run. */
function mulberry32(seedStart: number): () => number {
  let s = seedStart >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

let sharedMoteTexture: THREE.Texture | null = null;
function getMoteTexture(): THREE.Texture {
  if (sharedMoteTexture) return sharedMoteTexture;
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.4, 'rgba(255,255,255,0.45)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  sharedMoteTexture = new THREE.CanvasTexture(c);
  sharedMoteTexture.colorSpace = THREE.SRGBColorSpace;
  return sharedMoteTexture;
}

/** Wrap satu nilai sumbu ke rentang [-half, half) dengan modulo manual. */
function wrapMote(v: number, half: number): number {
  const span = half * 2;
  return ((((v + half) % span) + span) % span) - half;
}

export class AmbientMotes {
  private readonly points: THREE.Points;
  private readonly material: THREE.PointsMaterial;
  private readonly velocities: Float32Array;

  constructor(scene: THREE.Scene) {
    const rnd = mulberry32(0x9e3779b9);
    const positions = new Float32Array(MOTE_COUNT * 3);
    this.velocities = new Float32Array(MOTE_COUNT * 3);
    for (let i = 0; i < MOTE_COUNT; i++) {
      const i3 = i * 3;
      positions[i3] = (rnd() * 2 - 1) * MOTE_HALF_X;
      positions[i3 + 1] = (rnd() * 2 - 1) * MOTE_HALF_Y;
      positions[i3 + 2] = (rnd() * 2 - 1) * MOTE_HALF_Z;
      this.velocities[i3] = (rnd() * 2 - 1) * 0.35;
      this.velocities[i3 + 1] = -0.15 + rnd() * 0.4;
      this.velocities[i3 + 2] = (rnd() * 2 - 1) * 0.35;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    this.material = new THREE.PointsMaterial({
      map: getMoteTexture(),
      color: 0xffffff,
      size: 0.14,
      transparent: true,
      opacity: 0.5,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.points = new THREE.Points(geo, this.material);
    this.points.frustumCulled = false;
    this.points.renderOrder = 6;
    scene.add(this.points);
  }

  setColor(hex: number): void {
    this.material.color.setHex(hex);
  }

  update(dt: number, focus: THREE.Vector3): void {
    this.points.position.copy(focus);
    this.points.position.y += 2;
    const attr = this.points.geometry.getAttribute('position') as THREE.BufferAttribute;
    const pos = attr.array as Float32Array;
    for (let i = 0; i < MOTE_COUNT; i++) {
      const i3 = i * 3;
      pos[i3] = wrapMote(pos[i3] + this.velocities[i3] * dt, MOTE_HALF_X);
      pos[i3 + 1] = wrapMote(pos[i3 + 1] + this.velocities[i3 + 1] * dt, MOTE_HALF_Y);
      pos[i3 + 2] = wrapMote(pos[i3 + 2] + this.velocities[i3 + 2] * dt, MOTE_HALF_Z);
    }
    attr.needsUpdate = true;
  }
}

interface DustSprite {
  sprite: THREE.Sprite;
  material: THREE.SpriteMaterial;
  active: boolean;
  life: number;
  strength: number;
  baseY: number;
  /** Nomor urut spawn terakhir — untuk memilih sprite idle tertua. */
  lastUsed: number;
}

export class DustPool {
  private readonly items: DustSprite[] = [];
  private spawnCounter = 0;

  constructor(scene: THREE.Scene) {
    const base = new THREE.SpriteMaterial({
      map: getDustTexture(),
      color: 0xe9ddc4,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.NormalBlending,
    });
    for (let i = 0; i < POOL_SIZE; i++) {
      const material = base.clone();
      const sprite = new THREE.Sprite(material);
      sprite.visible = false;
      sprite.renderOrder = 6;
      scene.add(sprite);
      this.items.push({
        sprite,
        material,
        active: false,
        life: 0,
        strength: 1,
        baseY: 0,
        lastUsed: 0,
      });
    }
  }

  spawn(pos: THREE.Vector3, strength = 1): void {
    // Ambil sprite idle tertua; bila semua sibuk, curi yang paling lama dipakai.
    let pick: DustSprite | null = null;
    for (const item of this.items) {
      if (item.active) continue;
      if (!pick || item.lastUsed < pick.lastUsed) pick = item;
    }
    if (!pick) {
      pick = this.items[0];
      for (const item of this.items) {
        if (item.lastUsed < pick.lastUsed) pick = item;
      }
    }
    pick.active = true;
    pick.life = 0;
    pick.strength = strength;
    pick.lastUsed = ++this.spawnCounter;
    pick.sprite.position.set(
      pos.x + (Math.random() - 0.5) * 0.3,
      pos.y + (Math.random() - 0.5) * 0.15,
      pos.z + (Math.random() - 0.5) * 0.3,
    );
    pick.baseY = pick.sprite.position.y;
    pick.sprite.scale.setScalar(START_SCALE * strength);
    pick.material.opacity = MAX_OPACITY;
    pick.sprite.visible = true;
  }

  update(dt: number): void {
    for (const item of this.items) {
      if (!item.active) continue;
      item.life += dt;
      const t = item.life / DURATION;
      if (t >= 1) {
        item.active = false;
        item.sprite.visible = false;
        item.material.opacity = 0;
        continue;
      }
      item.material.opacity = (1 - t) * MAX_OPACITY;
      const scale = THREE.MathUtils.lerp(START_SCALE, END_SCALE, t) * item.strength;
      item.sprite.scale.setScalar(scale);
      item.sprite.position.y = item.baseY + RISE * t;
    }
  }
}

/** Speed streaks: soft points trailing opposite the velocity at high speed. */
export class SpeedStreaks {
  private static readonly COUNT = 18;
  private static readonly PER = 6;
  private readonly points: THREE.Points;
  private readonly material: THREE.PointsMaterial;
  private readonly offsets: Float32Array;

  constructor(scene: THREE.Scene) {
    const total = SpeedStreaks.COUNT * SpeedStreaks.PER;
    this.offsets = new Float32Array(SpeedStreaks.COUNT * 3);
    const colors = new Float32Array(total * 3);
    const rnd = mulberry32(0x51ab);
    for (let s = 0; s < SpeedStreaks.COUNT; s++) {
      this.offsets[s * 3] = (rnd() * 2 - 1) * 7;
      this.offsets[s * 3 + 1] = (rnd() * 2 - 1) * 4;
      this.offsets[s * 3 + 2] = (rnd() * 2 - 1) * 7;
      for (let p = 0; p < SpeedStreaks.PER; p++) {
        const f = 1 - p / SpeedStreaks.PER;
        const idx = (s * SpeedStreaks.PER + p) * 3;
        colors[idx] = f;
        colors[idx + 1] = f * 0.92;
        colors[idx + 2] = f * 0.8;
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(total * 3), 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    this.material = new THREE.PointsMaterial({
      map: getDustTexture(),
      size: 0.16,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexColors: true,
    });
    this.points = new THREE.Points(geo, this.material);
    this.points.frustumCulled = false;
    this.points.renderOrder = 6;
    scene.add(this.points);
  }

  update(dt: number, focus: THREE.Vector3, vel: THREE.Vector3): void {
    const speed = Math.hypot(vel.x, vel.z);
    const target = THREE.MathUtils.clamp((speed - 7.5) / 5.5, 0, 1) * 0.85;
    this.material.opacity += (target - this.material.opacity) * Math.min(1, dt * 6);
    this.points.visible = this.material.opacity > 0.02;
    if (!this.points.visible) return;
    this.points.position.copy(focus);
    const inv = speed > 0.01 ? 1 / speed : 0;
    const dx = vel.x * inv;
    const dz = vel.z * inv;
    const dy = vel.y * inv * 0.4;
    const wrap = (v: number, h: number): number => {
      const r = ((v % (h * 2)) + h * 3) % (h * 2) - h;
      return r;
    };
    const attr = this.points.geometry.getAttribute('position') as THREE.BufferAttribute;
    const pos = attr.array as Float32Array;
    for (let s = 0; s < SpeedStreaks.COUNT; s++) {
      const i3 = s * 3;
      this.offsets[i3] = wrap(this.offsets[i3] - vel.x * dt, 7);
      this.offsets[i3 + 1] = wrap(this.offsets[i3 + 1] - vel.y * dt * 0.4, 4);
      this.offsets[i3 + 2] = wrap(this.offsets[i3 + 2] - vel.z * dt, 7);
      for (let p = 0; p < SpeedStreaks.PER; p++) {
        const idx = (s * SpeedStreaks.PER + p) * 3;
        pos[idx] = this.offsets[i3] - dx * p * 0.35;
        pos[idx + 1] = this.offsets[i3 + 1] - dy * p * 0.35;
        pos[idx + 2] = this.offsets[i3 + 2] - dz * p * 0.35;
      }
    }
    attr.needsUpdate = true;
  }
}
