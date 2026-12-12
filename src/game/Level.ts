import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { LaserConfig, LevelConfig, MoverConfig } from './levels';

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
  for (const g of geometries) g.dispose();
  for (const m of materials) m.dispose();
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

  interface Found {
    name: string;
    mesh: THREE.Mesh;
    box: THREE.Box3;
  }
  const found: Found[] = [];
  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    obj.castShadow = !obj.name.startsWith('orb_') && !obj.name.startsWith('lowgrav_');
    obj.receiveShadow = true;
    obj.updateWorldMatrix(true, false);
    const box = new THREE.Box3().setFromObject(obj, true);
    found.push({ name: obj.name, mesh: obj, box });
  });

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

  const colliders: SolidCollider[] = [
    ...statics,
    ...movers.map((m) => ({ name: m.name, box: m.box })),
    ...crumbles.map((c) => ({ name: c.name, box: c.box })),
  ];

  return {
    root,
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
    finishBox,
    spawn: checkpoints.get('cp_0')?.clone() ?? new THREE.Vector3(0, 1, -2),
    totalOrbs: pickups.length,
  };
}
