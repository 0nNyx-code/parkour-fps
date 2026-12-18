import * as THREE from 'three';

/**
 * Prop dekoratif buatan sendiri dari geometri dasar Three (tanpa model GLB).
 * Semua builder memakai material/geometri bersama di level modul berikut,
 * origin group di BAWAH prop (tanah), dan skala dalam meter dunia game.
 * Prop ini murni visual — tidak pernah menjadi collider.
 */

export type DecorKind =
  | 'antenna'
  | 'palm'
  | 'billboard'
  | 'watertower'
  | 'acunit'
  | 'lamp'
  | 'crane'
  | 'tank';

export interface DecorAnimation {
  obj: THREE.Object3D;
  kind: 'spin' | 'sway' | 'bob';
  speed: number;
  phase: number;
  basePos: THREE.Vector3;
}

export interface DecorInstance {
  group: THREE.Group;
  animations: DecorAnimation[];
  beaconMats: THREE.MeshStandardMaterial[];
}

/* ---------------- geometri bersama (unit, diskalakan per-mesh) ---------------- */

const BOX_GEO = new THREE.BoxGeometry(1, 1, 1);
const CYL_GEO = new THREE.CylinderGeometry(1, 1, 1, 16);
const SPHERE_GEO = new THREE.SphereGeometry(1, 18, 12);
const CONE_GEO = new THREE.ConeGeometry(1, 1, 18);
const PLANE_GEO = new THREE.PlaneGeometry(1, 1);
/** Mangkuk antena: cap bola dangkal, sisi cekungnya semula menghadap -Y. */
const DISH_GEO = new THREE.SphereGeometry(0.9, 20, 10, 0, Math.PI * 2, 0, 0.85);
/** Batang palem melengkung (kurva di ruang lokal group, pangkal di origin). */
const PALM_TRUNK_GEO = new THREE.TubeGeometry(
  new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0.12, 1.2, 0.05),
    new THREE.Vector3(0.35, 2.4, -0.05),
    new THREE.Vector3(0.75, 3.4, 0.1),
    new THREE.Vector3(1.25, 4.1, 0.15),
  ]),
  20,
  0.1,
  8,
  false,
);
const PALM_TOP = new THREE.Vector3(1.25, 4.1, 0.15);

/* ---------------- material bersama ---------------- */

const STEEL_MAT = new THREE.MeshStandardMaterial({ color: 0x8a9199, roughness: 0.55, metalness: 0.6 });
const STEEL_DARK_MAT = new THREE.MeshStandardMaterial({ color: 0x3c4147, roughness: 0.65, metalness: 0.5 });
const RUST_MAT = new THREE.MeshStandardMaterial({ color: 0xc75b2e, roughness: 0.8, metalness: 0.15 });
const GALV_MAT = new THREE.MeshStandardMaterial({ color: 0xb9bfc4, roughness: 0.5, metalness: 0.35 });
const TANK_MAT = new THREE.MeshStandardMaterial({ color: 0x8fa8ad, roughness: 0.6, metalness: 0.3 });
const DARK_MAT = new THREE.MeshStandardMaterial({ color: 0x222528, roughness: 0.85, metalness: 0.2 });
const DISH_MAT = new THREE.MeshStandardMaterial({
  color: 0xd8dde2,
  roughness: 0.5,
  metalness: 0.3,
  side: THREE.DoubleSide,
});
const TRUNK_MAT = new THREE.MeshStandardMaterial({ color: 0x7a5a3c, roughness: 0.95, metalness: 0 });
const LEAF_MAT = new THREE.MeshStandardMaterial({ color: 0x4d8f3a, roughness: 0.9, metalness: 0 });
const COCONUT_MAT = new THREE.MeshStandardMaterial({ color: 0x6b4a2f, roughness: 0.9, metalness: 0 });
/** Beacon merah bersama semua antena/menara air — pulse sinkron tidak masalah. */
const BEACON_MAT = new THREE.MeshStandardMaterial({
  color: 0x3a0505,
  emissive: 0xff2a22,
  emissiveIntensity: 2.2,
  roughness: 0.4,
  metalness: 0,
});
/** Aksen kuning crane (jib, trolley, hook). */
const CRANE_YELLOW_MAT = new THREE.MeshStandardMaterial({ color: 0xf2c230, roughness: 0.6, metalness: 0.35 });
/** Kepala lampu hangat statis — sengaja TIDAK masuk beaconMats. */
const LAMP_HEAD_MAT = new THREE.MeshStandardMaterial({
  color: 0xffe6b0,
  emissive: 0xffc36b,
  emissiveIntensity: 1.8,
  roughness: 0.4,
  metalness: 0,
});

