/**
 * Level.ts — loader GLB level Sculta + klasifikasi part + detail visual
 * (tekstur prosedural, vertex AO, fake glow, decor), plus penggabungan draw
 * call statis saat load (culling draw-call, lihat GeometryMerge.ts).
 */
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { LaserConfig, LevelConfig, MoverConfig } from './levels';
import { buildDecor } from './Decor';
import type { DecorAnimation, DecorKind } from './Decor';
import { mergeContainerMeshes } from './GeometryMerge';

/** Prefix node yang bergerak saat runtime (tidak boleh di-merge). */
function isDynamicPart(name: string): boolean {
  return (
    name.startsWith('mover_') ||
    name.startsWith('hazard_') ||
    name.startsWith('crumble_') ||
    name.startsWith('orb_') ||
    name.startsWith('laser_')
  );
}

export interface SolidCollider {
  name: string;
  box: THREE.Box3;
}

export interface Mover {
  name: string;
  mesh: THREE.Object3D;
  /** Dynamic box: this exact Box3 instance lives in the player collider
   *  list and is mutated per tick as the platform moves. */
  box: THREE.Box3;
  baseBox: THREE.Box3;
  basePos: THREE.Vector3;
  cfg: MoverConfig;
  prevOffset: number;
  /** Movement applied this frame (for carrying the player). */
  delta: THREE.Vector3;
}

export interface PadTrigger {
  name: string;
  kind: 'jump' | 'boost';
  box: THREE.Box3;
  cooldownUntil: number;
}

export interface Pickup {
  name: string;
  mesh: THREE.Object3D;
  center: THREE.Vector3;
  basePos: THREE.Vector3;
  phase: number;
  collected: boolean;
}

export interface Hazard {
  name: string;
  group: THREE.Group;
  pivot: THREE.Vector3;
  /** Shrunk half-extents (≈80% of visual) for the OBB point test. */
  half: THREE.Vector3;
  speed: number;
}

export interface GravityZone {
  name: string;
  box: THREE.Box3;
  scale: number;
}

export interface Laser {
  name: string;
  mesh: THREE.Mesh;
  box: THREE.Box3;
  material: THREE.MeshStandardMaterial;
  cfg: LaserConfig;
}

export type CrumbleState = 'idle' | 'warn' | 'falling' | 'hidden';

export interface Crumble {
  name: string;
  mesh: THREE.Mesh;
  material: THREE.MeshStandardMaterial;
  /** Dynamic collider Box3 (shared with the player collider list). */
  box: THREE.Box3;
  baseBox: THREE.Box3;
  basePos: THREE.Vector3;
  state: CrumbleState;
  timer: number;
  fallVel: number;
}

export interface LevelData {
  root: THREE.Object3D;
  /** Fake-glow sprites/shells group (hidden by adaptive quality tiers). */
  glows: THREE.Group;
  /** Static solids + dynamic mover/crumble boxes (shared refs). */
  colliders: SolidCollider[];
  movers: Mover[];
  pickups: Pickup[];
  jumpPads: PadTrigger[];
  boostPads: PadTrigger[];
  hazards: Hazard[];
  gravityZones: GravityZone[];
  lasers: Laser[];
  crumbles: Crumble[];
  checkpoints: Map<string, THREE.Vector3>;
  checkpointBoxes: Map<string, THREE.Box3>;
  /** Animasi prop dekoratif (spin radar, sway palem, bob); di-drive main.ts. */
  animations: DecorAnimation[];
  /** Material beacon prop (pulse sinkron dari main.ts). */
  beaconMats: THREE.MeshStandardMaterial[];
  finishBox: THREE.Box3 | null;
  spawn: THREE.Vector3;
  totalOrbs: number;
}

export function disposeLevel(root: THREE.Object3D): void {
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();
  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      geometries.add(obj.geometry);
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) materials.add(m);
    }
  });
  // Material/geometri bersama milik Decor.ts (dipakai lintas level) tidak
  // boleh di-dispose; cek flag userData.shared.
  for (const g of geometries) {
    if (!g.userData.shared) g.dispose();
  }
  for (const m of materials) {
    if (!m.userData.shared) m.dispose();
  }
}

