/**
 * postfx.ts — pipeline pasca-proses ala AAA yang tetap hemat untuk mobile:
 *
 *   RenderPass → [UnrealBloom, tier atas] → OutputPass (ACES + sRGB)
 *              → GradePass (radial speed blur, chromatic aberration, grade,
 *                vignette, film grain, flash, fade) → [FXAA, tier menengah]
 *
 * Semua efek LDR digabung dalam SATU fragment shader (GradePass), jadi tidak
 * ada 6 pass terpisah seperti versi lama.
 */
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { FXAAShader } from 'three/addons/shaders/FXAAShader.js';

export interface GradeState {
  /** 0..1 — tinggi saat lari kencang / flow. */
  speed: number;
  /** 0..1 flash putih (checkpoint / boost). */
  flash: number;
  flashColor: THREE.Color;
  /** 0..1 fade hitam (transisi level). */
  fade: number;
  time: number;
}

const GRADE_FRAG = /* glsl */ `
  precision highp float;
  uniform sampler2D tDiffuse;
  uniform float uTime;
  uniform float uSpeed;
  uniform float uChroma;
  uniform float uVignette;
  uniform float uGrain;
  uniform float uSat;
  uniform float uContrast;
  uniform float uFlash;
  uniform float uFade;
  uniform float uAspect;
  uniform float uWarm;
  uniform vec3 uFlashColor;
  varying vec2 vUv;

  float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  void main() {
    vec2 uv = vUv;
    vec2 c = uv - 0.5;
    float r2 = dot(c, c);

    // ---- radial speed blur (5 taps, hanya saat cepat) ----
    vec3 col;
    if (uSpeed > 0.003) {
      vec2 dir = c * (uSpeed * 0.075) * (0.35 + r2 * 1.4);
      col  = texture2D(tDiffuse, uv).rgb * 0.40;
      col += texture2D(tDiffuse, uv - dir * 0.35).rgb * 0.20;
      col += texture2D(tDiffuse, uv - dir * 0.75).rgb * 0.16;
      col += texture2D(tDiffuse, uv - dir * 1.15).rgb * 0.14;
      col += texture2D(tDiffuse, uv - dir * 1.55).rgb * 0.10;
    } else {
      col = texture2D(tDiffuse, uv).rgb;
    }

    // ---- chromatic aberration di tepi layar ----
    vec2 off = c * (uChroma * (0.3 + r2 * 2.6));
    float cr = texture2D(tDiffuse, uv + off).r;
    float cb = texture2D(tDiffuse, uv - off).b;
    col.r = mix(col.r, cr, 0.7);
    col.b = mix(col.b, cb, 0.7);

    // ---- color grade ----
    float l = dot(col, vec3(0.2126, 0.7152, 0.0722));
    col = mix(vec3(l), col, uSat);
    col = (col - 0.5) * uContrast + 0.5;
    col.r += uWarm * 0.025;
    col.b -= uWarm * 0.020;

    // ---- vignette ----
    float d = length(c * vec2(uAspect, 1.0)) * 1.15;
    float vig = smoothstep(1.10, 0.30, d);
    col *= mix(1.0, vig, uVignette);

    // ---- film grain ----
    float g = hash21(floor(uv * vec2(1600.0, 900.0)) + floor(uTime * 24.0));
    col += (g - 0.5) * uGrain;

    // ---- flash & fade ----
    col = mix(col, uFlashColor, clamp(uFlash, 0.0, 1.0));
    col = mix(col, vec3(0.0), clamp(uFade, 0.0, 1.0));

    gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
  }
`;

export class RenderPipeline {
  readonly renderer: THREE.WebGLRenderer;
  private composer: EffectComposer;
  private renderPass: RenderPass;
  private bloom: UnrealBloomPass;
  private output: OutputPass;
  private grade: ShaderPass;
  private fxaa: ShaderPass;
  private width = 1;
  private height = 1;
  private pr = 1;
  private direct = false;
  private bloomEnabled = true;

