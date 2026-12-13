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
}

/** Preset red-dusk persis spec §6.4. */
export const SKY_PRESETS: { redDusk: SkyPreset } = {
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
  },
};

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
    dummy.position.set(
      Math.cos(angle) * ringRadius,
      height / 2,
      Math.sin(angle) * ringRadius,
    );
    // Lebar sejajar tangensial ring; jitter yaw kecil agar tidak kaku.
    dummy.rotation.set(0, -angle - Math.PI / 2 + (rng() - 0.5) * 0.3, 0);
    dummy.scale.set(width, height, depth);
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
    },
    update(focus: THREE.Vector3): void {
      group.position.copy(focus);
    },
    setSkylineVisible(v: boolean): void {
      skylineNear.visible = v;
      skylineFar.visible = v;
    },
  };
}