/** Resource modul dipakai ulang lintas level → jangan di-dispose saat unload. */
for (const g of [BOX_GEO, CYL_GEO, SPHERE_GEO, CONE_GEO, PLANE_GEO, DISH_GEO, PALM_TRUNK_GEO]) {
  g.userData.shared = true;
}
for (const m of [
  STEEL_MAT,
  STEEL_DARK_MAT,
  RUST_MAT,
  GALV_MAT,
  TANK_MAT,
  DARK_MAT,
  DISH_MAT,
  TRUNK_MAT,
  LEAF_MAT,
  COCONUT_MAT,
  BEACON_MAT,
  CRANE_YELLOW_MAT,
  LAMP_HEAD_MAT,
]) {
  m.userData.shared = true;
}

/* ---------------- tekstur billboard (canvas buatan sendiri) ---------------- */

let billboardTexture: THREE.CanvasTexture | null = null;
function getBillboardTexture(): THREE.CanvasTexture {
  if (billboardTexture) return billboardTexture;
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  // Gradien diagonal oranye-merah.
  const g = ctx.createLinearGradient(0, 0, 512, 256);
  g.addColorStop(0, '#ff8a2a');
  g.addColorStop(0.55, '#ff4e1f');
  g.addColorStop(1, '#d92323');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 512, 256);
  // Pola abstrak simetris kiri-kanan (murni geometri, tanpa huruf/angka):
  // pita diagonal tipis + bar atas/bawah + tiga diamond putih di tengah.
  ctx.fillStyle = 'rgba(255,255,255,0.20)';
  ctx.beginPath();
  ctx.moveTo(0, 168);
  ctx.lineTo(512, 88);
  ctx.lineTo(512, 120);
  ctx.lineTo(0, 200);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.fillRect(56, 20, 400, 10);
  ctx.fillRect(56, 226, 400, 10);
  const diamond = (cx: number, cy: number, r: number, fill: string): void => {
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.moveTo(cx, cy - r);
    ctx.lineTo(cx + r, cy);
    ctx.lineTo(cx, cy + r);
    ctx.lineTo(cx - r, cy);
    ctx.closePath();
    ctx.fill();
  };
  diamond(128, 128, 52, '#ffffff');
  diamond(256, 128, 70, '#ffffff');
  diamond(384, 128, 52, '#ffffff');
  diamond(128, 128, 24, '#ff5a1f');
  diamond(256, 128, 32, '#ff5a1f');
  diamond(384, 128, 24, '#ff5a1f');
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  billboardTexture = tex;
  return billboardTexture;
}

let billboardFaceMat: THREE.MeshStandardMaterial | null = null;
function getBillboardFaceMat(): THREE.MeshStandardMaterial {
  if (!billboardFaceMat) {
    const tex = getBillboardTexture();
    billboardFaceMat = new THREE.MeshStandardMaterial({
      map: tex,
      emissive: 0xffffff,
      emissiveMap: tex,
      emissiveIntensity: 0.55,
      roughness: 0.55,
      metalness: 0,
    });
    billboardFaceMat.userData.shared = true;
  }
  return billboardFaceMat;
}

/* ---------------- helper ---------------- */

