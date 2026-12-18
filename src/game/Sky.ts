import * as THREE from 'three';

/**
 * Shader dome langit + preset + skyline siluet (spec §6.4, Task 2).
 *
 * Konvensi arah matahari (sunDir = vektor unit dari origin menuju posisi matahari):
 * - `sunElevationDeg`: sudut di atas horizon (0 = horizon, 90 = zenith).
 * - `sunAzimuthDeg`: diukur dari -Z (arah lari game / "forward" lintasan):
 *     0° = -Z (lurus depan), +90° = +X (kanan), 180° = +Z (belakang), 270° = -X (kiri),
 *   positif berputar dari -Z ke +X. Rumus:
 *     x = sin(azimuth) * cos(elevation)
 *     y = sin(elevation)
 *     z = -cos(azimuth) * cos(elevation)
 *   Preset redDusk (elevasi 18°, azimuth 168°) dengan konvensi ini memberi
 *   matahari rendah di belakang-kanan pelari (didominasi +Z, sedikit +X),
 *   sehingga cahaya utama menyinari lintasan dari belakang pemain.
 *
 * Catatan cakupan: modul ini hanya membuat dome + skyline dan mengembalikan
 * `sunDir`. Field preset `fog` / `sunColor` / `sunIntensity` / `hemi*` adalah
 * data untuk integrator (main.ts, Task 5) yang memasang `scene.fog` dan
 * lampu-lampunya; `applyPreset` di sini hanya mengganti uniforms dome,
 * `sunDir`, dan warna material skyline.
 *
 * Skyline dibuat scene-level (bukan GLB) dengan matriks statis sekali di
 * ruang dunia sekitar origin, dan tidak pernah ditambahkan sebagai collider
 * apa pun — murni visual. Dome saja yang mengikuti fokus lewat `update()`.
 */
export interface SkyPreset {
  zenith: number;
  mid: number;
  horizon: number;
  below: number;
  sunGlow: number;
  fog: number;
  fogDensity: number;
  sunColor: number;
  sunIntensity: number;
  sunElevationDeg: number;
  sunAzimuthDeg: number;
  hemiSky: number;
  hemiGround: number;
  hemiIntensity: number;
  skylineNear: number;
  skylineFar: number;
  exposure: number;
  cloudOpacity: number;
  starOpacity: number;
}

