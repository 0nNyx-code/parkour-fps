/**
 * GeometryMerge — util culling draw-call (Fase 3).
 *
 * Menggabungkan mesh statis yang berbagi material + flag shadow menjadi satu
 * BufferGeometry di ruang lokal container. Tampilan identik, jumlah draw call
 * turun (penting karena scene dirender ulang oleh RenderPass, SSRPass,
 * SSAOPass, dan BokehPass tiap frame). Geometri asli tidak dimodifikasi.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export interface MergeOptions {
  /** Subtree yang tidak boleh ikut digabung (mis. grup animasi). */
  exclude?: Set<THREE.Object3D>;
  /** Skip mesh tertentu (mis. mesh dinamis). */
  skip?: (mesh: THREE.Mesh) => boolean;
  /** Prefix nama mesh hasil gabung. */
  namePrefix?: string;
  /** Minimum mesh dalam satu bucket agar layak digabung (default 2). */
  minCount?: number;
}

interface Bucket {
  material: THREE.Material;
  castShadow: boolean;
  receiveShadow: boolean;
  renderOrder: number;
  meshes: THREE.Mesh[];
}

/** Atribut yang dibawa ke geometri gabungan; atribut lain (mis. tangent) dibuang. */
const KEPT_ATTRIBUTES = new Set(['position', 'normal', 'uv', 'color']);

function attributeSignature(g: THREE.BufferGeometry): string {
  return Object.keys(g.attributes).sort().join(',');
}

/**
 * Gabungkan mesh statis di bawah `container` per material + atribut + shadow.
 * Kembalikan jumlah draw call yang dihemat (0 bila tak ada yang digabung).
 */
export function mergeContainerMeshes(
  container: THREE.Object3D,
  opts: MergeOptions = {},
): number {
  const exclude = opts.exclude ?? new Set<THREE.Object3D>();
  const skip = opts.skip;
  const minCount = opts.minCount ?? 2;
  container.updateWorldMatrix(true, true);
  const inv = new THREE.Matrix4().copy(container.matrixWorld).invert();
  const buckets = new Map<string, Bucket>();

  const walk = (obj: THREE.Object3D): void => {
    if (obj !== container && exclude.has(obj)) return;
    if (obj instanceof THREE.Mesh) {
      // Mesh ber-child (mis. shell glow wallrun) & material array: lewati
      // seluruh subtree-nya agar child tidak terpisah dari parent-nya.
      if (obj.children.length > 0 || Array.isArray(obj.material)) return;
      if (skip && skip(obj)) return;
      const geo = obj.geometry;
      const key = [
        obj.material.uuid,
        attributeSignature(geo),
        geo.index ? 'i' : 'n',
        obj.castShadow ? 'c' : '-',
        obj.receiveShadow ? 'r' : '-',
        obj.renderOrder,
      ].join('|');
      let bucket = buckets.get(key);
      if (!bucket) {
        bucket = {
          material: obj.material,
          castShadow: obj.castShadow,
          receiveShadow: obj.receiveShadow,
          renderOrder: obj.renderOrder,
          meshes: [],
        };
        buckets.set(key, bucket);
      }
      bucket.meshes.push(obj);
      return;
    }
    for (const child of obj.children) walk(child);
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
    for (const mesh of bucket.meshes) {
      local.multiplyMatrices(inv, mesh.matrixWorld);
      let g = mesh.geometry.clone();
      if (g.index) {
        const nonIndexed = g.toNonIndexed();
        g.dispose();
        g = nonIndexed;
      }
      g.applyMatrix4(local);
      for (const name of Object.keys(g.attributes)) {
        if (!KEPT_ATTRIBUTES.has(name)) g.deleteAttribute(name);
      }
      geos.push(g);
    }
    // Semua geometri dalam bucket harus punya atribut yang sama setelah filter;
    // bila tidak (mis. uv hanya ada di sebagian), batalkan bucket ini.
    const firstSig = attributeSignature(geos[0]);
    if (geos.some((g) => attributeSignature(g) !== firstSig)) ok = false;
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
    out.matrixWorldNeedsUpdate = true;
    out.frustumCulled = true;
    container.add(out);
    for (const mesh of bucket.meshes) mesh.removeFromParent();
    for (const g of geos) g.dispose(); // data sudah tersalin ke merged
    saved += bucket.meshes.length - 1;
  }
  return saved;
}