/** Buat mesh dari geometri/material bersama, dengan shadow penuh. */
function mesh(
  geo: THREE.BufferGeometry,
  mat: THREE.Material,
  x: number,
  y: number,
  z: number,
  rx = 0,
  ry = 0,
  rz = 0,
  sx = 1,
  sy = 1,
  sz = 1,
): THREE.Mesh {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.rotation.set(rx, ry, rz);
  m.scale.set(sx, sy, sz);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

let decorPhaseCounter = 0;
function nextPhase(): number {
  const phase = (decorPhaseCounter++ * 1.37) % (Math.PI * 2);
  return phase;
}

/* ---------------- builder per kind ---------------- */

function buildAntenna(): DecorInstance {
  const group = new THREE.Group();
  group.name = 'decor_antenna';
  // Pondasi + mast h6.
  group.add(mesh(CYL_GEO, STEEL_DARK_MAT, 0, 0.15, 0, 0, 0, 0, 0.35, 0.3, 0.35));
  group.add(mesh(CYL_GEO, STEEL_MAT, 0, 3, 0, 0, 0, 0, 0.09, 6, 0.09));
  // 3 crossbar; yang tengah diputar 90° agar tidak sejajar semua.
  group.add(mesh(BOX_GEO, STEEL_MAT, 0, 2.2, 0, 0, 0, 0, 1.6, 0.07, 0.07));
  group.add(mesh(BOX_GEO, STEEL_MAT, 0, 3.6, 0, 0, Math.PI / 2, 0, 1.3, 0.07, 0.07));
  group.add(mesh(BOX_GEO, STEEL_MAT, 0, 5.0, 0, 0, 0, 0, 1.0, 0.07, 0.07));
  // Dish di sisi mast: cap bola diputar agar sisi cekung menghadap +X.
  group.add(mesh(CYL_GEO, STEEL_MAT, 0.4, 4.6, 0, 0, 0, Math.PI / 2, 0.05, 0.8, 0.05));
  group.add(mesh(DISH_GEO, DISH_MAT, 0.85, 4.6, 0, 0, 0, Math.PI / 2));
  // Subgroup radar di puncak — inilah yang berputar.
  const radar = new THREE.Group();
  radar.name = 'radar';
  radar.position.set(0, 5.85, 0);
  radar.add(mesh(BOX_GEO, STEEL_MAT, 0, 0, 0, 0, 0, 0, 1.8, 0.12, 0.28));
  radar.add(mesh(BOX_GEO, RUST_MAT, 0.85, 0, 0, 0, 0, 0, 0.12, 0.2, 0.32));
  radar.add(mesh(BOX_GEO, RUST_MAT, -0.85, 0, 0, 0, 0, 0, 0.12, 0.2, 0.32));
  radar.add(mesh(CYL_GEO, STEEL_DARK_MAT, 0, -0.18, 0, 0, 0, 0, 0.12, 0.24, 0.12));
  group.add(radar);
  // Beacon merah di puncak (di atas radar).
  group.add(mesh(CYL_GEO, STEEL_DARK_MAT, 0, 6.1, 0, 0, 0, 0, 0.04, 0.25, 0.04));
  group.add(mesh(SPHERE_GEO, BEACON_MAT, 0, 6.3, 0, 0, 0, 0, 0.11, 0.11, 0.11));
  return {
    group,
    animations: [
      { obj: radar, kind: 'spin', speed: 0.9, phase: nextPhase(), basePos: radar.position.clone() },
    ],
    beaconMats: [BEACON_MAT],
  };
}

function buildPalm(): DecorInstance {
  const group = new THREE.Group();
  group.name = 'decor_palm';
  group.add(mesh(PALM_TRUNK_GEO, TRUNK_MAT, 0, 0, 0));
  // Tajuk: 6 daun cone pipih mengelilingi puncak batang.
  for (let i = 0; i < 6; i++) {
    const holder = new THREE.Group();
    holder.position.copy(PALM_TOP);
    holder.rotation.y = (i * Math.PI) / 3;
    const tilt = 1.05 + (i % 3) * 0.15; // variasi tekukan antar-daun
    const halfLen = 0.95;
    const leaf = mesh(
      CONE_GEO,
      LEAF_MAT,
      halfLen * Math.sin(tilt),
      halfLen * Math.cos(tilt),
      0,
      0,
      0,
      -tilt,
      0.32,
      1.9,
      0.07,
    );
    holder.add(leaf);
    group.add(holder);
  }
  // Bonggol tajuk + 2 kelapa.
  group.add(mesh(SPHERE_GEO, TRUNK_MAT, PALM_TOP.x, PALM_TOP.y, PALM_TOP.z, 0, 0, 0, 0.18, 0.18, 0.18));
  group.add(mesh(SPHERE_GEO, COCONUT_MAT, PALM_TOP.x - 0.15, PALM_TOP.y - 0.25, PALM_TOP.z + 0.12, 0, 0, 0, 0.16, 0.16, 0.16));
  group.add(mesh(SPHERE_GEO, COCONUT_MAT, PALM_TOP.x + 0.2, PALM_TOP.y - 0.3, PALM_TOP.z - 0.08, 0, 0, 0, 0.16, 0.16, 0.16));
  // Origin group di pangkal batang, jadi sway memutar dari tanah.
  return {
    group,
    animations: [
      { obj: group, kind: 'sway', speed: 0.7, phase: nextPhase(), basePos: group.position.clone() },
    ],
    beaconMats: [],
  };
}

function buildBillboard(): DecorInstance {
  const group = new THREE.Group();
  group.name = 'decor_billboard';
  // 2 tiang + brace horizontal di antaranya.
  group.add(mesh(BOX_GEO, STEEL_DARK_MAT, -2.2, 2.6, 0.25, 0, 0, 0, 0.28, 5.2, 0.28));
  group.add(mesh(BOX_GEO, STEEL_DARK_MAT, 2.2, 2.6, 0.25, 0, 0, 0, 0.28, 5.2, 0.28));
  group.add(mesh(BOX_GEO, STEEL_DARK_MAT, 0, 1.2, 0.25, 0, 0, 0, 4.4, 0.14, 0.14));
  // Panel 6×3 dengan bingkai rust; muka depan (-z lokal) = face bertekstur.
  group.add(mesh(BOX_GEO, RUST_MAT, 0, 5.2, 0, 0, 0, 0, 6, 3, 0.25));
  const face = mesh(PLANE_GEO, getBillboardFaceMat(), 0, 5.2, -0.14, 0, Math.PI, 0, 5.7, 2.7, 1);
  group.add(face);
  return { group, animations: [], beaconMats: [] };
}

function buildWaterTower(): DecorInstance {
  const group = new THREE.Group();
  group.name = 'decor_watertower';
  // 4 kaki box miring tipis (atas menyempit ke arah tengah tangki).
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      group.add(
        mesh(BOX_GEO, STEEL_DARK_MAT, sx * 1.15, 2.9, sz * 1.15, -sz * 0.1, 0, sx * 0.1, 0.18, 5.8, 0.18),
      );
    }
  }
  // Brace horizontal keliling di dua ketinggian.
  for (const y of [1.8, 3.6]) {
    const spread = 1.15 + 0.29 * ((2.9 - y) / 2.9); // lebar kaki pada ketinggian y
    group.add(mesh(BOX_GEO, STEEL_DARK_MAT, 0, y, spread, 0, 0, 0, spread * 2, 0.09, 0.09));
    group.add(mesh(BOX_GEO, STEEL_DARK_MAT, 0, y, -spread, 0, 0, 0, spread * 2, 0.09, 0.09));
    group.add(mesh(BOX_GEO, STEEL_DARK_MAT, spread, y, 0, 0, 0, 0, 0.09, 0.09, spread * 2));
    group.add(mesh(BOX_GEO, STEEL_DARK_MAT, -spread, y, 0, 0, 0, 0, 0.09, 0.09, spread * 2));
  }
  // Brace silang (X) tipis di muka depan dan belakang.
  for (const sz of [-1, 1]) {
    const z = sz * 1.3;
    group.add(mesh(BOX_GEO, STEEL_DARK_MAT, 0, 2.7, z, 0, 0, 0.65, 0.07, 3.4, 0.07));
    group.add(mesh(BOX_GEO, STEEL_DARK_MAT, 0, 2.7, z, 0, 0, -0.65, 0.07, 3.4, 0.07));
  }
  // Pipa tengah turun dari tangki.
  group.add(mesh(CYL_GEO, STEEL_MAT, 0, 4.4, 0, 0, 0, 0, 0.12, 2.2, 0.12));
  // Tangki r1.6 h2.4 (pusat ~y6.7) + 2 pita pengikat + atap cone.
  group.add(mesh(CYL_GEO, TANK_MAT, 0, 6.7, 0, 0, 0, 0, 1.6, 2.4, 1.6));
  group.add(mesh(CYL_GEO, STEEL_DARK_MAT, 0, 6.0, 0, 0, 0, 0, 1.63, 0.12, 1.63));
  group.add(mesh(CYL_GEO, STEEL_DARK_MAT, 0, 7.4, 0, 0, 0, 0, 1.63, 0.12, 1.63));
  group.add(mesh(CONE_GEO, RUST_MAT, 0, 8.35, 0, 0, 0, 0, 1.85, 0.9, 1.85));
  // Beacon kecil di atap.
  group.add(mesh(CYL_GEO, STEEL_DARK_MAT, 0, 8.82, 0, 0, 0, 0, 0.04, 0.2, 0.04));
  group.add(mesh(SPHERE_GEO, BEACON_MAT, 0, 8.97, 0, 0, 0, 0, 0.13, 0.13, 0.13));
  return { group, animations: [], beaconMats: [BEACON_MAT] };
}