let sharedGlowTexture: THREE.Texture | null = null;
function getGlowTexture(): THREE.Texture {
  if (sharedGlowTexture) return sharedGlowTexture;
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.35, 'rgba(255,255,255,0.45)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  sharedGlowTexture = new THREE.CanvasTexture(c);
  sharedGlowTexture.colorSpace = THREE.SRGBColorSpace;
  return sharedGlowTexture;
}

const glowSpriteMaterials = new Map<number, THREE.SpriteMaterial>();
function glowSpriteMaterial(hex: number, opacity: number): THREE.SpriteMaterial {
  const key = (hex << 8) | Math.round(opacity * 100);
  let m = glowSpriteMaterials.get(key);
  if (!m) {
    m = new THREE.SpriteMaterial({
      map: getGlowTexture(),
      color: hex,
      transparent: true,
      opacity,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    glowSpriteMaterials.set(key, m);
  }
  return m;
}

function seededRand(seedStart: number): () => number {
  let s = seedStart >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/** Selesaikan canvas jadi tekstur permukaan (wrap + repeat + sRGB). */
function toSurfaceTexture(c: HTMLCanvasElement, repeat: [number, number]): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeat[0], repeat[1]);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/** Procedural surface textures (made in-code, zero external assets). */
function makeSurfaceTexture(
  size: number,
  base: string,
  speckDark: string,
  speckLight: string,
  seams: boolean,
  repeat: [number, number] = [2, 2],
  opts?: { speckles?: number; blotches?: number; cracks?: boolean },
): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, size, size);
  const rnd = seededRand(size * 7 + 13);
  const speckleCount = opts?.speckles ?? Math.round(2600 * (size / 256) * (size / 256));
  for (let i = 0; i < speckleCount; i++) {
    ctx.fillStyle = rnd() > 0.5 ? speckDark : speckLight;
    ctx.globalAlpha = 0.05 + rnd() * 0.1;
    const r = 1 + rnd() * 2.2;
    ctx.fillRect(rnd() * size, rnd() * size, r, r);
  }
  const blotchCount = opts?.blotches ?? 14;
  for (let i = 0; i < blotchCount; i++) {
    ctx.fillStyle = speckDark;
    ctx.globalAlpha = 0.05 + rnd() * 0.05;
    ctx.beginPath();
    ctx.ellipse(rnd() * size, rnd() * size, 10 + rnd() * 30, 6 + rnd() * 18, rnd() * 3, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  if (opts?.cracks) {
    // Retakan garis tipis: polyline pendek seeded yang berbelok acak.
    ctx.strokeStyle = 'rgba(60,58,55,0.35)';
    ctx.lineWidth = 1.2;
    ctx.lineCap = 'round';
    for (let i = 0; i < 10; i++) {
      let x = rnd() * size;
      let y = rnd() * size;
      let ang = rnd() * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(x, y);
      const segs = 4 + Math.floor(rnd() * 4);
      for (let s = 0; s < segs; s++) {
        ang += (rnd() - 0.5) * 1.1;
        const step = 14 + rnd() * 30;
        x += Math.cos(ang) * step;
        y += Math.sin(ang) * step;
        ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
  }
  if (seams) {
    ctx.strokeStyle = 'rgba(40,38,36,0.35)';
    ctx.lineWidth = 2;
    ctx.strokeRect(1, 1, size - 2, size - 2);
    ctx.beginPath();
    ctx.moveTo(size / 2, 0);
    ctx.lineTo(size / 2, size);
    ctx.moveTo(0, size / 2);
    ctx.lineTo(size, size / 2);
    ctx.stroke();
  }
  return toSurfaceTexture(c, repeat);
}

/** Stripes diagonal 45° yang tileable (periode 64 membagi tepat 256). */
function makeStripeTexture(size: number, colorA: string, colorB: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = colorB;
  ctx.fillRect(0, 0, size, size);
  const period = 64;
  const band = period / 2;
  ctx.fillStyle = colorA;
  for (let x = -size; x < size * 2; x += period) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x + band, 0);
    ctx.lineTo(x + band + size, size);
    ctx.lineTo(x + size, size);
    ctx.closePath();
    ctx.fill();
  }
  return toSurfaceTexture(c, [2, 2]);
}

/**
 * Chevron wallrun: jalur V menunjuk +x berulang di atas putih polos.
 * Repeat khusus (8,1) — instance ini satu-satunya yang repeat-x 8.
 */
function makeChevronTexture(): THREE.CanvasTexture {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, size, size);
  ctx.strokeStyle = 'rgba(150,60,10,0.55)';
  ctx.lineWidth = 10;
  ctx.lineJoin = 'miter';
  ctx.lineCap = 'square';
  for (let row = 0; row < 4; row++) {
    const cy = 32 + row * 64;
    for (let col = 0; col < 4; col++) {
      const x = col * 64 + 10;
      ctx.beginPath();
      ctx.moveTo(x, cy - 24);
      ctx.lineTo(x + 28, cy);
      ctx.lineTo(x, cy + 24);
      ctx.stroke();
    }
  }
  return toSurfaceTexture(c, [8, 1]);
}

/** Papan horizontal untuk crate: garis papan gelap tiap 64px + grain kayu. */
function makePlankTexture(): THREE.CanvasTexture {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#cbb89a';
  ctx.fillRect(0, 0, size, size);
  const rnd = seededRand(size * 11 + 7);
  // Variasi tint per papan (pita tinggi 64).
  for (let row = 0; row < 4; row++) {
    ctx.fillStyle = rnd() > 0.5 ? 'rgba(255,255,255,0.06)' : 'rgba(80,60,35,0.07)';
    ctx.fillRect(0, row * 64, size, 64);
  }
  // Grain kayu: coretan horizontal pendek seeded.
  for (let i = 0; i < 220; i++) {
    ctx.strokeStyle = rnd() > 0.5 ? 'rgba(110,82,48,0.18)' : 'rgba(240,226,198,0.2)';
    ctx.lineWidth = 1 + rnd() * 1.4;
    const y = rnd() * size;
    const x = rnd() * size;
    const len = 14 + rnd() * 46;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + len, y + (rnd() - 0.5) * 3);
    ctx.stroke();
  }
  // Speckles kayu halus.
  for (let i = 0; i < 700; i++) {
    ctx.fillStyle = rnd() > 0.5 ? 'rgba(100,76,44,0.16)' : 'rgba(245,234,210,0.16)';
    ctx.fillRect(rnd() * size, rnd() * size, 1 + rnd() * 2, 1 + rnd() * 1.5);
  }
  // Garis antar-papan gelap tiap 64px + satu sambungan vertikal per papan.
  ctx.strokeStyle = 'rgba(78,58,34,0.85)';
  ctx.lineWidth = 3;
  for (let y = 0; y <= size; y += 64) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(size, y);
    ctx.stroke();
  }
  ctx.lineWidth = 2;
  for (let row = 0; row < 4; row++) {
    const x = ((row * 97 + 53) % size);
    ctx.beginPath();
    ctx.moveTo(x, row * 64);
    ctx.lineTo(x, row * 64 + 64);
    ctx.stroke();
  }
  return toSurfaceTexture(c, [2, 2]);
}

