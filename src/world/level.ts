/**
 * level.ts — loader level GLB + klasifikasi part + upgrade material PBR,
 * UV world-scale, vertex AO, orb crystal, checkpoint beam, dan merge statis
 * per sel (culling tetap tajam).
 */
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import * as BufferGeometryUtils from 'three/addons/utils/BufferGeometryUtils.js';
import type { LaserConfig, LevelConfig, MoverConfig } from '../game/levels';
import { buildDecor } from './decor';
import type { DecorAnimation, DecorKind } from './decor';
import { mergeStatic } from './merge';
import type { MaterialLibrary } from './materials';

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
  box: THREE.Box3;
  baseBox: THREE.Box3;
  basePos: THREE.Vector3;
  cfg: MoverConfig;
  prevOffset: number;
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
  box: THREE.Box3;
  baseBox: THREE.Box3;
  basePos: THREE.Vector3;
  state: CrumbleState;
  timer: number;
  fallVel: number;
}

export interface LevelData {
  root: THREE.Object3D;
  glows: THREE.Group;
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
  animations: DecorAnimation[];
  beaconMats: THREE.MeshStandardMaterial[];
  finishBox: THREE.Box3 | null;
  spawn: THREE.Vector3;
  totalOrbs: number;
  bounds: THREE.Box3;
}

/** Bebaskan geometri/material milik level (yang tidak ditandai shared). */
export function disposeLevel(root: THREE.Object3D): void {
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();
  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      geometries.add(obj.geometry);
      const ms = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of ms) materials.add(m);
    }
  });
  for (const g of geometries) if (!g.userData.shared) g.dispose();
  for (const m of materials) if (!m.userData.shared) m.dispose();
}

/* ------------------------------------------------------------------ */
/* FX helpers                                                          */
/* ------------------------------------------------------------------ */

let glowTex: THREE.Texture | null = null;
function getGlowTex(): THREE.Texture {
  if (glowTex) return glowTex;
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.25, 'rgba(255,255,255,0.55)');
  g.addColorStop(0.6, 'rgba(255,255,255,0.14)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  glowTex = new THREE.CanvasTexture(c);
  glowTex.colorSpace = THREE.SRGBColorSpace;
  glowTex.userData.shared = true;
  return glowTex;
}

