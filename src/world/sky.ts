/**
 * sky.ts — shader langit prosedural (gradien + matahari + awan FBM + bintang),
 * preset atmosfer per level, dan IBL dari HDRI CC0 Poly Haven.
 */
import * as THREE from 'three';
import { RGBELoader } from 'three/addons/loaders/RGBELoader.js';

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
  exposure: number;
  cloud: number;
  stars: number;
  /** HDRI environment map (public/hdri/<name>.hdr). */
  env: 'dawn' | 'day' | 'night' | 'aurora';
  envIntensity: number;
}

export const SKY_PRESETS = {
  redDusk: {
    zenith: 0x241d3d, mid: 0x6b3355, horizon: 0xff8a4c, below: 0x2a1c2a,
    sunGlow: 0xffb066, fog: 0xc97448, fogDensity: 0.0028,
    sunColor: 0xffb070, sunIntensity: 2.7, sunElevationDeg: 14, sunAzimuthDeg: 30,
    hemiSky: 0xffcf9e, hemiGround: 0x4a2a38, hemiIntensity: 0.55,
    exposure: 1.05, cloud: 0.55, stars: 0.05, env: 'dawn', envIntensity: 0.5,
  },
  goldenDawn: {
    zenith: 0x3b6ea8, mid: 0xd98a5e, horizon: 0xffd9a0, below: 0x6a4a3a,
    sunGlow: 0xffe3b3, fog: 0xe8ae76, fogDensity: 0.0024,
    sunColor: 0xffe0b0, sunIntensity: 3.0, sunElevationDeg: 22, sunAzimuthDeg: 50,
    hemiSky: 0xdbe9ff, hemiGround: 0x8a6a4d, hemiIntensity: 0.62,
    exposure: 1.0, cloud: 0.5, stars: 0, env: 'dawn', envIntensity: 0.55,
  },
  noonBright: {
    zenith: 0x2f6fd0, mid: 0x7fb2e8, horizon: 0xd6ebff, below: 0x6a7f92,
    sunGlow: 0xffffff, fog: 0xc8ddf0, fogDensity: 0.0020,
    sunColor: 0xfff6e6, sunIntensity: 3.2, sunElevationDeg: 55, sunAzimuthDeg: 30,
    hemiSky: 0xe6f4ff, hemiGround: 0x8f9a86, hemiIntensity: 0.78,
    exposure: 0.95, cloud: 0.4, stars: 0, env: 'day', envIntensity: 0.65,
  },
  overcast: {
    zenith: 0x7c8ea3, mid: 0xaab8c6, horizon: 0xd9e2e9, below: 0x707c88,
    sunGlow: 0xffffff, fog: 0xc6d2dc, fogDensity: 0.0036,
    sunColor: 0xe8eef2, sunIntensity: 1.7, sunElevationDeg: 40, sunAzimuthDeg: 20,
    hemiSky: 0xe6f0f6, hemiGround: 0x7d8792, hemiIntensity: 1.0,
    exposure: 1.0, cloud: 0.86, stars: 0, env: 'day', envIntensity: 0.7,
  },
  neonDusk: {
    zenith: 0x150f36, mid: 0x5c1f66, horizon: 0xff5a7a, below: 0x25142e,
    sunGlow: 0xff9ad5, fog: 0x7c2c68, fogDensity: 0.0030,
    sunColor: 0xff7a8a, sunIntensity: 2.2, sunElevationDeg: 8, sunAzimuthDeg: 150,
    hemiSky: 0xa070d8, hemiGround: 0x3a2044, hemiIntensity: 0.5,
    exposure: 1.05, cloud: 0.45, stars: 0.55, env: 'night', envIntensity: 0.45,
  },
  moonlit: {
    zenith: 0x081226, mid: 0x1b3358, horizon: 0x6f96c8, below: 0x0c1424,
    sunGlow: 0xdceaff, fog: 0x3f5c8a, fogDensity: 0.0026,
    sunColor: 0xc9dcff, sunIntensity: 1.9, sunElevationDeg: 35, sunAzimuthDeg: 220,
    hemiSky: 0x8aa8e0, hemiGround: 0x263248, hemiIntensity: 0.5,
    exposure: 1.05, cloud: 0.35, stars: 0.9, env: 'night', envIntensity: 0.4,
  },
  auroraNight: {
    zenith: 0x061a24, mid: 0x0d4457, horizon: 0x3aa88f, below: 0x0a1a24,
    sunGlow: 0xa8ffd9, fog: 0x2c6c6a, fogDensity: 0.0028,
    sunColor: 0xb9e8ff, sunIntensity: 1.6, sunElevationDeg: 28, sunAzimuthDeg: 200,
    hemiSky: 0x6fd0c0, hemiGround: 0x1e343c, hemiIntensity: 0.5,
    exposure: 1.05, cloud: 0.3, stars: 0.85, env: 'aurora', envIntensity: 0.45,
  },
  stormAmber: {
    zenith: 0x2a2534, mid: 0x6a4a44, horizon: 0xe08a4a, below: 0x2e2422,
    sunGlow: 0xffc98a, fog: 0x9c6248, fogDensity: 0.0040,
    sunColor: 0xffb070, sunIntensity: 2.0, sunElevationDeg: 14, sunAzimuthDeg: 120,
    hemiSky: 0xa89a94, hemiGround: 0x4a3a32, hemiIntensity: 0.62,
    exposure: 1.0, cloud: 0.82, stars: 0, env: 'dawn', envIntensity: 0.45,
  },
} satisfies Record<string, SkyPreset>;