function buildAcUnit(): DecorInstance {
  const group = new THREE.Group();
  group.name = 'decor_acunit';
  // 2 kaki pendek + bodi 1.8×1.1×0.8 + tutup atas.
  group.add(mesh(BOX_GEO, STEEL_DARK_MAT, -0.6, 0.17, 0, 0, 0, 0, 0.18, 0.35, 0.6));
  group.add(mesh(BOX_GEO, STEEL_DARK_MAT, 0.6, 0.17, 0, 0, 0, 0, 0.18, 0.35, 0.6));
  group.add(mesh(BOX_GEO, GALV_MAT, 0, 0.9, 0, 0, 0, 0, 1.8, 1.1, 0.8));
  group.add(mesh(BOX_GEO, STEEL_DARK_MAT, 0, 1.48, 0, 0, 0, 0, 1.84, 0.08, 0.84));
  // Fan disc gelap di muka depan (-z) + 3 bilah tipis + hub.
  group.add(mesh(CYL_GEO, DARK_MAT, -0.38, 0.95, -0.43, Math.PI / 2, 0, 0, 0.36, 0.06, 0.36));
  for (let i = 0; i < 3; i++) {
    group.add(
      mesh(BOX_GEO, STEEL_DARK_MAT, -0.38, 0.95, -0.48, 0, 0, (i * Math.PI * 2) / 3, 0.09, 0.6, 0.03),
    );
  }
  group.add(mesh(CYL_GEO, STEEL_MAT, -0.38, 0.95, -0.49, Math.PI / 2, 0, 0, 0.09, 0.1, 0.09));
  // 4 slat tipis miring di sisi kanan muka depan.
  for (let i = 0; i < 4; i++) {
    group.add(mesh(BOX_GEO, STEEL_DARK_MAT, 0.48, 0.62 + i * 0.22, -0.43, 0.4, 0, 0, 0.62, 0.07, 0.04));
  }
  // Pipa kecil di atap: tegak lalu belok horizontal.
  group.add(mesh(CYL_GEO, STEEL_MAT, 0.55, 1.74, 0.15, 0, 0, 0, 0.07, 0.5, 0.07));
  group.add(mesh(CYL_GEO, STEEL_MAT, 0.36, 1.97, 0.15, 0, 0, Math.PI / 2, 0.07, 0.42, 0.07));
  return { group, animations: [], beaconMats: [] };
}