const spriteMats = new Map<string, THREE.SpriteMaterial>();
function glowSpriteMat(hex: number, opacity: number): THREE.SpriteMaterial {
  const key = `${hex}:${Math.round(opacity * 100)}`;
  let m = spriteMats.get(key);
  if (!m) {
    m = new THREE.SpriteMaterial({
      map: getGlowTex(),
      color: hex,
      transparent: true,
      opacity,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    m.userData.shared = true;
    spriteMats.set(key, m);
  }
  return m;
}

let beamGeo: THREE.CylinderGeometry | null = null;
function getBeamGeo(): THREE.CylinderGeometry {
  if (!beamGeo) {
    beamGeo = new THREE.CylinderGeometry(0.55, 1.05, 1, 16, 1, true);
    beamGeo.translate(0, 0.5, 0);
    beamGeo.userData.shared = true;
  }
  return beamGeo;
}

const beamMats = new Map<number, THREE.ShaderMaterial>();
function beamMat(hex: number): THREE.ShaderMaterial {
  let m = beamMats.get(hex);
  if (!m) {
    m = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      uniforms: { uColor: { value: new THREE.Color(hex) }, uTime: { value: 0 } },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uColor;
        uniform float uTime;
        varying vec2 vUv;
        void main() {
          float fade = pow(1.0 - vUv.y, 1.8);
          float bands = 0.75 + 0.25 * sin(vUv.y * 22.0 - uTime * 3.2);
          float edge = pow(abs(sin(vUv.x * 3.14159)), 0.6);
          float a = fade * bands * edge * 0.55;
          gl_FragColor = vec4(uColor * (1.4 + fade * 1.2), a);
        }
      `,
    });
    m.userData.shared = true;
    beamMats.set(hex, m);
  }
  return m;
}

let orbMat: THREE.ShaderMaterial | null = null;
function getOrbMat(): THREE.ShaderMaterial {
  if (orbMat) return orbMat;
  orbMat = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 } },
    vertexShader: /* glsl */ `
      varying vec3 vN;
      varying vec3 vV;
      varying vec3 vP;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vN = normalize(normalMatrix * normal);
        vV = normalize(-mv.xyz);
        vP = position;
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      varying vec3 vN;
      varying vec3 vV;
      varying vec3 vP;
      void main() {
        float fres = pow(1.0 - max(dot(vN, vV), 0.0), 2.2);
        float pulse = 0.75 + 0.25 * sin(uTime * 3.4 + vP.y * 5.0);
        vec3 cyan = vec3(0.18, 0.85, 1.0);
        vec3 col = cyan * (0.35 + fres * 2.8) * pulse;
        col += vec3(0.9, 1.0, 1.0) * pow(fres, 4.0) * 1.1;
        col += cyan * 0.25 * smoothstep(0.35, 0.5, abs(vP.y));
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
  orbMat.userData.shared = true;
  return orbMat;
}

/* ------------------------------------------------------------------ */
/* Auto-smooth normals (anti "kaku / garisigi tajam")                  */
/* ------------------------------------------------------------------ */

/**
 * Ambang sudut engsel. Sisi antar-muka yang lebih lancip dari ini dirata-rata
 * (tampak halus); yang lebih tumpul (mis. sudut siku 90°) tetap tajam.
 * 60° (default three.js) menghaluskan faceting low-poly 30-45° sambil menjaga
 * tepi arsitektur tetap crisp. Ubah konstanta ini untuk rasa yang lebih
 * halus (turun) atau lebih tajam (naik).
 */
const SMOOTH_CREASE = Math.PI / 3;

/**
 * GLB low-poly sering mengirim vertex yang tidak menyatu (per-muka) dengan
 * normal flat, sehingga semua permukaan terbaca "kaku dan tajam".
 * toCreasedNormals meng-weld vertex berdasarkan posisi lalu merata-ratakan
 * normal hanya antar muka yang sudutnya di bawah ambang — permukaan melengkung
 * jadi halus, tepi siku tetap tajam. Mengembalikan geometri BARU (input tidak
 * dimutasi). Attribute uv/color/normal sengaja dilepastkan karena will be
 * dibuat ulang oleh retextureGeometry tepat di bawahnya.
 */
function autoSmooth(src: THREE.BufferGeometry): THREE.BufferGeometry {
  const g = src.clone();
  for (const name of ['normal', 'uv', 'uv1', 'color', 'tangent']) {
    if (g.hasAttribute(name)) g.deleteAttribute(name);
  }
  return BufferGeometryUtils.toCreasedNormals(g, SMOOTH_CREASE);
}

/* ------------------------------------------------------------------ */
/* UV world-scale + AO                                                 */
/* ------------------------------------------------------------------ */

function retextureGeometry(
  geo: THREE.BufferGeometry,
  matrixWorld: THREE.Matrix4,
  uvScale: number,
): void {
  const pos = geo.getAttribute('position');
  if (!pos) return;
  let nrm = geo.getAttribute('normal');
  if (!nrm) {
    geo.computeVertexNormals();
    nrm = geo.getAttribute('normal');
  }
  const uv = new Float32Array(pos.count * 2);
  const colors = new Float32Array(pos.count * 3);
  const p = new THREE.Vector3();
  const n = new THREE.Vector3();
  const nm = new THREE.Matrix3().getNormalMatrix(matrixWorld);
  for (let i = 0; i < pos.count; i++) {
    p.fromBufferAttribute(pos, i).applyMatrix4(matrixWorld);
    n.fromBufferAttribute(nrm, i).applyMatrix3(nm).normalize();
    const ax = Math.abs(n.x);
    const ay = Math.abs(n.y);
    const az = Math.abs(n.z);
    if (ay >= ax && ay >= az) {
      uv[i * 2] = p.x * uvScale;
      uv[i * 2 + 1] = p.z * uvScale;
    } else if (ax >= az) {
      uv[i * 2] = p.z * uvScale;
      uv[i * 2 + 1] = p.y * uvScale;
    } else {
      uv[i * 2] = p.x * uvScale;
      uv[i * 2 + 1] = p.y * uvScale;
    }
    // soft AO: top=1, side=.8, bottom=.62
    const ao = n.y >= 0 ? 0.8 + 0.2 * n.y : 0.62 + 0.18 * (1 + n.y);
    colors[i * 3] = ao;
    colors[i * 3 + 1] = ao;
    colors[i * 3 + 2] = ao;
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
}

/* ------------------------------------------------------------------ */
/* Loader                                                              */
/* ------------------------------------------------------------------ */

export async function loadLevel(
  scene: THREE.Scene,
  cfg: LevelConfig,
  mats: MaterialLibrary,
): Promise<LevelData> {
  const loader = new GLTFLoader();
  const url = `${import.meta.env.BASE_URL}levels/${cfg.glb.replace('level', 'level')}`;
  const gltf = await loader.loadAsync(url);
  const root = gltf.scene;
  root.name = `level_${cfg.id}`;
  scene.add(root);
  root.updateMatrixWorld(true);

  interface Found {
    name: string;
    mesh: THREE.Mesh;
    box: THREE.Box3;
  }
  const found: Found[] = [];
  const bounds = new THREE.Box3();

  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    const n = obj.name;
    if (n.startsWith('bg_tower_') || n.startsWith('bg_side_')) {
      obj.removeFromParent();
      return;
    }
    const flatFx =
      n.startsWith('bg_') ||
      n.startsWith('laser_') ||
      n.startsWith('cp_') ||
      n.startsWith('finish_') ||
      n.startsWith('start_') ||
      n.startsWith('boost_') ||
      n.startsWith('jumppad_');
    obj.castShadow = !flatFx && !n.startsWith('orb_') && !n.startsWith('lowgrav_');
    obj.receiveShadow = !n.startsWith('orb_') && !n.startsWith('lowgrav_') && !n.startsWith('laser_');

    const srcMat = (Array.isArray(obj.material) ? obj.material[0] : obj.material) as
      | THREE.MeshStandardMaterial
      | undefined;
    const srcName = srcMat?.name ?? obj.name;
    const newMat = mats.materialFor(srcName, srcMat ?? null);
    obj.material = newMat;

    // Auto-smooth + clone: weld vertex low-poly yang tidak menyatu dan hitung
    // normal ber-ambang-sudut (permukaan melengkung jadi halus, tepi arsitektur
    // tetap tajam). Clone internal sehingga buffer GLB bersama tak dimutasi.
    // uv/color dibuat ulang oleh retextureGeometry di bawah.
    const geo = autoSmooth(obj.geometry);
    obj.geometry = geo;
    obj.updateWorldMatrix(true, false);
    retextureGeometry(geo, obj.matrixWorld, mats.uvScale(srcName));
    geo.computeBoundingBox();
    geo.computeBoundingSphere();

    const box = new THREE.Box3().setFromObject(obj, true);
    bounds.union(box);
    found.push({ name: n, mesh: obj, box });
  });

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
    if (name.startsWith('bg_')) return;
    if (name.startsWith('orb_')) {
      // Ganti diamond GLB dengan kristal shader yang lebih hidup.
      const center = box.getCenter(new THREE.Vector3());
      const crystal = new THREE.Mesh(new THREE.IcosahedronGeometry(0.34, 1), getOrbMat());
      crystal.position.copy(center);
      crystal.name = `${name}_crystal`;
      crystal.frustumCulled = true;
      root.add(crystal);
      mesh.visible = false;
      pickups.push({
        name,
        mesh: crystal,
        center,
        basePos: center.clone(),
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
        half: new THREE.Vector3((size.x / 2) * 0.8, (size.y / 2) * 0.8, (size.z / 2) * 0.8),
        speed: cfg.hazards[name]?.speed ?? 1.5,
      });
      return;
    }
    if (name.startsWith('lowgrav_')) {
      gravityZones.push({ name, box, scale: cfg.lowGrav?.[name] ?? 0.4 });
      return;
    }
    if (name.startsWith('laser_')) {
      const m = mats.materialFor('laser', mesh.material as THREE.MeshStandardMaterial).clone();
      m.transparent = true;
      m.opacity = 0.9;
      m.depthWrite = false;
      m.userData.shared = false;
      m.emissive = new THREE.Color(0xff2a3a);
      m.emissiveIntensity = 2.4;
      m.color = new THREE.Color(0xff4050);
      mesh.material = m;
      lasers.push({
        name,
        mesh,
        box,
        material: m,
        cfg: cfg.lasers?.[name] ?? { period: 2.4, onTime: 1.5, phase: 0 },
      });
      return;
    }
    if (name.startsWith('crumble_')) {
      const material = (mesh.material as THREE.MeshStandardMaterial).clone();
      material.transparent = true;
      material.userData.shared = false;
      mesh.material = material;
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
    if (name.startsWith('jumppad_')) jumpPads.push({ name, kind: 'jump', box, cooldownUntil: 0 });
    else if (name.startsWith('boost_')) boostPads.push({ name, kind: 'boost', box, cooldownUntil: 0 });
    if (name.startsWith('cp_')) {
      const center = box.getCenter(new THREE.Vector3());
      checkpoints.set(name, new THREE.Vector3(center.x, box.max.y + 0.02, center.z));
      checkpointBoxes.set(name, box);
    }
    if (name === 'finish_pad') finishBox = box;
  });

  // Non-dynamic meshes never recompose local matrices.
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

  /* ---------------- glow sprites + beams ---------------- */
  const glows = new THREE.Group();
  glows.name = 'glowFx';
  root.add(glows);

  const addSprite = (center: THREE.Vector3, scale: number, hex: number, opacity: number): void => {
    const sp = new THREE.Sprite(glowSpriteMat(hex, opacity));
    sp.position.copy(center);
    sp.scale.setScalar(scale);
    sp.renderOrder = 5;
    glows.add(sp);
  };

  for (const p of pickups) addSprite(p.center, 1.9, 0x4fe0ff, 0.34);
  for (const pad of jumpPads) {
    if (cfg.jumpPads[pad.name] === undefined) continue;
    const c = pad.box.getCenter(new THREE.Vector3());
    c.y += 0.85;
    addSprite(c, 3.0, 0xff8a3a, 0.3);
  }
  for (const pad of boostPads) {
    if (cfg.boostPads[pad.name] === undefined) continue;
    const c = pad.box.getCenter(new THREE.Vector3());
    c.y += 0.85;
    addSprite(c, 3.0, 0x35d8ff, 0.3);
  }

  for (const [name, cp] of checkpoints) {
    const base = new THREE.Vector3(cp.x, cp.y, cp.z);
    const h = name === 'cp_0' ? 3.2 : 5.5;
    const beam = new THREE.Mesh(getBeamGeo(), beamMat(name === 'cp_0' ? 0xffa040 : 0x2bff8a));
    beam.position.copy(base);
    beam.scale.set(1, h, 1);
    beam.renderOrder = 4;
    beam.frustumCulled = true;
    glows.add(beam);
    addSprite(new THREE.Vector3(cp.x, cp.y + 0.9, cp.z), 2.8, 0x2bff8a, 0.3);
  }

  if (finishBox) {
    const fb = finishBox as THREE.Box3;
    const c = fb.getCenter(new THREE.Vector3());
    const beam = new THREE.Mesh(getBeamGeo(), beamMat(0xffc040));
    beam.position.set(c.x, fb.max.y, c.z);
    beam.scale.set(1.6, 14, 1.6);
    beam.renderOrder = 4;
    glows.add(beam);
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(1.15, 0.07, 8, 40),
      new THREE.MeshBasicMaterial({ color: 0xffc650, toneMapped: false }),
    );
    ring.rotation.x = Math.PI / 2;
    ring.position.set(c.x, fb.max.y + 2.2, c.z);
    ring.name = 'finish_ring';
    glows.add(ring);
    addSprite(new THREE.Vector3(c.x, fb.max.y + 1.6, c.z), 5.0, 0xffc040, 0.3);
  }

  /* ---------------- merge static geometry per cell ---------------- */
  root.updateMatrixWorld(true);
  const mergeExclude = new Set<THREE.Object3D>([glows]);
  const saved = mergeStatic(root, {
    cell: 30,
    exclude: mergeExclude,
    skip: (m) => isDynamicPart(m.name) || m.name.startsWith('lowgrav_'),
    namePrefix: 'static',
  });

  /* ---------------- decor from code ---------------- */
  const animations: DecorAnimation[] = [];
  const beaconMats: THREE.MeshStandardMaterial[] = [];
  for (const entry of cfg.decor ?? []) {
    const kind: DecorKind = entry.kind;
    const instance = buildDecor(kind);
    instance.group.position.set(entry.pos[0], entry.pos[1], entry.pos[2]);
    instance.group.rotation.y = entry.rotY ?? 0;
    instance.group.scale.setScalar(entry.scale ?? 1);
    root.add(instance.group);
    instance.group.updateWorldMatrix(true, true);
    const animatedObjs = new Set(instance.animations.map((a) => a.obj));
    const innerExclude = new Set(animatedObjs);
    innerExclude.delete(instance.group);
    mergeStatic(instance.group, { cell: 200, exclude: innerExclude, namePrefix: `decor_${kind}` });
    for (const obj of animatedObjs) {
      if (obj !== instance.group) mergeStatic(obj, { cell: 200, namePrefix: `decor_${kind}_anim` });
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

  /* ---------------- external decor GLBs ---------------- */
  for (const entry of cfg.decorGlb ?? []) {
    // Kit kotak Kenney (commercial/suburban) digantikan city backdrop + PBR.
    if (entry.url.includes('/commercial/') || entry.url.includes('/suburban/')) continue;
    try {
      const g = await new GLTFLoader().loadAsync(`${import.meta.env.BASE_URL}${entry.url}`);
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
      mergeStatic(wrap, { cell: 200, namePrefix: 'decor_glb' });
    } catch (err) {
      console.warn('[Level] decor GLB gagal dimuat:', entry.url, err);
    }
  }

  // Merge static decor across props (shared materials from decor.ts).
  root.updateWorldMatrix(true, true);
  const staticDecor = new Set(root.children.filter((c) => c.userData.staticDecor === true));
  if (staticDecor.size > 0) {
    const outside = new Set(root.children.filter((c) => !staticDecor.has(c)));
    mergeStatic(root, { cell: 200, exclude: outside, namePrefix: 'decor_static' });
  }

  console.info(`[v2 level ${cfg.id}] merged draws saved: ${saved}, orbs: ${pickups.length}`);

  return {
    root,
    glows,
    colliders: [
      ...statics,
      ...movers.map((m) => ({ name: m.name, box: m.box })),
      ...crumbles.map((c) => ({ name: c.name, box: c.box })),
    ],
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
    bounds,
  };
}


/** Update uniform waktu untuk beam checkpoint & kristal orb. */
export function tickLevelFx(time: number): void {
  for (const m of beamMats.values()) {
    const u = m.uniforms.uTime;
    if (u) u.value = time;
  }
  if (orbMat) orbMat.uniforms.uTime.value = time;
}
