/**
 * merge.ts — penggabungan mesh statis per (material × sel dunia).
 *
 * Berbeda dari merge global, hasil digabung per sel ±32 m supaya bounding
 * sphere tetap kecil dan frustum culling GPU/CPU tetap membuang bagian yang
 * tidak terlihat. Atribut yang dibawa: position, normal, uv, color.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export interface MergeOptions {
  /** Ukuran sel dunia (meter) untuk bucket culling. */
  cell?: number;
  skip?: (mesh: THREE.Mesh) => boolean;
  exclude?: Set<THREE.Object3D>;
  namePrefix?: string;
  minCount?: number;
}

const KEPT = ['position', 'normal', 'uv', 'color'] as const;

function signature(g: THREE.BufferGeometry): string {
  let s = '';
  for (const k of KEPT) {
    const a = g.getAttribute(k);
    if (a) s += `${k}${a.itemSize}${a.normalized ? 'n' : ''},`;
  }
  return s + (g.index ? 'i' : 'n');
}

interface Bucket {
  material: THREE.Material;
  castShadow: boolean;
  receiveShadow: boolean;
  renderOrder: number;
  meshes: THREE.Mesh[];
}

export function mergeStatic(container: THREE.Object3D, opts: MergeOptions = {}): number {
  const cell = opts.cell ?? 32;
  const exclude = opts.exclude ?? new Set<THREE.Object3D>();
  const skip = opts.skip;
  const minCount = opts.minCount ?? 2;
  container.updateWorldMatrix(true, true);
  const inv = new THREE.Matrix4().copy(container.matrixWorld).invert();
  const buckets = new Map<string, Bucket>();
  const pos = new THREE.Vector3();

  const walk = (obj: THREE.Object3D): void => {
    if (obj !== container && exclude.has(obj)) return;
    if (obj instanceof THREE.Mesh) {
      if (obj.children.length > 0 || Array.isArray(obj.material)) return;
      if (opts.skip && opts.skip(obj)) return;
      const geo = obj.geometry;
      const key0 = signature(geo);
      if (!key0.startsWith('position') || !key0.includes('normal')) return;
      obj.getWorldPosition(pos);
      const cx = Math.floor(pos.x / cell);
      const cz = Math.floor(pos.z / cell);
      const key = `${obj.material.uuid}|${obj.castShadow ? 1 : 0}${obj.receiveShadow ? 1 : 0}|${obj.renderOrder}|${key0}|${cx},${cz}`;
      let b = buckets.get(key);
      if (!b) {
        b = {
          material: obj.material,
          castShadow: obj.castShadow,
          receiveShadow: obj.receiveShadow,
          renderOrder: obj.renderOrder,
          meshes: [],
        };
        buckets.set(key, b);
      }
      b.meshes.push(obj);
      return;
    }
    for (const c of obj.children) walk(c);
  };
  walk(container);

  let saved = 0;
  let mergedIndex = 0;
  const prefix = opts.namePrefix ?? 'merged';
  const local = new THREE.Matrix4();
  for (const bucket of buckets.values()) {
    if (bucket.meshes.length < minCount) continue;
    const geos: THREE.BufferGeometry[] = [];
    let ok = true;
    const sigs = new Set<string>();
    for (const mesh of bucket.meshes) {
      local.multiplyMatrices(inv, mesh.matrixWorld);
      let g = mesh.geometry.clone();
      if (g.index) {
        const n = g.toNonIndexed();
        g.dispose();
        g = n;
      }
      g.applyMatrix4(local);
      for (const name of Object.keys(g.attributes)) {
        if (!(KEPT as readonly string[]).includes(name)) g.deleteAttribute(name);
      }
      sigs.add(signature(g));
      geos.push(g);
    }
    if (sigs.size > 1) ok = false;
    const merged = ok ? mergeGeometries(geos, false) : null;
    if (!merged) {
      for (const g of geos) g.dispose();
      continue;
    }
    merged.computeBoundingBox();
    merged.computeBoundingSphere();
    const out = new THREE.Mesh(merged, bucket.material);
    out.name = `${prefix}_${mergedIndex++}`;
    out.castShadow = bucket.castShadow;
    out.receiveShadow = bucket.receiveShadow;
    out.renderOrder = bucket.renderOrder;
    out.matrixAutoUpdate = false;
    out.updateMatrix();
    out.frustumCulled = true;
    container.add(out);
    for (const m of bucket.meshes) m.removeFromParent();
    for (const g of geos) g.dispose();
    saved += bucket.meshes.length - 1;
  }
  return saved;
}