/** Preset red-dusk persis spec §6.4, plus preset atmosfer per level lainnya. */
export const SKY_PRESETS: {
  redDusk: SkyPreset;
  goldenDawn: SkyPreset;
  noonBright: SkyPreset;
  overcast: SkyPreset;
  neonDusk: SkyPreset;
  moonlit: SkyPreset;
  auroraNight: SkyPreset;
  stormAmber: SkyPreset;
} = {
  redDusk: {
    zenith: 0x463363,
    mid: 0x9c4a63,
    horizon: 0xf79a58,
    below: 0x5a2f3d,
    sunGlow: 0xffc26b,
    fog: 0xef9a5c,
    fogDensity: 0.0032,
    sunColor: 0xffa257,
    sunIntensity: 3.4,
    sunElevationDeg: 18,
    sunAzimuthDeg: 40,
    hemiSky: 0xffd2a8,
    hemiGround: 0x9a6a44,
    hemiIntensity: 1.15,
    skylineNear: 0x3a2136,
    skylineFar: 0x8c4a4f,
    exposure: 1.22,
    cloudOpacity: 0.5,
    starOpacity: 0,
  },
  goldenDawn: {
    zenith: 0x6fa8dc,
    mid: 0xf2b183,
    horizon: 0xffd9a0,
    below: 0x8a6a52,
    sunGlow: 0xffe3b3,
    fog: 0xf7c489,
    fogDensity: 0.0028,
    sunColor: 0xffd9a8,
    sunIntensity: 3.2,
    sunElevationDeg: 24,
    sunAzimuthDeg: 55,
    hemiSky: 0xcfe4ff,
    hemiGround: 0xa88a68,
    hemiIntensity: 1.25,
    skylineNear: 0x5a6a80,
    skylineFar: 0xb0bdc9,
    exposure: 1.22,
    cloudOpacity: 0.5,
    starOpacity: 0,
  },
  noonBright: {
    zenith: 0x3d7bd9,
    mid: 0x7fb2e8,
    horizon: 0xcfe8ff,
    below: 0x6a7f92,
    sunGlow: 0xffffff,
    fog: 0xcfe0ee,
    fogDensity: 0.0022,
    sunColor: 0xfff4e0,
    sunIntensity: 3.6,
    sunElevationDeg: 58,
    sunAzimuthDeg: 35,
    hemiSky: 0xdff2ff,
    hemiGround: 0x9aa48c,
    hemiIntensity: 1.3,
    skylineNear: 0x54687e,
    skylineFar: 0xaebfd2,
    exposure: 1.25,
    cloudOpacity: 0.45,
    starOpacity: 0,
  },
  overcast: {
    zenith: 0x8fa3b8,
    mid: 0xb8c4cf,
    horizon: 0xdfe6ea,
    below: 0x707c88,
    sunGlow: 0xffffff,
    fog: 0xd4dde3,
    fogDensity: 0.0042,
    sunColor: 0xe8eef2,
    sunIntensity: 2.2,
    sunElevationDeg: 42,
    sunAzimuthDeg: 20,
    hemiSky: 0xe8f0f4,
    hemiGround: 0x8b95a0,
    hemiIntensity: 1.45,
    skylineNear: 0x66727e,
    skylineFar: 0xaeb8c0,
    exposure: 1.15,
    cloudOpacity: 0.8,
    starOpacity: 0,
  },
  neonDusk: {
    zenith: 0x2c1e5e,
    mid: 0x8a2f7a,
    horizon: 0xff7a59,
    below: 0x33183e,
    sunGlow: 0xff9ad5,
    fog: 0xc65d8a,
    fogDensity: 0.0034,
    sunColor: 0xff8a7a,
    sunIntensity: 3.0,
    sunElevationDeg: 12,
    sunAzimuthDeg: 150,
    hemiSky: 0xb48ce0,
    hemiGround: 0x5e3a52,
    hemiIntensity: 1.05,
    skylineNear: 0x241a3e,
    skylineFar: 0x6a4470,
    exposure: 1.18,
    cloudOpacity: 0.35,
    starOpacity: 0.35,
  },
  moonlit: {
    zenith: 0x16264d,
    mid: 0x33507e,
    horizon: 0x8fb0d8,
    below: 0x1c2440,
    sunGlow: 0xdceaff,
    fog: 0x7f9cc4,
    fogDensity: 0.0028,
    sunColor: 0xcfe0ff,
    sunIntensity: 2.3,
    sunElevationDeg: 38,
    sunAzimuthDeg: 220,
    hemiSky: 0x9db8e8,
    hemiGround: 0x3a4a66,
    hemiIntensity: 0.95,
    skylineNear: 0x1c2a44,
    skylineFar: 0x4a5f86,
    exposure: 1.12,
    cloudOpacity: 0.3,
    starOpacity: 0.9,
  },
  auroraNight: {
    zenith: 0x0d2b3d,
    mid: 0x14586e,
    horizon: 0x3fae9a,
    below: 0x16283d,
    sunGlow: 0xa8ffd9,
    fog: 0x4f9a92,
    fogDensity: 0.003,
    sunColor: 0xbfe8ff,
    sunIntensity: 2.0,
    sunElevationDeg: 30,
    sunAzimuthDeg: 200,
    hemiSky: 0x7fd8c8,
    hemiGround: 0x2e4a52,
    hemiIntensity: 0.9,
    skylineNear: 0x14262e,
    skylineFar: 0x35606a,
    exposure: 1.12,
    cloudOpacity: 0.25,
    starOpacity: 0.85,
  },
  stormAmber: {
    zenith: 0x4a4a5e,
    mid: 0x8a6a5e,
    horizon: 0xe09a5a,
    below: 0x3a3230,
    sunGlow: 0xffc98a,
    fog: 0xc78d64,
    fogDensity: 0.0052,
    sunColor: 0xffb877,
    sunIntensity: 2.8,
    sunElevationDeg: 16,
    sunAzimuthDeg: 120,
    hemiSky: 0xb8b0a8,
    hemiGround: 0x6a5548,
    hemiIntensity: 1.1,
    skylineNear: 0x2e2a30,
    skylineFar: 0x776258,
    exposure: 1.15,
    cloudOpacity: 0.7,
    starOpacity: 0,
  },
};