let concreteSurfaceTex: THREE.Texture | null = null;
let darkSurfaceTex: THREE.Texture | null = null;
let wallrunSurfaceTex: THREE.Texture | null = null;
let moverSurfaceTex: THREE.Texture | null = null;
let hazardSurfaceTex: THREE.Texture | null = null;
let crateSurfaceTex: THREE.Texture | null = null;
function surfaceTextureFor(materialName: string): THREE.Texture | null {
  if (materialName === 'concrete') {
    // 512px terang + retakan seeded + seams. Material GLB mengalikan warna
    // aslinya, jadi base sengaja terang agar hasil tidak gelap.
    concreteSurfaceTex ??= makeSurfaceTexture(512, '#d6d7d9', '#8f9296', '#f2f2f0', true, [2, 2], {
      cracks: true,
    });
    return concreteSurfaceTex;
  }
  if (materialName === 'dark') {
    // Tetap terang-sedang (#9a9c9f): material 'dark' di GLB kini berwarna
    // putih terang, jadi tekstur yang mengalikan harus tetap terbaca.
    darkSurfaceTex ??= makeSurfaceTexture(512, '#9a9c9f', '#5f6165', '#b9bbbd', false, [2, 2], {
      speckles: 14000,
      blotches: 26,
    });
    return darkSurfaceTex;
  }
  if (materialName === 'wallrun') {
    wallrunSurfaceTex ??= makeChevronTexture();
    return wallrunSurfaceTex;
  }
  if (materialName === 'mover') {
    moverSurfaceTex ??= makeStripeTexture(256, '#f2c230', '#333333');
    return moverSurfaceTex;
  }
  if (materialName === 'hazard') {
    hazardSurfaceTex ??= makeStripeTexture(256, '#d92b2b', '#f2f2f2');
    return hazardSurfaceTex;
  }
  if (materialName === 'crate') {
    crateSurfaceTex ??= makePlankTexture();
    return crateSurfaceTex;
  }
  return null;
}

