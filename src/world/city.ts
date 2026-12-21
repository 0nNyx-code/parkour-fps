/**
 * city.ts — latar kota jauh (InstancedMesh per sektor, shader jendela
 * prosedural + fog) dan laut awan di bawah lintasan.
 */
import * as THREE from 'three';

export interface CityOptions {
  /** Pusat koridor level (x, z). */
  center: THREE.Vector3;
  /** Panjang koridor (m) untuk sebaran gedung. */
  span: number;
  seed?: number;
  fogColor: number;
  fogDensity: number;
  sunDir: THREE.Vector3;
  sunColor: number;
  ambient: number;
}

function mulberry32(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const CITY_VERT = /* glsl */ `
  varying vec3 vWorld;
  varying vec3 vNormal;
  void main() {
    vec4 lp = vec4(position, 1.0);
    vec3 ln = normal;
    #ifdef USE_INSTANCING
      lp = instanceMatrix * lp;
      ln = mat3(instanceMatrix) * ln;
    #endif
    vec4 wp = modelMatrix * lp;
    vWorld = wp.xyz;
    vNormal = normalize(mat3(modelMatrix) * ln);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const CITY_FRAG = /* glsl */ `
  precision highp float;
  uniform vec3 uSunDir;
  uniform vec3 uSunColor;
  uniform vec3 uFogColor;
  uniform vec3 uWindowWarm;
  uniform vec3 uWindowCool;
  uniform float uFogDensity;
  uniform float uAmbient;
  varying vec3 vWorld;
  varying vec3 vNormal;

  float hash(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  void main() {
    vec3 n = normalize(vNormal);
    float diff = max(dot(n, uSunDir), 0.0);
    vec2 id = floor(vWorld.xz * 0.06);
    vec3 base = mix(vec3(0.030, 0.038, 0.052), vec3(0.075, 0.090, 0.115), hash(id));
    vec3 col = base * (uAmbient + diff * uSunColor * 1.1);

    if (abs(n.y) < 0.5) {
      float u = abs(n.x) > 0.5 ? vWorld.z : vWorld.x;
      vec2 cs = vec2(1.15, 1.85);
      vec2 g = vec2(u, vWorld.y) / cs;
      vec2 cell = floor(g);
      vec2 f = fract(g);
      float rnd = hash(cell + id * 17.0);
      float lit = step(0.70, rnd);
      vec2 win = smoothstep(vec2(0.22, 0.30), vec2(0.34, 0.40), f)
               * (1.0 - smoothstep(vec2(0.68, 0.72), vec2(0.80, 0.84), f));
      float mask = win.x * win.y;
      // matikan jendela di podium & sangat tinggi
      mask *= smoothstep(0.0, 11.0, vWorld.y);
      vec3 wcol = mix(uWindowCool, uWindowWarm, step(0.42, hash(cell + 9.1)));
      float flicker = 0.82 + 0.18 * hash(cell * 1.7 + id);
      float wfade = 0.35 + 0.65 * (1.0 - smoothstep(70.0, 280.0, length(vWorld - cameraPosition)));
      col += wcol * mask * lit * 0.95 * flicker * wfade;
      // lantai horizontal gelap tiap beberapa lantai
      col *= 0.86 + 0.14 * smoothstep(0.0, 0.45, abs(fract(g.y / 7.0) - 0.5) * 2.0);
      // horizontal floor bands
      col *= 0.88 + 0.12 * smoothstep(0.0, 0.5, abs(f.y - 0.5) * 2.0);
    } else {
      col *= 0.62;
      col += uSunColor * diff * 0.005;
    }

    float depth = length(vWorld - cameraPosition);
    float fogF = 1.0 - exp(-uFogDensity * uFogDensity * depth * depth);
    col = mix(col, uFogColor, clamp(fogF, 0.0, 1.0));

    gl_FragColor = vec4(col, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

const CLOUD_VERT = /* glsl */ `
  varying vec3 vWorld;
  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorld = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const CLOUD_FRAG = /* glsl */ `
  precision highp float;
  uniform float uTime;
  uniform float uFogDensity;
  uniform vec3 uFogColor;
  uniform vec3 uLit;
  uniform vec3 uShadow;
  uniform vec3 uSunDir;
  varying vec3 vWorld;

  float hash(vec2 p) {
    p = fract(p * vec2(127.1, 311.7));
    p += dot(p, p + 34.12);
    return fract(p.x * p.y);
  }
  float vnoise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
  }
  float fbm(vec2 p) {
    float v = 0.0, a = 0.55;
    mat2 rot = mat2(0.8, -0.6, 0.6, 0.8);
    for (int i = 0; i < 4; i++) {
      v += a * vnoise(p);
      p = rot * p * 2.07 + 5.3;
      a *= 0.5;
    }
    return v;
  }

  void main() {
    vec2 p = vWorld.xz * 0.017;
    vec2 wind = vec2(uTime * 0.008, uTime * 0.005);
    float n = fbm(p + wind);
    float n2 = fbm(p * 2.6 - wind * 1.7 + 1.3);
    float d = n * 0.7 + n2 * 0.3;
    float cloud = smoothstep(0.33, 0.67, d);
    // lighting from sun side using finite difference
    float d2 = fbm(p + wind + normalize(uSunDir.xz + 0.0001) * 0.08);
    float lit = clamp(0.5 + (n - d2) * 4.0, 0.0, 1.0);
    vec3 col = mix(uShadow, uLit, cloud * 0.55 + lit * cloud * 0.65);
    float depth = length(vWorld - cameraPosition);
    float fogF = 1.0 - exp(-uFogDensity * uFogDensity * depth * depth * 0.55);
    col = mix(col, uFogColor, clamp(fogF * 1.15, 0.0, 1.0));
    gl_FragColor = vec4(col, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export class City {
  readonly group = new THREE.Group();
  private towers = new THREE.Group();
  private clouds: THREE.Mesh;
  private cloudMat: THREE.ShaderMaterial;
  private cityMats: THREE.ShaderMaterial[] = [];

  constructor(scene: THREE.Scene, opts: CityOptions) {
    this.group.name = 'farCity';
    const rng = mulberry32(opts.seed ?? 1337);
    const sunDir = opts.sunDir.clone().normalize();

    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uSunDir: { value: sunDir },
        uSunColor: { value: new THREE.Color(opts.sunColor) },
        uFogColor: { value: new THREE.Color(opts.fogColor) },
        uWindowWarm: { value: new THREE.Color(0xffb066) },
        uWindowCool: { value: new THREE.Color(0x9fd2ff) },
        uFogDensity: { value: opts.fogDensity },
        uAmbient: { value: opts.ambient },
      },
      vertexShader: CITY_VERT,
      fragmentShader: CITY_FRAG,
    });
    this.cityMats.push(mat);

    interface Inst {
      matrix: THREE.Matrix4;
      sector: number;
    }
    const lists: Inst[][] = [[], [], [], []];
    const cx = opts.center.x;
    const cz = opts.center.z;
    const span = opts.span;
    const count = 240;
    const m4 = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const s = new THREE.Vector3();
    const p = new THREE.Vector3();
    for (let i = 0; i < count; i++) {
      // sample around corridor with a clear zone near the track (|x| < 24)
      let x = (rng() * 2 - 1) * 330;
      const z = cz + (rng() * 2 - 1) * (span * 0.78 + 90);
      if (Math.abs(x - cx) < 54) x = Math.sign(x - cx || 1) * (54 + rng() * 70);
      const w = 10 + rng() * 18;
      const d = 10 + rng() * 20;
      const distX = Math.abs(x - cx);
      const hMax = Math.min(190, 55 + distX * 0.55);
      const h = 28 + Math.pow(rng(), 1.6) * hMax;
      const baseY = -34;
      p.set(cx + x, baseY + h / 2, z);
      s.set(w, h, d);
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), rng() * Math.PI);
      m4.compose(p, q, s);
      const sector = (x > 0 ? 1 : 0) + (z > cz ? 2 : 0);
      lists[sector].push({ matrix: m4.clone(), sector });
    }

    const box = new THREE.BoxGeometry(1, 1, 1);
    box.translate(0, 0, 0);
    for (let sIdx = 0; sIdx < 4; sIdx++) {
      const arr = lists[sIdx];
      if (arr.length === 0) continue;
      const im = new THREE.InstancedMesh(box, mat, arr.length);
      im.name = `city_sector_${sIdx}`;
      for (let k = 0; k < arr.length; k++) im.setMatrixAt(k, arr[k].matrix);
      im.instanceMatrix.needsUpdate = true;
      im.computeBoundingSphere();
      im.frustumCulled = true;
      im.castShadow = false;
      im.receiveShadow = false;
      im.matrixAutoUpdate = false;
      this.towers.add(im);
    }
    this.group.add(this.towers);

    // ---- cloud sea ----
    this.cloudMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uFogDensity: { value: opts.fogDensity },
        uFogColor: { value: new THREE.Color(opts.fogColor) },
        uLit: { value: new THREE.Color(0xffffff).lerp(new THREE.Color(opts.sunColor), 0.5) },
        uShadow: { value: new THREE.Color(opts.fogColor).multiplyScalar(0.55) },
        uSunDir: { value: sunDir },
      },
      vertexShader: CLOUD_VERT,
      fragmentShader: CLOUD_FRAG,
      side: THREE.FrontSide,
    });
    const plane = new THREE.PlaneGeometry(1800, 1800, 1, 1);
    this.clouds = new THREE.Mesh(plane, this.cloudMat);
    this.clouds.rotation.x = -Math.PI / 2;
    this.clouds.position.set(cx, -30, cz);
    this.clouds.renderOrder = -5;
    this.clouds.frustumCulled = false;
    this.clouds.name = 'cloudSea';
    this.group.add(this.clouds);

    scene.add(this.group);
  }

  applyAtmosphere(p: {
    fogColor: number;
    fogDensity: number;
    sunColor: number;
    sunDir: THREE.Vector3;
    ambient: number;
  }): void {
    for (const m of this.cityMats) {
      m.uniforms.uFogColor.value.set(p.fogColor);
      m.uniforms.uFogDensity.value = p.fogDensity;
      m.uniforms.uSunColor.value.set(p.sunColor);
      (m.uniforms.uSunDir.value as THREE.Vector3).copy(p.sunDir).normalize();
      m.uniforms.uAmbient.value = p.ambient;
    }
    this.cloudMat.uniforms.uFogColor.value.set(p.fogColor);
    this.cloudMat.uniforms.uFogDensity.value = p.fogDensity;
    this.cloudMat.uniforms.uSunDir.value.copy(p.sunDir).normalize();
    this.cloudMat.uniforms.uLit.value
      .set(0xffffff)
      .lerp(new THREE.Color(p.sunColor), 0.55);
    this.cloudMat.uniforms.uShadow.value
      .set(p.fogColor)
      .lerp(new THREE.Color(0x4a5870), 0.55)
      .multiplyScalar(0.75);
  }

  update(time: number, camera: THREE.Camera): void {
    this.cloudMat.uniforms.uTime.value = time;
    // snap cloud plane to 40 m grid under the camera so it reads as infinite
    const sx = Math.round(camera.position.x / 40) * 40;
    const sz = Math.round(camera.position.z / 40) * 40;
    this.clouds.position.x = sx;
    this.clouds.position.z = sz;
  }

  dispose(): void {
    this.group.removeFromParent();
    this.towers.traverse((o) => {
      if (o instanceof THREE.InstancedMesh) o.geometry.dispose();
    });
    this.clouds.geometry.dispose();
    this.cloudMat.dispose();
    for (const m of this.cityMats) m.dispose();
  }
}