function buildLamp(): DecorInstance {
  const group = new THREE.Group();
  group.name = 'decor_lamp';
  group.add(mesh(CYL_GEO, STEEL_DARK_MAT, 0, 0.12, 0, 0, 0, 0, 0.18, 0.25, 0.18));
  group.add(mesh(CYL_GEO, STEEL_DARK_MAT, 0, 1.9, 0, 0, 0, 0, 0.06, 3.4, 0.06));
  // Lengan horizontal + kepala sphere emissive hangat (statis).
  group.add(mesh(BOX_GEO, STEEL_DARK_MAT, 0.5, 3.55, 0, 0, 0, 0, 1.1, 0.08, 0.08));
  group.add(mesh(CYL_GEO, STEEL_DARK_MAT, 1.0, 3.5, 0, 0, 0, 0, 0.04, 0.14, 0.04));
  group.add(mesh(CYL_GEO, STEEL_DARK_MAT, 1.0, 3.58, 0, 0, 0, 0, 0.19, 0.1, 0.19));
  group.add(mesh(SPHERE_GEO, LAMP_HEAD_MAT, 1.0, 3.45, 0, 0, 0, 0, 0.16, 0.16, 0.16));
  return { group, animations: [], beaconMats: [] };
}

function buildCrane(): DecorInstance {
  const group = new THREE.Group();
  group.name = 'decor_crane';
  // Pondasi + mast lattice h9: 4 tiang sudut tipis di (±0.35, ±0.35).
  group.add(mesh(BOX_GEO, STEEL_DARK_MAT, 0, 0.125, 0, 0, 0, 0, 1.3, 0.25, 1.3));
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      group.add(mesh(BOX_GEO, STEEL_MAT, sx * 0.35, 4.5, sz * 0.35, 0, 0, 0, 0.12, 9, 0.12));
    }
  }
  // 3 ring brace yang mengelilingi mast.
  for (const y of [2.5, 5.0, 7.5]) {
    group.add(mesh(BOX_GEO, STEEL_MAT, 0, y, 0.35, 0, 0, 0, 0.82, 0.09, 0.09));
    group.add(mesh(BOX_GEO, STEEL_MAT, 0, y, -0.35, 0, 0, 0, 0.82, 0.09, 0.09));
    group.add(mesh(BOX_GEO, STEEL_MAT, 0.35, y, 0, 0, 0, 0, 0.09, 0.09, 0.82));
    group.add(mesh(BOX_GEO, STEEL_MAT, -0.35, y, 0, 0, 0, 0, 0.09, 0.09, 0.82));
  }
  // Puncak mast + tiang beacon.
  group.add(mesh(BOX_GEO, STEEL_DARK_MAT, 0, 9.05, 0, 0, 0, 0, 0.95, 0.3, 0.95));
  group.add(mesh(CYL_GEO, STEEL_DARK_MAT, 0, 9.55, 0, 0, 0, 0, 0.04, 0.7, 0.04));
  group.add(mesh(SPHERE_GEO, BEACON_MAT, 0, 9.98, 0, 0, 0, 0, 0.13, 0.13, 0.13));
  // Jib utama mengarah +x lokal (loader memutar grup via rotY): box panjang 8
  // dari mast sampai x=8, dengan ujung kuning dan trolley di bawahnya.
  group.add(mesh(BOX_GEO, GALV_MAT, 4, 9.3, 0, 0, 0, 0, 8, 0.24, 0.24));
  group.add(mesh(BOX_GEO, CRANE_YELLOW_MAT, 7.85, 9.3, 0, 0, 0, 0, 0.3, 0.28, 0.28));
  group.add(mesh(BOX_GEO, CRANE_YELLOW_MAT, 7.6, 9.08, 0, 0, 0, 0, 0.5, 0.2, 0.32));
  // Kabel tipis turun 3 dari ujung jib + hook box kecil di bawahnya.
  group.add(mesh(CYL_GEO, STEEL_DARK_MAT, 7.6, 7.68, 0, 0, 0, 0, 0.03, 3, 0.03));
  group.add(mesh(BOX_GEO, CRANE_YELLOW_MAT, 7.6, 6.05, 0, 0, 0, 0, 0.42, 0.3, 0.16));
  // Counter-jib pendek ke arah berlawanan (-x) + balok penyeimbang.
  group.add(mesh(BOX_GEO, STEEL_MAT, -1.25, 9.3, 0, 0, 0, 0, 2.5, 0.22, 0.22));
  group.add(mesh(BOX_GEO, STEEL_DARK_MAT, -2.55, 9.0, 0, 0, 0, 0, 0.7, 0.85, 0.55));
  return { group, animations: [], beaconMats: [BEACON_MAT] };
}

