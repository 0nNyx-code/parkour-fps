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