function cloneMaterial(mesh: THREE.Mesh): THREE.MeshStandardMaterial {
  const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
  const cloned = (mats[0] as THREE.MeshStandardMaterial).clone();
  mesh.material = cloned;
  return cloned;
}

/**
 * Loads a Sculta-exported level GLB and classifies its named parts:
 * - cp_*        checkpoints (any count)
 * - finish_pad  finish trigger (also solid)
 * - mover_*     moving platforms (dynamic colliders, config in levels.ts)
 * - jumppad_*   launch pads (solid + trigger)
 * - boost_*     speed pads (solid + trigger)
 * - hazard_*    spinning bars (pivot group + OBB point test)
 * - laser_*     timed laser gates (trigger only, cloned material for blink)
 * - lowgrav_*   gravity trigger volumes (not solid)
 * - crumble_*   crumbling platforms (temporal solid, cloned material)
 * - orb_*       pickups (no collider)
 * - bg_*        background mass (visual-only: no collider/trigger)
 * - everything else: static solid
 *
 * Sculta is Z-up; its GLB export already converts to Y-up [x, z, -y].
 */
export async function loadLevel(
  scene: THREE.Scene,
  cfg: LevelConfig,
): Promise<LevelData> {
  const loader = new GLTFLoader();
  const url = `${import.meta.env.BASE_URL}${cfg.glb}`;
  const gltf = await loader.loadAsync(url);
  const root = gltf.scene;
  scene.add(root);
  root.updateMatrixWorld(true);

  // README #7 (safety): bila GLB lama masih membawa blok kotak raksasa di
  // bawah/samping course, buang sebelum render.
  const legacyBlocks: THREE.Object3D[] = [];
  root.traverse((obj) => {
    if (obj.name.startsWith('bg_tower_') || obj.name.startsWith('bg_side_')) {
      legacyBlocks.push(obj);
    }
  });
  for (const o of legacyBlocks) o.removeFromParent();

  interface Found {
    name: string;
    mesh: THREE.Mesh;
    box: THREE.Box3;
  }
  const found: Found[] = [];
  const brightenWhite = new THREE.Color(0xffffff);
  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    const n = obj.name;
    // Selective shadow casting (perf): flat FX/trigger pads and bg_*
    // background mass do not cast; receivers skip tiny FX volumes.
    const flatFx =
      n.startsWith('bg_') ||
      n.startsWith('laser_') ||
      n.startsWith('cp_') ||
      n.startsWith('finish_') ||
      n.startsWith('start_') ||
      n.startsWith('boost_') ||
      n.startsWith('jumppad_');
    obj.castShadow =
      !flatFx && !n.startsWith('orb_') && !n.startsWith('lowgrav_');
    obj.receiveShadow =
      !n.startsWith('orb_') && !n.startsWith('lowgrav_') && !n.startsWith('laser_');
    const mats0 = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (const m of mats0) {
      const sm = m as THREE.MeshStandardMaterial;
      // Brighten near-black standard materials toward white (hitam pekat tak
      // terbaca di scene senja). Harus SEBELUM tekstur prosedural dipasang.
      if (sm.emissive && sm.emissive.getHex() === 0 && sm.color) {
        const c = sm.color;
        const luminance = 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
        if (luminance < 0.05) c.lerp(brightenWhite, 0.88);
      }
      const tex = surfaceTextureFor(sm.name);
      if (tex && !sm.map) {
        sm.map = tex;
        sm.needsUpdate = true;
      }
    }
    // Baked-style vertex AO: sky-facing verts full bright, sides/bottom
    // dimmed — cheap contact depth without an SSAO pass.
    const geo = obj.geometry;
    if (!geo.getAttribute('color')) {
      const nrm = geo.getAttribute('normal');
      if (nrm) {
        const cols = new Float32Array(nrm.count * 3);
        for (let vi = 0; vi < nrm.count; vi++) {
          const ao = 0.66 + 0.34 * Math.max(0, Math.min(1, nrm.getY(vi)));
          cols[vi * 3] = ao;
          cols[vi * 3 + 1] = ao;
          cols[vi * 3 + 2] = ao;
        }
        geo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
      }
    }
    for (const m of mats0) {
      const sm = m as THREE.MeshStandardMaterial;
      if (!sm.vertexColors) {
        sm.vertexColors = true;
        sm.needsUpdate = true;
      }
    }
    obj.updateWorldMatrix(true, false);
    const box = new THREE.Box3().setFromObject(obj, true);
    found.push({ name: obj.name, mesh: obj, box });
  });

  // Fake-glow base: push emissive fixtures brighter (still saturated under
  // ACES) so additive halos read as bloom on low-end GPUs. Boost hanya sekali
  // per material — material GLB dishare banyak node, tanpa guard ini
  // intensitasnya mentok cap 3.0 alih-alih tepat ×1.6.
  const boostedEmissive = new Set<THREE.Material>();
  for (const f of found) {
    const mats = Array.isArray(f.mesh.material) ? f.mesh.material : [f.mesh.material];
    for (const m of mats) {
      if (boostedEmissive.has(m)) continue;
      boostedEmissive.add(m);
      const sm = m as THREE.MeshStandardMaterial;
      if (sm.emissiveIntensity > 0) {
        sm.emissiveIntensity = Math.min(3, sm.emissiveIntensity * 1.6);
      }
    }
  }

  console.info(
    `[Level ${cfg.id}] parts:`,
    found.map((f) => f.name).join(', '),
  );

  const statics: SolidCollider[] = [];
  const movers: Mover[] = [];
  const pickups: Pickup[] = [];
  const jumpPads: PadTrigger[] = [];
  const boostPads: PadTrigger[] = [];
  const hazards: Hazard[] = [];
  const gravityZones: GravityZone[] = [];
  const lasers: Laser[] = [];
  const crumbles: Crumble[] = [];
  const checkpoints = new Map<string, THREE.Vector3>();
  const checkpointBoxes = new Map<string, THREE.Box3>();
  let finishBox: THREE.Box3 | null = null;

  found.forEach((entry, index) => {
    const { name, mesh, box } = entry;
    // bg_*: massa latar visual-only (menara bawah platform, gedung sisi dekor
    // di z=-5, skirt) — TIDAK pernah jadi collider/trigger. Kontrak baru
    // upgrade aset 2026-12-14 menggantikan safety_floor yang dihapus total.
    if (name.startsWith('bg_')) {
      return;
    }
    if (name.startsWith('orb_')) {
      pickups.push({
        name,
        mesh,
        center: box.getCenter(new THREE.Vector3()),
        basePos: mesh.position.clone(),
        phase: index * 1.37,
        collected: false,
      });
      return;
    }
    if (name.startsWith('mover_')) {
      const moverCfg = cfg.movers.find((m) => m.name === name);
      if (moverCfg) {
        movers.push({
          name,
          mesh,
          box,
          baseBox: box.clone(),
          basePos: mesh.position.clone(),
          cfg: moverCfg,
          prevOffset: 0,
          delta: new THREE.Vector3(),
        });
        return;
      }
    }
    if (name.startsWith('hazard_')) {
      const pivot = box.getCenter(new THREE.Vector3());
      const group = new THREE.Group();
      group.name = `${name}_pivot`;
      group.position.copy(pivot);
      root.add(group);
      group.attach(mesh);
      const size = box.getSize(new THREE.Vector3());
      hazards.push({
        name,
        group,
        pivot,
        half: new THREE.Vector3(
          (size.x / 2) * 0.8,
          (size.y / 2) * 0.8,
          (size.z / 2) * 0.8,
        ),
        speed: cfg.hazards[name]?.speed ?? 1.5,
      });
      return;
    }
    if (name.startsWith('lowgrav_')) {
      gravityZones.push({
        name,
        box,
        scale: cfg.lowGrav?.[name] ?? 0.4,
      });
      return;
    }
    if (name.startsWith('laser_')) {
      const material = cloneMaterial(mesh);
      material.transparent = true;
      lasers.push({
        name,
        mesh,
        box,
        material,
        cfg: cfg.lasers?.[name] ?? { period: 2.4, onTime: 1.5, phase: 0 },
      });
      return;
    }
    if (name.startsWith('crumble_')) {
      const material = cloneMaterial(mesh);
      material.transparent = true;
      crumbles.push({
        name,
        mesh,
        material,
        box,
        baseBox: box.clone(),
        basePos: mesh.position.clone(),
        state: 'idle',
        timer: 0,
        fallVel: 0,
      });
      return;
    }

    statics.push({ name, box });
    if (name.startsWith('jumppad_')) {
      jumpPads.push({ name, kind: 'jump', box, cooldownUntil: 0 });
    } else if (name.startsWith('boost_')) {
      boostPads.push({ name, kind: 'boost', box, cooldownUntil: 0 });
    }
    if (name.startsWith('cp_')) {
      const center = box.getCenter(new THREE.Vector3());
      checkpoints.set(
        name,
        new THREE.Vector3(center.x, box.max.y + 0.02, center.z),
      );
      checkpointBoxes.set(name, box);
    }
    if (name === 'finish_pad') finishBox = box;
  });

  // Static meshes never recompose their local matrix (dynamic classes keep
  // matrixAutoUpdate=true: movers, hazards, crumbles, orbs, lasers).
  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    const n = obj.name;
    const dynamic =
      n.startsWith('mover_') ||
      n.startsWith('hazard_') ||
      n.startsWith('crumble_') ||
      n.startsWith('orb_') ||
      n.startsWith('laser_');
    if (!dynamic) obj.matrixAutoUpdate = false;
  });

  // Fake glow: additive sprites for point fixtures + halo shells for the
  // long emissive wall-run strips. One group, toggled by adaptive tiers.
  const glows = new THREE.Group();
  glows.name = 'glowFx';
  root.add(glows);
  const meshByName = new Map(found.map((f) => [f.name, f.mesh]));
  const emissiveHexOf = (mesh: THREE.Mesh | undefined, fallback: number): number => {
    if (!mesh) return fallback;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    const sm = mats[0] as THREE.MeshStandardMaterial;
    const e = sm.emissiveIntensity > 0 ? sm.emissive.getHex() : 0;
    return e !== 0 ? e : fallback;
  };
  const addGlowSprite = (
    center: THREE.Vector3,
    scale: number,
    hex: number,
    opacity: number,
  ): void => {
    const sp = new THREE.Sprite(glowSpriteMaterial(hex, opacity));
    sp.position.copy(center);
    sp.scale.setScalar(scale);
    sp.renderOrder = 5;
    glows.add(sp);
  };
  for (const p of pickups) {
    addGlowSprite(p.center, 1.5, emissiveHexOf(p.mesh as THREE.Mesh, 0x66d9ff), 0.32);
  }
  // Halo pad hanya untuk pad yang benar-benar berconfig (hindari halo di
  // platform beton boost_run L3/L8 yang tak berfungsi sebagai boost pad).
  for (const pad of jumpPads) {
    if (cfg.jumpPads[pad.name] === undefined) continue;
    const c = pad.box.getCenter(new THREE.Vector3());
    c.y += 0.9;
    addGlowSprite(c, 3.2, emissiveHexOf(meshByName.get(pad.name), 0xffa040), 0.3);
  }
  for (const pad of boostPads) {
    if (cfg.boostPads[pad.name] === undefined) continue;
    const c = pad.box.getCenter(new THREE.Vector3());
    c.y += 0.9;
    addGlowSprite(c, 3.2, emissiveHexOf(meshByName.get(pad.name), 0xffa040), 0.3);
  }
  for (const [name, center] of checkpoints) {
    const cpPos = center.clone();
    cpPos.y += 0.9;
    addGlowSprite(cpPos, 3.6, emissiveHexOf(meshByName.get(name), 0x2eff8a), 0.25);
  }
  const shellMaterials = new Map<number, THREE.MeshBasicMaterial>();
  for (const f of found) {
    // Shell HANYA untuk strip wall-run asli (material 'wallrun') — bukan
    // semua mesh berprefix wall_ (wall_entry/wall_land adalah beton).
    const mats = Array.isArray(f.mesh.material) ? f.mesh.material : [f.mesh.material];
    if (!mats.some((m) => m.name === 'wallrun')) continue;
    const hex = emissiveHexOf(f.mesh, 0xff6a1a);
    let sm = shellMaterials.get(hex);
    if (!sm) {
      sm = new THREE.MeshBasicMaterial({
        color: hex,
        transparent: true,
        opacity: 0.26,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      shellMaterials.set(hex, sm);
    }
    // Shell jadi CHILD mesh asli dengan kompensasi pusat geometri: geometri
    // Sculta tidak centered di origin node, jadi scaling sibling lama
    // menggeser shell sampai ±4,5 m. Transform lokal ini mengembang 1.12×
    // mengelilingi pusat geometri tepat di tempat aslinya.
    f.mesh.geometry.computeBoundingBox();
    const center =
      f.mesh.geometry.boundingBox?.getCenter(new THREE.Vector3()) ?? new THREE.Vector3();
    const shell = new THREE.Mesh(f.mesh.geometry, sm);
    shell.position.copy(center).multiplyScalar(-0.12);
    shell.scale.setScalar(1.12);
    shell.renderOrder = 4;
    shell.castShadow = false;
    shell.receiveShadow = false;
    f.mesh.add(shell);
  }

  // Culling draw-call: gabungkan seluruh mesh statis (pad, platform, bg_*)
  // per material + flag shadow. Mesh wallrun ber-child shell dilewati util.
  root.updateMatrixWorld(true);
  const mergeExclude = new Set<THREE.Object3D>([glows]);
  const mergedDrawsSaved = mergeContainerMeshes(root, {
    exclude: mergeExclude,
    skip: (m) => isDynamicPart(m.name) || m.name.startsWith('lowgrav_'),
    namePrefix: 'static',
  });
  if (mergedDrawsSaved > 0) {
    console.info(`[Level ${cfg.id}] merge: ${mergedDrawsSaved} draw call dihemat`);
  }

  const colliders: SolidCollider[] = [
    ...statics,
    ...movers.map((m) => ({ name: m.name, box: m.box })),
    ...crumbles.map((c) => ({ name: c.name, box: c.box })),
  ];

  // Prop dekoratif dari kode (Decor.ts): murni visual, tanpa collider.
  // basePos tiap animasi disegarkan SESUDAH positioning agar animasi
  // level-group (sway palem, bob) memakai posisi finalnya.
  const animations: DecorAnimation[] = [];
  const beaconMats: THREE.MeshStandardMaterial[] = [];
  for (const entry of cfg.decor ?? []) {
    const kind: DecorKind = entry.kind;
    const instance = buildDecor(kind);
    instance.group.position.set(entry.pos[0], entry.pos[1], entry.pos[2]);
    instance.group.rotation.y = entry.rotY ?? 0;
    instance.group.scale.setScalar(entry.scale ?? 1);
    root.add(instance.group);
    // Gabungkan mesh statis dalam prop (grup animasi dipertahankan) supaya
    // tiap prop hanya butuh beberapa draw call per material.
    instance.group.updateWorldMatrix(true, true);
    const animatedObjs = new Set(instance.animations.map((a) => a.obj));
    const innerExclude = new Set(animatedObjs);
    innerExclude.delete(instance.group); // grup itu sendiri tetap ditelusuri
    mergeContainerMeshes(instance.group, {
      exclude: innerExclude,
      namePrefix: `decor_${kind}`,
    });
    for (const obj of animatedObjs) {
      if (obj !== instance.group) {
        mergeContainerMeshes(obj, { namePrefix: `decor_${kind}_anim` });
      }
    }
    if (instance.animations.length === 0) instance.group.userData.staticDecor = true;
    for (const anim of instance.animations) {
      anim.basePos.copy(anim.obj.position);
      animations.push(anim);
    }
    for (const m of instance.beaconMats) {
      if (!beaconMats.includes(m)) beaconMats.push(m);
    }
  }

  // External decor GLBs (CC0, freegameui.net): height-normalized from their
  // own bounding box, grounded at pos, no colliders, no shadow casting.
  for (const entry of cfg.decorGlb ?? []) {
    try {
      const g = await new GLTFLoader().loadAsync(
        `${import.meta.env.BASE_URL}${entry.url}`,
      );
      const model = g.scene;
      const bbox = new THREE.Box3().setFromObject(model, true);
      const size = bbox.getSize(new THREE.Vector3());
      const center = bbox.getCenter(new THREE.Vector3());
      const s = entry.height / Math.max(0.001, size.y);
      model.traverse((o) => {
        if (o instanceof THREE.Mesh) {
          o.castShadow = false;
          o.receiveShadow = true;
        }
      });
      model.position.set(-center.x, -bbox.min.y, -center.z);
      const wrap = new THREE.Group();
      wrap.add(model);
      wrap.scale.setScalar(s);
      wrap.position.set(entry.pos[0], entry.pos[1], entry.pos[2]);
      wrap.rotation.y = entry.rotY ?? 0;
      root.add(wrap);
      wrap.updateWorldMatrix(true, true);
      mergeContainerMeshes(wrap, { namePrefix: 'decor_glb' });
    } catch (err) {
      console.warn('[Level] decor GLB gagal dimuat:', entry.url, err);
    }
  }

  // Gabungkan lintas prop decor statis (material bersama Decor.ts) menjadi
  // satu mesh per material untuk seluruh level.
  root.updateMatrixWorld(true);
  const staticDecorGroups = new Set(
    root.children.filter((c) => c.userData.staticDecor === true),
  );
  if (staticDecorGroups.size > 0) {
    const outside = new Set(
      root.children.filter((c) => !staticDecorGroups.has(c)),
    );
    const extraSaved = mergeContainerMeshes(root, {
      exclude: outside,
      namePrefix: 'decor_static',
    });
    if (extraSaved > 0) {
      console.info(`[Level ${cfg.id}] decor merge: ${extraSaved} draw call dihemat`);
    }
  }

  return {
    root,
    glows,
    colliders,
    movers,
    pickups,
    jumpPads,
    boostPads,
    hazards,
    gravityZones,
    lasers,
    crumbles,
    checkpoints,
    checkpointBoxes,
    animations,
    beaconMats,
    finishBox,
    spawn: checkpoints.get('cp_0')?.clone() ?? new THREE.Vector3(0, 1, -2),
    totalOrbs: pickups.length,
  };
}