function buildTank(): DecorInstance {
  const group = new THREE.Group();
  group.name = 'decor_tank';
  // Rangka dasar + 2 pelana box penopang tangki.
  group.add(mesh(BOX_GEO, STEEL_DARK_MAT, 0, 0.09, 0, 0, 0, 0, 2.0, 0.18, 3.4));
  for (const z of [-1.0, 1.0]) {
    group.add(mesh(BOX_GEO, STEEL_DARK_MAT, 0, 0.85, z, 0, 0, 0, 1.5, 1.35, 0.35));
  }
  // Tangki horizontal: cylinder diputar sumbu X 90° sehingga axis-nya z
  // (scale lokal y = panjang sebelum rotasi). Pusat y2.2, r1.1, len3.2.
  group.add(mesh(CYL_GEO, GALV_MAT, 0, 2.2, 0, Math.PI / 2, 0, 0, 1.1, 3.2, 1.1));
  // 2 pita pengikat mengelilingi badan tangki.
  for (const z of [-0.9, 0.9]) {
    group.add(mesh(CYL_GEO, STEEL_DARK_MAT, 0, 2.2, z, Math.PI / 2, 0, 0, 1.14, 0.12, 1.14));
  }
  // Tutup cyl datar (manhole) di ujung depan -z + cakram kedua di ujung +z.
  group.add(mesh(CYL_GEO, STEEL_MAT, 0, 2.2, -1.63, Math.PI / 2, 0, 0, 0.38, 0.08, 0.38));
  group.add(mesh(CYL_GEO, STEEL_MAT, 0, 2.2, 1.63, Math.PI / 2, 0, 0, 0.38, 0.08, 0.38));
  // Pipa vertikal kecil ke atas dari puncak tangki + tutup cyl datar di ujungnya.
  group.add(mesh(CYL_GEO, STEEL_MAT, 0, 3.55, 1.0, 0, 0, 0, 0.14, 0.85, 0.14));
  group.add(mesh(CYL_GEO, STEEL_DARK_MAT, 0, 4.0, 1.0, 0, 0, 0, 0.23, 0.09, 0.23));
  return { group, animations: [], beaconMats: [] };
}

export function buildDecor(kind: DecorKind): DecorInstance {
  switch (kind) {
    case 'antenna':
      return buildAntenna();
    case 'palm':
      return buildPalm();
    case 'billboard':
      return buildBillboard();
    case 'watertower':
      return buildWaterTower();
    case 'acunit':
      return buildAcUnit();
    case 'lamp':
      return buildLamp();
    case 'crane':
      return buildCrane();
    case 'tank':
      return buildTank();
  }
}