  constructor(container: HTMLElement) {
    const renderer = new THREE.WebGLRenderer({
      antialias: false,
      powerPreference: 'high-performance',
      stencil: false,
      alpha: false,
    });
    this.renderer = renderer;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.0;
    renderer.shadowMap.enabled = true;
    // r186+: PCFSoftShadowMap dihapus (fallback diam-diam ke PCF + warning).
    // Pakai PCFShadowMap eksplisit; kelembutan datang dari light.shadow.radius.
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.info.autoReset = false;
    container.appendChild(renderer.domElement);

    this.width = window.innerWidth;
    this.height = window.innerHeight;
    this.pr = Math.min(window.devicePixelRatio || 1, 1.5);
    renderer.setPixelRatio(this.pr);
    renderer.setSize(this.width, this.height);

    const size = renderer.getDrawingBufferSize(new THREE.Vector2());
    const target = new THREE.WebGLRenderTarget(size.x, size.y, {
      type: THREE.HalfFloatType,
      depthBuffer: true,
      stencilBuffer: false,
    });
    this.composer = new EffectComposer(renderer, target);
    this.renderPass = new RenderPass(new THREE.Scene(), new THREE.PerspectiveCamera());
    this.composer.addPass(this.renderPass);

    this.bloom = new UnrealBloomPass(new THREE.Vector2(size.x, size.y), 0.42, 0.55, 0.82);
    this.composer.addPass(this.bloom);

    this.output = new OutputPass();
    this.composer.addPass(this.output);

    this.grade = new ShaderPass({
      name: 'GradeShader',
      uniforms: {
        tDiffuse: { value: null },
        uTime: { value: 0 },
        uSpeed: { value: 0 },
        uChroma: { value: 0.0014 },
        uVignette: { value: 0.42 },
        uGrain: { value: 0.035 },
        uSat: { value: 1.06 },
        uContrast: { value: 1.06 },
        uFlash: { value: 0 },
        uFade: { value: 0 },
        uAspect: { value: this.width / Math.max(1, this.height) },
        uWarm: { value: 0.0 },
        uFlashColor: { value: new THREE.Color(1, 0.95, 0.85) },
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: GRADE_FRAG,
    });
    this.composer.addPass(this.grade);

    this.fxaa = new ShaderPass(FXAAShader);
    this.composer.addPass(this.fxaa);
    this.fxaa.enabled = false;

    this.updateSizes();
  }

  /** Set ukuran viewport + pixel ratio efektif. */
  setViewport(w: number, h: number, pixelRatio: number): void {
    this.width = w;
    this.height = h;
    this.pr = pixelRatio;
    this.renderer.setPixelRatio(pixelRatio);
    this.renderer.setSize(w, h);
    this.composer.setPixelRatio(pixelRatio);
    this.composer.setSize(w, h);
    this.updateSizes();
  }

  private updateSizes(): void {
    const dw = Math.floor(this.width * this.pr);
    const dh = Math.floor(this.height * this.pr);
    this.bloom.resolution.set(dw, dh);
    const s = this.fxaa.uniforms['resolution']?.value as THREE.Vector2 | undefined;
    if (s) s.set(1 / Math.max(1, dw), 1 / Math.max(1, dh));
    const aspect = this.width / Math.max(1, this.height);
    this.grade.uniforms.uAspect.value = aspect;
    this.composer.setSize(this.width, this.height);
  }

  configure(o: {
    bloom: boolean;
    fxaa: boolean;
    direct: boolean;
    exposure: number;
  }): void {
    this.bloomEnabled = o.bloom;
    this.bloom.enabled = o.bloom;
    this.fxaa.enabled = o.fxaa;
    this.direct = o.direct;
    this.renderer.toneMappingExposure = o.exposure;
  }

  setScene(scene: THREE.Scene, camera: THREE.Camera): void {
    this.renderPass.scene = scene;
    this.renderPass.camera = camera;
  }

  render(scene: THREE.Scene, camera: THREE.Camera, state: GradeState): void {
    const g = this.grade.uniforms;
    g.uTime.value = state.time;
    g.uSpeed.value = state.speed;
    g.uFlash.value = state.flash;
    (g.uFlashColor.value as THREE.Color).copy(state.flashColor);
    g.uFade.value = state.fade;
    if (this.direct) {
      scene.background = null; // sky dome shader already fills the frame
      this.renderer.render(scene, camera);
    } else {
      scene.background = null;
      this.composer.render();
    }
  }

  get pixelRatio(): number {
    return this.pr;
  }
}
