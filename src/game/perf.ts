/**
 * perf.ts — pembatas bayangan dan pembersih draw call ringan.
 *
 * Prinsip: bangunan/prop jauh dan kecil tidak perlu mencemurun bayangan.
 * Level tetap punya bayangan di struktur besar (platform, mover, dekor besar),
 * tapi orb, kristal, cahaya, dan partikel kecil dilepas dari shadow pass.
 * Ini memotong draw pass shadow tanpa mengubah siluet utama level.
 */
import * as THREE from 'three';

const SMALL_OR_DECOR =
  /orb|crystal|glow|beam|finial|ring|cabinwin|dish|eq1|eq2|radome|decor_glb|light-curved|roof_antenna|chev|jumppad|boost_/i;

function meshTriangles(mesh: THREE.Mesh | THREE.InstancedMesh): number {
  const g = mesh.geometry;
  if (!g) return 0;
  if (g.index) return g.index.count / 3;
  return (g.attributes.position?.count ?? 0) / 3;
}

function isUnder(node: THREE.Object3D, root: THREE.Object3D): boolean {
  let p: THREE.Object3D | null = node;
  while (p) {
    if (p === root) return true;
    p = p.parent;
  }
  return false;
}

/**
 * Sebelum level dimainkan: matikan shadow untuk objek latar (kota/farCity,
 * sky, partikel) dan untuk mesh level yang kecil/dekoratif. Struktur besar
 * tetap menyumbang bayangan.
 */
export function optimizeScene(
  scene: THREE.Scene,
  levelRoot: THREE.Object3D,
  camera: THREE.Camera,
): void {
  scene.traverse((o) => {
    if (!(o instanceof THREE.Mesh) && !(o instanceof THREE.InstancedMesh)) return;
    if (isUnder(o, levelRoot) || isUnder(o, camera)) return;
    if (o.castShadow) o.castShadow = false;
  });

  levelRoot.traverse((o) => {
    if (!(o instanceof THREE.Mesh) && !(o instanceof THREE.InstancedMesh)) return;
    if (!o.castShadow) return;
    if (meshTriangles(o) < 250 || SMALL_OR_DECOR.test(o.name)) o.castShadow = false;
  });
}