export type SkyPresetName = keyof typeof SKY_PRESETS;

// Pola Sky r187: proyeksikan lalu paksa depth ke far plane (z = w).
// Asal: examples/jsm/objects/Sky.js three r187 (vertexShader).
const SKY_VERTEX_SHADER = /* glsl */ `
  varying vec3 vWorldPosition;

  void main() {
    vec4 worldPosition = modelMatrix * vec4( position, 1.0 );
    vWorldPosition = worldPosition.xyz;

    gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );
    gl_Position.z = gl_Position.w; // set z to camera.far
  }
`;

// Gradasi 4 warna berdasar direction.y + glow matahari + dither halus anti-banding.
// Footer tonemapping/colorspace persis pola Sky r187 (tanpa EffectComposer).
const SKY_FRAGMENT_SHADER = /* glsl */ `
  uniform vec3 uZenith;
  uniform vec3 uMid;
  uniform vec3 uHorizon;
  uniform vec3 uBelow;
  uniform vec3 uSunGlow;
  uniform vec3 uSunDir;

  varying vec3 vWorldPosition;

  float hash( vec2 p ) {
    return fract( sin( dot( p, vec2( 12.9898, 78.233 ) ) ) * 43758.5453123 );
  }

  void main() {
    vec3 dir = normalize( vWorldPosition - cameraPosition );
    float h = dir.y;

    // horizon (h=0) -> mid (h~0.35) -> zenith (h~0.75), below ke bawah horizon
    vec3 color = mix( uHorizon, uMid, smoothstep( 0.0, 0.35, h ) );
    color = mix( color, uZenith, smoothstep( 0.25, 0.75, h ) );
    color = mix( uBelow, color, smoothstep( -0.25, 0.0, h ) );

    float sunAmount = pow( max( dot( dir, uSunDir ), 0.0 ), 8.0 );
    color += uSunGlow * sunAmount;

    // dither 1 LSB: sembunyikan banding gradien 8-bit tanpa mengubah warna rata-rata
    color += ( hash( gl_FragCoord.xy ) - 0.5 ) / 255.0;

    gl_FragColor = vec4( color, 1.0 );

    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

/** RNG seeded deterministik (mulberry32 lokal) — hasil skyline selalu sama antar-run. */
function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Tulis arah matahari dari elevation/azimuth preset ke `out` (konvensi di header file). */
function computeSunDir(p: SkyPreset, out: THREE.Vector3): THREE.Vector3 {
  const elevation = THREE.MathUtils.degToRad(p.sunElevationDeg);
  const azimuth = THREE.MathUtils.degToRad(p.sunAzimuthDeg);
  const cosElevation = Math.cos(elevation);
  return out
    .set(
      Math.sin(azimuth) * cosElevation,
      Math.sin(elevation),
      -Math.cos(azimuth) * cosElevation,
    )
    .normalize();
}

const SKYLINE_PER_LAYER = 70;

function createSkylineRing(
  material: THREE.MeshBasicMaterial,
  rng: () => number,
  radius: number,
  radiusJitter: number,
  heightMin: number,
  heightMax: number,
  name: string,
): THREE.InstancedMesh {
  const mesh = new THREE.InstancedMesh(
    new THREE.BoxGeometry(1, 1, 1),
    material,
    SKYLINE_PER_LAYER,
  );
  mesh.name = name;
  const dummy = new THREE.Object3D();
  const step = (Math.PI * 2) / SKYLINE_PER_LAYER;
  for (let i = 0; i < SKYLINE_PER_LAYER; i++) {
    const angle = i * step + (rng() - 0.5) * step * 0.8;
    const ringRadius = radius + (rng() - 0.5) * 2 * radiusJitter;
    const width = 8 + rng() * 14; // 8–22 m (sumbu tangensial)
    const depth = 8 + rng() * 10; // 8–18 m (sumbu radial)
    const height = heightMin + rng() * (heightMax - heightMin);
    // Alas di street plane y=-80 (safety_floor sudah dihapus total — kota
    // sekarang "di bawah", bukan terpotong di y=0). Ringgit dipusatkan ke
    // tengah course (z=-45), bukan origin.
    dummy.position.set(
      Math.cos(angle) * ringRadius,
      height / 2 - 40,
      Math.sin(angle) * ringRadius - 45,
    );
    // Lebar sejajar tangensial ring; jitter yaw kecil agar tidak kaku.
    dummy.rotation.set(0, -angle - Math.PI / 2 + (rng() - 0.5) * 0.3, 0);
    dummy.scale.set(width, height + 80, depth);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
  }
  mesh.instanceMatrix.needsUpdate = true;
  mesh.instanceMatrix.setUsage(THREE.StaticDrawUsage);
  mesh.matrixAutoUpdate = false;
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  mesh.frustumCulled = false;
  return mesh;
}

export function createSky(
  scene: THREE.Scene,
  preset: SkyPreset,
): {
  group: THREE.Group;
  sunDir: THREE.Vector3;
  applyPreset(p: SkyPreset): void;
  update(focus: THREE.Vector3): void;
  setSkylineVisible(v: boolean): void;
} {
  const sunDir = computeSunDir(preset, new THREE.Vector3());
  const zenithColor = new THREE.Color(preset.zenith);
  const midColor = new THREE.Color(preset.mid);
  const horizonColor = new THREE.Color(preset.horizon);
  const belowColor = new THREE.Color(preset.below);
  const sunGlowColor = new THREE.Color(preset.sunGlow);

  const domeMaterial = new THREE.ShaderMaterial({
    uniforms: {
      uZenith: { value: zenithColor },
      uMid: { value: midColor },
      uHorizon: { value: horizonColor },
      uBelow: { value: belowColor },
      uSunGlow: { value: sunGlowColor },
      // Referensi sama dengan sunDir yang dikembalikan: mengutak-atik sunDir
      // (atau applyPreset) otomatis terlihat di shader tanpa copy tambahan.
      uSunDir: { value: sunDir },
    },
    vertexShader: SKY_VERTEX_SHADER,
    fragmentShader: SKY_FRAGMENT_SHADER,
    side: THREE.BackSide,
    depthWrite: false,
  });

  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(48, 32, 15),
    domeMaterial,
  );
  dome.name = 'skyDome';
  dome.frustumCulled = false;

  const group = new THREE.Group();
  group.name = 'sky';
  group.add(dome);

  // Sun halo sprite riding the sun direction (cheap lens glow).
  const haloCanvas = document.createElement('canvas');
  haloCanvas.width = 128;
  haloCanvas.height = 128;
  const haloCtx = haloCanvas.getContext('2d')!;
  const haloGrad = haloCtx.createRadialGradient(64, 64, 0, 64, 64, 64);
  haloGrad.addColorStop(0, 'rgba(255,255,255,0.9)');
  haloGrad.addColorStop(0.35, 'rgba(255,255,255,0.35)');
  haloGrad.addColorStop(1, 'rgba(255,255,255,0)');
  haloCtx.fillStyle = haloGrad;
  haloCtx.fillRect(0, 0, 128, 128);
  const haloTexture = new THREE.CanvasTexture(haloCanvas);
  const haloMaterial = new THREE.SpriteMaterial({
    map: haloTexture,
    color: preset.sunGlow,
    transparent: true,
    opacity: 0.55,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    fog: false,
  });
  const halo = new THREE.Sprite(haloMaterial);
  halo.name = 'sunHalo';
  halo.position.copy(sunDir).multiplyScalar(44);
  halo.scale.set(22, 22, 1);
  halo.frustumCulled = false;
  group.add(halo);

  // Awan: satu canvas blob dishare ke 12 sprite di ring sekitar fokus.
  const cloudCanvas = document.createElement('canvas');
  cloudCanvas.width = 256;
  cloudCanvas.height = 128;
  const cloudCtx = cloudCanvas.getContext('2d')!;
  const cloudBlobs: [number, number, number][] = [
    [64, 74, 52],
    [110, 62, 68],
    [155, 58, 74],
    [198, 74, 52],
    [128, 82, 60],
    [88, 84, 44],
    [176, 84, 46],
  ];
  for (const [bx, by, br] of cloudBlobs) {
    const grad = cloudCtx.createRadialGradient(bx, by, 0, bx, by, br);
    grad.addColorStop(0, 'rgba(255,255,255,0.85)');
    grad.addColorStop(0.55, 'rgba(255,255,255,0.38)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    cloudCtx.fillStyle = grad;
    cloudCtx.fillRect(bx - br, by - br, br * 2, br * 2);
  }
  const cloudTexture = new THREE.CanvasTexture(cloudCanvas);
  cloudTexture.colorSpace = THREE.SRGBColorSpace;
  const cloudMaterial = new THREE.SpriteMaterial({
    map: cloudTexture,
    transparent: true,
    depthWrite: false,
    fog: false,
    opacity: preset.cloudOpacity,
  });
  const cloudGroup = new THREE.Group();
  cloudGroup.name = 'skyClouds';
  const cloudRng = mulberry32(4242);
  for (let i = 0; i < 12; i++) {
    const sprite = new THREE.Sprite(cloudMaterial);
    const angle = cloudRng() * Math.PI * 2;
    const radius = 150 + cloudRng() * 80;
    sprite.position.set(
      Math.cos(angle) * radius,
      35 + cloudRng() * 40,
      Math.sin(angle) * radius,
    );
    sprite.scale.set(60 + cloudRng() * 60, 18 + cloudRng() * 12, 1);
    cloudGroup.add(sprite);
  }
  group.add(cloudGroup);

  // Bintang: 420 titik seeded di sphere radius 46, hanya arah y > 0.08.
  const starMaterial = new THREE.PointsMaterial({
    color: 0xffffff,
    size: 0.55,
    sizeAttenuation: true,
    transparent: true,
    opacity: preset.starOpacity,
    depthWrite: false,
    fog: false,
  });
  const starPositions = new Float32Array(420 * 3);
  const starRng = mulberry32(20240);
  for (let i = 0; i < 420; i++) {
    const theta = starRng() * Math.PI * 2;
    const y = 0.08 + starRng() * 0.92;
    const r = Math.sqrt(Math.max(0, 1 - y * y));
    starPositions[i * 3] = Math.cos(theta) * r * 46;
    starPositions[i * 3 + 1] = y * 46;
    starPositions[i * 3 + 2] = Math.sin(theta) * r * 46;
  }
  const starGeometry = new THREE.BufferGeometry();
  starGeometry.setAttribute(
    'position',
    new THREE.BufferAttribute(starPositions, 3),
  );
  const stars = new THREE.Points(starGeometry, starMaterial);
  stars.name = 'skyStars';
  stars.frustumCulled = false;
  group.add(stars);

  let lastUpdateNow = performance.now();
  scene.add(group);

  // Skyline scene-level: ditambahkan langsung ke scene (bukan ke group dome,
  // bukan GLB), matriks statis di ruang dunia — tidak pernah jadi collider.
  const skylineNearMaterial = new THREE.MeshBasicMaterial({
    color: preset.skylineNear,
    fog: true,
  });
  const skylineFarMaterial = new THREE.MeshBasicMaterial({
    color: preset.skylineFar,
    fog: false,
  });
  const rng = mulberry32(1337);
  const skylineNear = createSkylineRing(
    skylineNearMaterial,
    rng,
    135,
    6,
    12,
    38,
    'skylineNear',
  );
  const skylineFar = createSkylineRing(
    skylineFarMaterial,
    rng,
    215,
    10,
    30,
    80,
    'skylineFar',
  );
  scene.add(skylineNear);
  scene.add(skylineFar);

  // Void di bawah course (upgrade void 2026-12-14): street plane di y=-80
  // (1 draw, tekstur grid jalan canvas) + cloud puffs opaque instanced di sisi
  // course (1 draw, tanpa blending — murah di Mali-G52). Keduanya statik di
  // ruang dunia, tidak pernah jadi collider, ikut toggle skyline di quality step.
  const streetCanvas = document.createElement('canvas');
  streetCanvas.width = 512;
  streetCanvas.height = 512;
  const sctx = streetCanvas.getContext('2d')!;
  sctx.fillStyle = '#262a31';
  sctx.fillRect(0, 0, 512, 512);
  const srnd = mulberry32(4242);
  for (let i = 0; i < 90; i++) {
    sctx.fillStyle = srnd() > 0.5 ? 'rgba(255,255,255,0.045)' : 'rgba(0,0,0,0.16)';
    sctx.fillRect(srnd() * 512, srnd() * 512, 12 + srnd() * 40, 12 + srnd() * 40);
  }
  sctx.fillStyle = '#41464f';
  for (let p = 0; p < 512; p += 128) {
    sctx.fillRect(p, 0, 34, 512);
    sctx.fillRect(0, p, 512, 34);
  }
  sctx.fillStyle = 'rgba(232,205,120,0.75)';
  for (let p = 17; p < 512; p += 128) {
    for (let d = 4; d < 512; d += 36) {
      sctx.fillRect(p, d, 3, 16);
      sctx.fillRect(d, p, 16, 3);
    }
  }
  const streetTex = new THREE.CanvasTexture(streetCanvas);
  streetTex.wrapS = streetTex.wrapT = THREE.RepeatWrapping;
  streetTex.repeat.set(18, 18);
  streetTex.colorSpace = THREE.SRGBColorSpace;
  streetTex.anisotropy = 4;
  const streetPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(700, 700),
    new THREE.MeshBasicMaterial({ map: streetTex, fog: true }),
  );
  streetPlane.name = 'streetPlane';
  streetPlane.rotation.x = -Math.PI / 2;
  streetPlane.position.set(0, -80, -45);
  streetPlane.castShadow = false;
  streetPlane.receiveShadow = false;
  scene.add(streetPlane);

  const cloudPuffMat = new THREE.MeshBasicMaterial({ color: 0xffffff, fog: true });
  const cloudWhite = new THREE.Color(0xffffff);
  const cloudPuffs = new THREE.InstancedMesh(
    new THREE.IcosahedronGeometry(1, 0),
    cloudPuffMat,
    26,
  );
  cloudPuffs.name = 'cloudPuffs';
  const puffDummy = new THREE.Object3D();
  for (let i = 0; i < 26; i++) {
    const a = rng() * Math.PI * 2;
    const r = 26 + rng() * 55;
    puffDummy.position.set(Math.cos(a) * r, -24 - rng() * 16, Math.sin(a) * r - 45);
    puffDummy.rotation.set(0, rng() * Math.PI, 0);
    puffDummy.scale.set(5 + rng() * 9, 1.6 + rng() * 1.8, 3.5 + rng() * 5);
    puffDummy.updateMatrix();
    cloudPuffs.setMatrixAt(i, puffDummy.matrix);
  }
  cloudPuffs.instanceMatrix.needsUpdate = true;
  cloudPuffs.castShadow = false;
  cloudPuffs.receiveShadow = false;
  cloudPuffs.frustumCulled = false;
  scene.add(cloudPuffs);

  return {
    group,
    sunDir,
    applyPreset(p: SkyPreset): void {
      computeSunDir(p, sunDir);
      zenithColor.setHex(p.zenith);
      midColor.setHex(p.mid);
      horizonColor.setHex(p.horizon);
      belowColor.setHex(p.below);
      sunGlowColor.setHex(p.sunGlow);
      skylineNearMaterial.color.setHex(p.skylineNear);
      skylineFarMaterial.color.setHex(p.skylineFar);
      cloudMaterial.opacity = p.cloudOpacity;
      cloudPuffMat.color.copy(horizonColor).lerp(cloudWhite, 0.35);
      starMaterial.opacity = p.starOpacity;
      halo.position.copy(sunDir).multiplyScalar(44);
      haloMaterial.color.setHex(p.sunGlow);
    },
    update(focus: THREE.Vector3): void {
      const now = performance.now();
      const dt = (now - lastUpdateNow) / 1000;
      lastUpdateNow = now;
      cloudGroup.rotation.y += dt * 0.004;
      group.position.copy(focus);
    },
    setSkylineVisible(v: boolean): void {
      skylineNear.visible = v;
      skylineFar.visible = v;
      streetPlane.visible = v;
      cloudPuffs.visible = v;
    },
  };
}