export type SkyPresetName = keyof typeof SKY_PRESETS;

const VERT = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = position;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    gl_Position.z = gl_Position.w; // far plane
  }
`;

const FRAG = /* glsl */ `
  precision highp float;
  uniform vec3 uZenith;
  uniform vec3 uMid;
  uniform vec3 uHorizon;
  uniform vec3 uBelow;
  uniform vec3 uSunGlow;
  uniform vec3 uSunColor;
  uniform vec3 uSunDir;
  uniform float uTime;
  uniform float uCloud;
  uniform float uStars;
  uniform float uFogDensity;
  varying vec3 vDir;

  float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }
  float vnoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = hash21(i);
    float b = hash21(i + vec2(1.0, 0.0));
    float c = hash21(i + vec2(0.0, 1.0));
    float d = hash21(i + vec2(1.0, 1.0));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
  }
  float fbm(vec2 p) {
    float v = 0.0;
    float a = 0.5;
    mat2 rot = mat2(0.8, -0.6, 0.6, 0.8);
    for (int i = 0; i < 4; i++) {
      v += a * vnoise(p);
      p = rot * p * 2.03 + 11.7;
      a *= 0.5;
    }
    return v;
  }

  void main() {
    vec3 dir = normalize(vDir);
    float h = dir.y;

    vec3 col = mix(uHorizon, uMid, smoothstep(0.0, 0.38, h));
    col = mix(col, uZenith, smoothstep(0.22, 0.85, h));
    col = mix(uBelow, col, smoothstep(-0.22, 0.0, h));

    float sd = max(dot(dir, uSunDir), 0.0);
    // wide warm glow + tight halo
    col += uSunGlow * pow(sd, 6.0) * 0.28;
    col += uSunGlow * pow(sd, 42.0) * 0.55;
    // sun disc
    float disc = smoothstep(0.99955, 0.99985, sd);
    col += uSunColor * disc * 14.0;

    // ---- clouds (projected dome plane, perspective-correct-ish) ----
    if (uCloud > 0.001) {
      float y = max(h + 0.16, 0.05);
      vec2 uv = dir.xz / y * 0.42;
      vec2 wind = vec2(uTime * 0.0035, uTime * 0.0018);
      float n = fbm(uv + wind);
      float n2 = fbm(uv * 2.7 - wind * 1.4 + 3.1);
      float dens = n * 0.72 + n2 * 0.28;
      float cover = smoothstep(0.50 - uCloud * 0.30, 0.72 - uCloud * 0.20, dens);
      cover *= smoothstep(0.0, 0.16, h);
      // fake scattering: edges facing the sun glow, cores stay cooler
      float sunSide = pow(max(dot(normalize(vec3(dir.x, 0.25, dir.z)), uSunDir), 0.0), 2.0);
      vec3 cloudShadow = mix(uMid, uZenith, 0.45) * 0.7;
      vec3 cloudLit = mix(uHorizon, uSunGlow, 0.55) * (0.9 + sunSide * 0.9);
      vec3 ccol = mix(cloudShadow, cloudLit, clamp(n2 * 1.25 + sunSide * 0.35, 0.0, 1.0));
      col = mix(col, ccol, cover * (0.55 + 0.35 * uCloud));
    }

    // ---- stars ----
    if (uStars > 0.001 && h > 0.0) {
      vec2 sp = vec2(atan(dir.z, dir.x) * 90.0, asin(clamp(h, 0.0, 1.0)) * 160.0);
      vec2 cell = floor(sp);
      vec2 f = fract(sp);
      float rnd = hash21(cell);
      float star = step(0.985, rnd);
      float tw = 0.65 + 0.35 * sin(uTime * (1.0 + rnd * 4.0) + rnd * 30.0);
      float d = length(f - 0.5);
      star *= smoothstep(0.42, 0.06, d);
      col += vec3(0.85, 0.92, 1.0) * star * tw * uStars * smoothstep(0.0, 0.25, h) * 2.2;
    }

    // horizon haze band
    float haze = exp(-abs(h) * 16.0);
    col = mix(col, mix(uHorizon, uFogDensity > 0.0 ? uHorizon : uHorizon, 1.0), haze * 0.35);

    // dither against banding
    col += (hash21(gl_FragCoord.xy + fract(uTime)) - 0.5) * (1.2 / 255.0);

    gl_FragColor = vec4(col, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export function sunDirFromPreset(p: SkyPreset, out: THREE.Vector3): THREE.Vector3 {
  const el = THREE.MathUtils.degToRad(p.sunElevationDeg);
  const az = THREE.MathUtils.degToRad(p.sunAzimuthDeg);
  const ce = Math.cos(el);
  return out
    .set(Math.sin(az) * ce, Math.sin(el), -Math.cos(az) * ce)
    .normalize();
}

export class Sky {
  readonly sunDir = new THREE.Vector3(0, 0.3, -1);
  readonly uniforms: Record<string, THREE.IUniform>;
  private mesh: THREE.Mesh;
  private envCache = new Map<string, THREE.Texture>();
  private envPending = new Set<string>();
  private pmrem: THREE.PMREMGenerator;
  private scene: THREE.Scene;
  private currentPreset: SkyPreset | null = null;

  constructor(scene: THREE.Scene, renderer: THREE.WebGLRenderer) {
    this.scene = scene;
    this.pmrem = new THREE.PMREMGenerator(renderer);
    this.uniforms = {
      uZenith: { value: new THREE.Color(0x241d3d) },
      uMid: { value: new THREE.Color(0x6b3355) },
      uHorizon: { value: new THREE.Color(0xff8a4c) },
      uBelow: { value: new THREE.Color(0x2a1c2a) },
      uSunGlow: { value: new THREE.Color(0xffb066) },
      uSunColor: { value: new THREE.Color(0xffb070) },
      uSunDir: { value: this.sunDir },
      uTime: { value: 0 },
      uCloud: { value: 0.5 },
      uStars: { value: 0 },
      uFogDensity: { value: 0.003 },
    };
    const mat = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader: VERT,
      fragmentShader: FRAG,
      side: THREE.BackSide,
      depthWrite: false,
      depthTest: true,
      fog: false,
      toneMapped: true,
    });
    // Low-poly sphere is plenty for a direction-only shader.
    this.mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 40, 24), mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 900; // draw after opaque geometry → only visible sky pixels shade
    this.mesh.matrixAutoUpdate = true;
    scene.add(this.mesh);
  }

  applyPreset(p: SkyPreset, camera: THREE.Camera): void {
    this.currentPreset = p;
    (this.uniforms.uZenith.value as THREE.Color).setHex(p.zenith);
    (this.uniforms.uMid.value as THREE.Color).setHex(p.mid);
    (this.uniforms.uHorizon.value as THREE.Color).setHex(p.horizon);
    (this.uniforms.uBelow.value as THREE.Color).setHex(p.below);
    (this.uniforms.uSunGlow.value as THREE.Color).setHex(p.sunGlow);
    (this.uniforms.uSunColor.value as THREE.Color).setHex(p.sunColor);
    this.uniforms.uCloud.value = p.cloud;
    this.uniforms.uStars.value = p.stars;
    this.uniforms.uFogDensity.value = p.fogDensity;
    sunDirFromPreset(p, this.sunDir);
    this.mesh.position.copy(camera.position);
    void this.ensureEnv(p);
  }

  private async ensureEnv(p: SkyPreset): Promise<void> {
    const key = p.env;
    if (this.envCache.has(key)) {
      this.scene.environment = this.envCache.get(key)!;
      this.scene.environmentIntensity = p.envIntensity * 0.85;
      return;
    }
    if (this.envPending.has(key)) return;
    this.envPending.add(key);
    try {
      const tex = await new RGBELoader().loadAsync(
        `${import.meta.env.BASE_URL}hdri/${key}.hdr`,
      );
      const env = this.pmrem.fromEquirectangular(tex).texture;
      tex.dispose();
      this.envCache.set(key, env);
      this.scene.environment = env;
      this.scene.environmentIntensity = p.envIntensity * 0.85;
    } catch (err) {
      console.warn('[Sky] HDRI gagal dimuat:', key, err);
    } finally {
      this.envPending.delete(key);
    }
  }

  update(time: number, camera: THREE.Camera): void {
    this.uniforms.uTime.value = time;
    this.mesh.position.copy(camera.position);
  }

  dispose(): void {
    this.pmrem.dispose();
    for (const t of this.envCache.values()) t.dispose();
    this.envCache.clear();
  }
}
