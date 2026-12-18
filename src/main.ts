import * as THREE from 'three';
import { loadLevel, disposeLevel } from './game/Level';
import type { LevelData } from './game/Level';
import { PlayerController } from './game/PlayerController';
import { Input } from './game/Input';
import { Viewmodel } from './game/Viewmodel';
import type { VmState } from './game/Viewmodel';
import { Legs } from './game/Legs';
import type { LegsState } from './game/Legs';
import { createSky, SKY_PRESETS } from './game/Sky';
import type { SkyPreset } from './game/Sky';
import { DustPool, AmbientMotes, SpeedStreaks } from './game/Particles';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { AfterimagePass } from 'three/addons/postprocessing/AfterimagePass.js';
import { VignetteShader } from 'three/addons/shaders/VignetteShader.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { SSRPass } from 'three/addons/postprocessing/SSRPass.js';
import { SSAOPass } from 'three/addons/postprocessing/SSAOPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { BokehPass } from 'three/addons/postprocessing/BokehPass.js';
import { RGBShiftShader } from 'three/addons/shaders/RGBShiftShader.js';
import { Sfx } from './game/Sfx';
import { LEVELS, starsForTime } from './game/levels';
import { loadSave, writeSave } from './game/progress';
import type { Settings } from './game/progress';
import { Hud, formatTime } from './ui/Hud';
import { Screens } from './ui/Screens';
import './style.css';

/**
 * main.ts — entry point game: renderer + pipeline post-processing, loop
 * utama, state flow (menu/playing/paused/complete), trigger level, dan
 * adaptive quality. Semua konstanta fisika ada di game/constants.ts.
 */

type FlowState = 'menu' | 'playing' | 'paused' | 'complete';

const container = document.getElementById('scene')!;
const hud = new Hud();
const input = new Input();
const sfx = new Sfx();
const save = loadSave();
document.body.classList.toggle('is-touch', input.isTouch);

const renderer = (() => {
  try {
    return new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });
  } catch (err) {
    const sub = document.getElementById('menu-sub');
    if (sub) {
      sub.textContent =
        'Browser ini tidak mendukung WebGL — coba Chrome terbaru ya.';
    }
    console.error('[Parkour FPS] WebGL tidak tersedia:', err);
    throw err;
  }
})();
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.22;
renderer.info.autoReset = false;
renderer.autoClear = false;
container.appendChild(renderer.domElement);

const skyPreset = SKY_PRESETS.redDusk;
const scene = new THREE.Scene();
scene.background = new THREE.Color(skyPreset.fog);
scene.fog = new THREE.FogExp2(skyPreset.fog, skyPreset.fogDensity);
const sky = createSky(scene, skyPreset);

// Image-based lighting: one-time PMREM from a gradient env sphere matching
// the sky palette, so PBR materials pick up sky/ground bounce (fake GI).
try {
  const envScene = new THREE.Scene();
  const envGeo = new THREE.SphereGeometry(10, 16, 12);
  const posAttr = envGeo.getAttribute('position');
  const cols = new Float32Array(posAttr.count * 3);
  const zenC = new THREE.Color(skyPreset.zenith);
  const midC = new THREE.Color(skyPreset.mid);
  const horC = new THREE.Color(skyPreset.horizon);
  const belC = new THREE.Color(skyPreset.below);
  const tmpC = new THREE.Color();
  for (let i = 0; i < posAttr.count; i++) {
    const y = posAttr.getY(i) / 10;
    if (y < 0) tmpC.copy(horC).lerp(belC, Math.min(1, -y * 1.4));
    else if (y < 0.35) tmpC.copy(horC).lerp(midC, y / 0.35);
    else tmpC.copy(midC).lerp(zenC, (y - 0.35) / 0.65);
    cols[i * 3] = tmpC.r;
    cols[i * 3 + 1] = tmpC.g;
    cols[i * 3 + 2] = tmpC.b;
  }
  envGeo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  envScene.add(
    new THREE.Mesh(
      envGeo,
      new THREE.MeshBasicMaterial({ side: THREE.BackSide, vertexColors: true }),
    ),
  );
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(envScene, 0.04).texture;
  scene.environmentIntensity = 0.35;
  pmrem.dispose();
} catch (e) {
  console.warn('[Parkour] IBL disabled:', e);
}

const camera = new THREE.PerspectiveCamera(
  75,
  window.innerWidth / window.innerHeight,
  0.1,
  400,
);
camera.position.set(0, 4, 6);
camera.lookAt(0, 1, -10);
scene.add(camera);

const hemi = new THREE.HemisphereLight(
  skyPreset.hemiSky,
  skyPreset.hemiGround,
  skyPreset.hemiIntensity,
);
scene.add(hemi);
const sun = new THREE.DirectionalLight(skyPreset.sunColor, skyPreset.sunIntensity);
sun.castShadow = true;
sun.shadow.mapSize.set(1024, 1024);
sun.shadow.camera.left = -26;
sun.shadow.camera.right = 26;
sun.shadow.camera.top = 26;
sun.shadow.camera.bottom = -26;
sun.shadow.camera.near = 1;
sun.shadow.camera.far = 90;
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.05;
sun.shadow.radius = 2;
sun.shadow.intensity = 0.72;
scene.add(sun);
scene.add(sun.target);
// Rim/bounce fill from the opposite side (no shadows): fake color-bleed
// bounce card that keeps shadow sides readable, BSL-style.
const rim = new THREE.DirectionalLight(0xffd9b0, 0.5);
scene.add(rim);
scene.add(rim.target);
let sunBaseIntensity = skyPreset.sunIntensity;

const viewmodel = new Viewmodel();
viewmodel.attachTo(camera);
const legs = new Legs(scene);
// Contact blob shadow under the player (grounding cue, fades with height).
let blobShadow: THREE.Mesh | null = null;
let lastGroundY = 0;
let lastGroundX = 0;
let lastGroundZ = 0;
try {
  const bc = document.createElement('canvas');
  bc.width = 128;
  bc.height = 128;
  const bx = bc.getContext('2d')!;
  const grd = bx.createRadialGradient(64, 64, 4, 64, 64, 62);
  grd.addColorStop(0, 'rgba(0,0,0,0.85)');
  grd.addColorStop(0.55, 'rgba(0,0,0,0.4)');
  grd.addColorStop(1, 'rgba(0,0,0,0)');
  bx.fillStyle = grd;
  bx.fillRect(0, 0, 128, 128);
  blobShadow = new THREE.Mesh(
    new THREE.PlaneGeometry(1.5, 1.5),
    new THREE.MeshBasicMaterial({
      map: new THREE.CanvasTexture(bc),
      transparent: true,
      depthWrite: false,
      opacity: 0.3,
    }),
  );
  blobShadow.rotation.x = -Math.PI / 2;
  blobShadow.renderOrder = 2;
  blobShadow.frustumCulled = false;
  scene.add(blobShadow);
} catch (e) {
  console.warn('[Parkour] blob shadow disabled:', e);
}
let streaks: SpeedStreaks | null = null;
try {
  streaks = new SpeedStreaks(scene);
} catch (e) {
  console.warn('[Parkour] SpeedStreaks disabled:', e);
}
// Optional FX systems: never let them kill startup (fallback = plain scene).
let dust: DustPool | null = null;
try {
  dust = new DustPool(scene);
} catch (e) {
  console.warn('[Parkour] DustPool disabled:', e);
}
let motes: AmbientMotes | null = null;
try {
  motes = new AmbientMotes(scene);
} catch (e) {
  console.warn('[Parkour] AmbientMotes disabled:', e);
}

// Motion blur via AfterimagePass (official three.js pattern: RenderPass ->
// AfterimagePass -> OutputPass). MSAA lives on the composer target because
// renderer antialias only applies to the default framebuffer.
const composerSize = renderer.getDrawingBufferSize(new THREE.Vector2());
// NOTE: no MSAA samples on the HalfFloat target — multisampled float
// renderbuffers are silently incomplete (black frame) on several mobile
// GPUs/WebViews; pixelRatio provides the AA instead.
const composerTarget = new THREE.WebGLRenderTarget(composerSize.x, composerSize.y, {
  type: THREE.HalfFloatType,
});
const composer = new EffectComposer(renderer, composerTarget);
composer.addPass(new RenderPass(scene, camera));

// Rendering-techniques upgrade: screen-space reflections (SSR),
// screen-space ambient occlusion (SSAO), bloom (UnrealBloom) and
// chromatic aberration (RGB shift). Each is optional (try/catch) so a
// low-end GPU can still run the game with the base pipeline.
const fxSize = new THREE.Vector2(composerSize.x, composerSize.y);
let ssrPass: SSRPass | null = null;
try {
  ssrPass = new SSRPass({
    renderer,
    scene,
    camera,
    width: fxSize.x,
    height: fxSize.y,
    selects: null,
    groundReflector: null,
  });
  composer.addPass(ssrPass);
} catch (err) {
  console.warn('[Parkour] SSRPass disabled:', err);
}
let ssaoPass: SSAOPass | null = null;
try {
  ssaoPass = new SSAOPass(scene, camera, fxSize.x, fxSize.y, 16);
  composer.addPass(ssaoPass);
} catch (err) {
  console.warn('[Parkour] SSAOPass disabled:', err);
}
let bloomPass: UnrealBloomPass | null = null;
try {
  bloomPass = new UnrealBloomPass(fxSize, 0.55, 0.55, 0.8);
  composer.addPass(bloomPass);
} catch (err) {
  console.warn('[Parkour] UnrealBloomPass disabled:', err);
}
let bokehPass: BokehPass | null = null;
try {
  bokehPass = new BokehPass(scene, camera, { focus: 1.0, aperture: 0.025, maxblur: 1.0 });
  composer.addPass(bokehPass);
} catch (err) {
  console.warn('[Parkour] BokehPass disabled:', err);
}
const afterimagePass = new AfterimagePass(0);
composer.addPass(afterimagePass);
const chromaPass = new ShaderPass(RGBShiftShader);
chromaPass.uniforms.amount.value = 0.002;
composer.addPass(chromaPass);
const vignettePass = new ShaderPass(VignetteShader);
vignettePass.uniforms.offset.value = 0.95;
vignettePass.uniforms.darkness.value = 1.15;
composer.addPass(vignettePass);
composer.addPass(new OutputPass());
composer.setSize(window.innerWidth, window.innerHeight);

// Composer self-test: one real frame + framebuffer completeness check.
// On GPUs where the HalfFloat composer target is incomplete the direct
// render path below takes over permanently instead of a black screen.
let composerUsable = true;
try {
  composer.render();
  const gl = renderer.getContext();
  renderer.setRenderTarget(composer.renderTarget1);
  const fbOk = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
  renderer.setRenderTarget(null);
  if (!fbOk) composerUsable = false;
} catch (e) {
  composerUsable = false;
  console.warn('[Parkour] composer disabled, direct render fallback:', e);
}

let player: PlayerController | null = null;
let levelData: LevelData | null = null;
let levelIndex = 0;
let loadGen = 0;
let momentumDenom = 0.35;
let state: FlowState = 'menu';
let levelTime = 0;
let elapsed = 0;
let gemsCollected = 0;
let invulnT = 0;
let footstepAcc = 0;

const _pb = new THREE.Box3();
const _pc = new THREE.Vector3();
const _finishC = new THREE.Vector3();
let prevYawBlur = 0;
let prevPitchBlur = 0;
let blurDamp = 0;
let wasBypassed = false;

// --- Adaptive quality: dynamic pixel ratio + staged degradation ---
// EMA frame-time (model-viewer style, clamped), asymmetric cooldowns,
// ceiling lock against oscillation. Steps: PR ladder -> shadow 512 ->
// skyline/glow off -> shadows off. Stats exposed as window.parkourPerf.
type PerfWindow = Window & { parkourPerf?: Record<string, unknown> };
const PR_LADDER = [2, 1.5, 1.25, 1];
let qualityHigh = true;
let ceilingPR = 2;
let qEmaMs = 16.7;
let qPrevNow = 0;
let qFrames = 0;
let qEvalFrames = 0;
let qStep = 0;
let qCeilingStep = 0;
let qLastDownAt = -1e9;
let qGoodStreak = 0;
let qGoodMs = 0;

function applyShadowMapSize(px: number): void {
  if (sun.shadow.mapSize.x === px) return;
  sun.shadow.mapSize.set(px, px);
  if (sun.shadow.map) {
    sun.shadow.map.dispose();
    sun.shadow.map = null;
  }
}

function applyQualityStep(): void {
  const pr = qStep >= 4 ? 1 : Math.min(ceilingPR, PR_LADDER[qStep]);
  if (renderer.getPixelRatio() !== pr) {
    renderer.setPixelRatio(pr);
    composer.setPixelRatio(pr);
  }
  sky.setSkylineVisible(qualityHigh && qStep < 5);
  if (levelData) levelData.glows.visible = qStep < 5;
  sun.castShadow = qualityHigh && qStep < 6;
  applyShadowMapSize(qStep >= 4 ? 512 : 1024);
  sun.shadow.radius = qStep >= 4 ? 1 : 2;
  // New rendering passes (SSR / SSAO / bloom / chroma) follow the same
  // gate as the skyline/glow: only on high quality.
  const fxOn = qualityHigh && qStep < 5;
  if (ssrPass) ssrPass.enabled = fxOn;
  if (ssaoPass) ssaoPass.enabled = fxOn;
  if (bloomPass) bloomPass.enabled = fxOn;
  if (bokehPass) bokehPass.enabled = fxOn;
  chromaPass.enabled = fxOn;
}

function adaptiveStepDown(): void {
  if (qStep >= 6) return;
  qStep++;
  qCeilingStep = Math.max(qCeilingStep, qStep);
  applyQualityStep();
}

function adaptiveReset(high: boolean): void {
  qualityHigh = high;
  ceilingPR = high ? Math.min(window.devicePixelRatio, 2) : 1;
  qEmaMs = 16.7;
  qPrevNow = 0;
  qFrames = 0;
  qEvalFrames = 0;
  qStep = 0;
  qCeilingStep = 0;
  qLastDownAt = -1e9;
  qGoodStreak = 0;
  qGoodMs = 0;
  applyQualityStep();
}

function adaptiveFrame(now: number): void {
  if (!qualityHigh) return;
  if (qPrevNow > 0) {
    const dt = now - qPrevNow;
    if (dt > 0 && dt < 100 && qFrames > 60) {
      qEmaMs += THREE.MathUtils.clamp(0.15 * (dt - qEmaMs), -1.5, 1.5);
    }
  }
  qPrevNow = now;
  qFrames++;
  if (qFrames <= 60) return;
  if (qEmaMs > 28 && now - qLastDownAt > 1000) {
    adaptiveStepDown();
    qEmaMs = 21;
    qLastDownAt = now;
    qGoodStreak = 0;
    qGoodMs = 0;
    return;
  }
  if (++qEvalFrames < 90) return;
  qEvalFrames = 0;
  const w = window as PerfWindow;
  w.parkourPerf = {
    emaMs: +qEmaMs.toFixed(1),
    qStep,
    ceilingStep: qCeilingStep,
    pixelRatio: renderer.getPixelRatio(),
    calls: renderer.info.render.calls,
    triangles: renderer.info.render.triangles,
  };
  if (qEmaMs > 20) {
    adaptiveStepDown();
    qEmaMs = 19;
    qLastDownAt = now;
    qGoodStreak = 0;
    qGoodMs = 0;
  } else if (qEmaMs < 17.3) {
    qGoodStreak++;
    qGoodMs += 1500;
    if (qGoodMs > 30000 && qCeilingStep > 0) qCeilingStep--;
    if (qGoodStreak >= 3 && now - qLastDownAt > 10000 && qStep > qCeilingStep) {
      qStep--;
      applyQualityStep();
      qGoodStreak = 0;
    }
  } else {
    qGoodStreak = 0;
    qGoodMs = 0;
  }
}

function applySettings(s: Settings): void {
  Object.assign(save.settings, s);
  writeSave(save);
  sfx.setVolume(s.volume);
  sfx.setMuted(s.muted);
  if (player) {
    player.sensMul = s.sens;
    player.invertY = s.invertY;
  }
  adaptiveReset(s.quality === 'high');
}

function applyLevelSky(name?: string): void {
  const p: SkyPreset =
    (SKY_PRESETS as Record<string, SkyPreset | undefined>)[name ?? ''] ??
    SKY_PRESETS.redDusk;
  sky.applyPreset(p);
  if (scene.fog instanceof THREE.FogExp2) {
    scene.fog.color.setHex(p.fog);
    scene.fog.density = p.fogDensity;
  }
  (scene.background as THREE.Color).setHex(p.fog);
  hemi.color.setHex(p.hemiSky);
  hemi.groundColor.setHex(p.hemiGround);
  hemi.intensity = p.hemiIntensity;
  sun.color.setHex(p.sunColor);
  sun.intensity = p.sunIntensity;
  sunBaseIntensity = p.sunIntensity;
  rim.color.setHex(p.sunGlow);
  rim.intensity = p.sunIntensity * 0.18;
  renderer.toneMappingExposure = p.exposure;
  motes?.setColor(p.horizon);
}

const screens = new Screens(save, {
  onPlayLevel: (i) => {
    void startPlay(i);
  },
  onResume: () => resumeGame(),
  onRestartLevel: () => {
    void restartLevel();
  },
  onQuitToMenu: () => quitToMenu(),
  onSettings: (s) => applySettings(s),
  onResetProgress: () => {
    save.progress = {
      unlockedMax: 0,
      best: {},
      stars: {},
      gems: {},
      lastLevel: 0,
    };
    writeSave(save);
    screens.refreshMenu();
    hud.showMessage('Progres direset. Semangat dari Level 1 lagi!');
  },
});

input.attach(renderer.domElement);
input.onLockChange = (locked) => {
  if (input.isTouch) return;
  if (locked && state === 'paused') {
    state = 'playing';
    screens.show(null);
  } else if (!locked && state === 'playing') {
    pauseGame();
  }
};
hud.onPauseClick(() => {
  if (state === 'playing') pauseGame();
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden && state === 'playing') pauseGame();
});

function pauseGame(): void {
  if (state !== 'playing') return;
  state = 'paused';
  const cfg = LEVELS[levelIndex];
  screens.setPauseInfo(
    `Level ${levelIndex + 1} — ${cfg.name} · ${formatTime(elapsed)}`,
  );
  screens.show('pause');
  sfx.setWind(0);
}

function resumeGame(): void {
  if (state !== 'paused') return;
  sfx.init();
  if (input.isTouch) {
    state = 'playing';
    screens.show(null);
  } else {
    input.requestLock();
  }
}

function quitToMenu(): void {
  state = 'menu';
  if (document.pointerLockElement) document.exitPointerLock();
  player?.resetToSpawn();
  sfx.setWind(0);
  screens.show('menu');
}

async function loadLevelIndex(index: number): Promise<boolean> {
  const gen = ++loadGen;
  const cfg = LEVELS[index] ?? LEVELS[0];
  try {
    if (levelData) {
      scene.remove(levelData.root);
      disposeLevel(levelData.root);
      levelData = null;
      player = null;
    }
    const data = await loadLevel(scene, cfg);
    if (gen !== loadGen) {
      // Superseded by a newer load request: never leak/adopt this one.
      // loadLevel already added the root to the scene, so remove it first
      // (dispose alone would let three re-upload and render the orphan).
      scene.remove(data.root);
      disposeLevel(data.root);
      return false;
    }
    levelData = data;
    applyLevelSky(cfg.sky);
    levelIndex = index;
    levelTime = 0;
    elapsed = 0;
    gemsCollected = 0;
    invulnT = 0;
    footstepAcc = 0;

    player = new PlayerController(data);
    player.sensMul = save.settings.sens;
    player.invertY = save.settings.invertY;
    player.setMomentumCap(cfg.momentumCap ?? 1.65);
    momentumDenom = Math.max(0.1, (cfg.momentumCap ?? 1.65) - 1);
    player.onCheckpoint = (name) => {
      hud.setCheckpoint(name);
      if (name !== 'cp_0') {
        sfx.checkpoint();
        hud.showMessage('Checkpoint!');
      }
    };
    player.onFinish = () => completeLevel();
    player.onJump = () => sfx.jump();
    player.onDoubleJump = () => sfx.doubleJump();
    player.onWallJump = () => sfx.doubleJump();
    player.onLand = (impact) => {
      sfx.land(impact);
      viewmodel.onLand(impact);
      const p = player;
      if (p) dust?.spawn(p.feet, impact);
      if (impact > 0.55) {
        try {
          navigator.vibrate?.(12);
        } catch {
          /* haptics unavailable */
        }
      }
    };

    save.progress.lastLevel = index;
    writeSave(save);
    hud.setLevel(`Level ${index + 1} — ${cfg.name}`);
    hud.setGems(0, data.totalOrbs);
    hud.setCheckpoint('cp_0');
    hud.setTime(0);
    hud.setMomentum(0, false, 0);
    hud.setState('');
    player.applyCamera(camera);
    return true;
  } catch (err) {
    console.error('[Parkour FPS] gagal memuat level:', err);
    return false;
  }
}

let playLoadInFlight = false;

/**
 * Mulai / ulang level: load level `index`, tampilkan HUD, kunci pointer
 * (non-touch). Satu jalur untuk menu Play, tombol Restart, dan ?autoplay.
 */
async function startPlay(index: number): Promise<void> {
  if (playLoadInFlight) return;
  playLoadInFlight = true;
  const btn = document.getElementById('btn-play') as HTMLButtonElement | null;
  const sub = document.getElementById('menu-sub');
  if (btn) btn.disabled = true;
  const label = document.getElementById('play-label');
  if (label) label.textContent = 'Memuat level…';
  if (sub) sub.textContent = 'Memuat level…';
  try {
    sfx.init();
    const ok = await loadLevelIndex(index);
    if (!ok || !player) {
      screens.show('menu');
      if (btn) btn.disabled = false;
      screens.refreshMenu();
      if (sub) sub.textContent = 'Gagal memuat level — coba lagi ya.';
      return;
    }
    state = 'playing';
    screens.show(null);
    if (!input.isTouch) input.requestLock();
    if (btn) btn.disabled = false;
    screens.refreshMenu();
    if (sub) sub.textContent = '';
  } finally {
    playLoadInFlight = false;
  }
}

function restartLevel(): Promise<void> {
  return startPlay(levelIndex);
}

function completeLevel(): void {
  if (!levelData) return;
  const cfg = LEVELS[levelIndex];
  const t = elapsed;
  const prevBest = save.progress.best[cfg.id];
  const isNewBest = prevBest === undefined || t < prevBest;
  const best = isNewBest ? t : prevBest;
  save.progress.best[cfg.id] = best;
  save.progress.stars[cfg.id] = Math.max(
    save.progress.stars[cfg.id] ?? 0,
    starsForTime(cfg, t),
  );
  save.progress.gems[cfg.id] = Math.max(
    save.progress.gems[cfg.id] ?? 0,
    gemsCollected,
  );
  save.progress.unlockedMax = Math.min(
    LEVELS.length - 1,
    Math.max(save.progress.unlockedMax, levelIndex + 1),
  );
  save.progress.lastLevel = Math.min(LEVELS.length - 1, levelIndex + 1);
  writeSave(save);

  state = 'complete';
  sfx.finish();
  sfx.setWind(0);
  if (document.pointerLockElement) document.exitPointerLock();
  screens.showComplete({
    levelIndex,
    time: t,
    best: prevBest ?? t,
    isNewBest,
    gems: gemsCollected,
    totalOrbs: levelData.totalOrbs,
  });
}

function updateMovers(): void {
  if (!levelData) return;
  for (const m of levelData.movers) {
    const offset =
      Math.sin(levelTime * m.cfg.speed + m.cfg.phase) * m.cfg.distance;
    const d = offset - m.prevOffset;
    m.prevOffset = offset;
    const ax = m.cfg.axis === 'x' ? d : 0;
    const ay = m.cfg.axis === 'y' ? d : 0;
    const az = m.cfg.axis === 'z' ? d : 0;
    m.delta.set(ax, ay, az);
    // Absolute placement: base + full offset on the mover axis.
    m.mesh.position.copy(m.basePos);
    if (m.cfg.axis === 'x') m.mesh.position.x += offset;
    else if (m.cfg.axis === 'y') m.mesh.position.y += offset;
    else m.mesh.position.z += offset;
    m.box.copy(m.baseBox);
    if (m.cfg.axis === 'x') {
      m.box.min.x += offset;
      m.box.max.x += offset;
    } else if (m.cfg.axis === 'y') {
      m.box.min.y += offset;
      m.box.max.y += offset;
    } else {
      m.box.min.z += offset;
      m.box.max.z += offset;
    }
    // Carry a standing player by this frame's platform delta.
    if (player && player.grounded && player.standingOnName === m.name) {
      player.feet.add(m.delta);
    }
  }
}

function hitHazard(message: string): void {
  if (!player) return;
  sfx.hit();
  try {
    navigator.vibrate?.(70);
  } catch {
    /* haptics unavailable */
  }
  player.respawn();
  invulnT = 0.9;
  hud.showMessage(message, 1400);
  viewmodel.onLand(0.5);
}

function updateZonesLasersCrumbles(dt: number): void {
  if (!player || !levelData) return;

  // Low-gravity zones: smooth gravityScale toward the zone containing the player.
  let targetScale = 1;
  for (const zone of levelData.gravityZones) {
    if (zone.box.containsPoint(_pc)) {
      targetScale = zone.scale;
      break;
    }
  }
  player.gravityScale +=
    (targetScale - player.gravityScale) * Math.min(1, dt * 6);

  // Timed laser gates.
  for (const laser of levelData.lasers) {
    const { period, onTime, phase } = laser.cfg;
    const phaseT = (levelTime + phase) % period;
    const isOn = phaseT < onTime;
    const warn = !isOn && phaseT >= period - 0.3;
    if (isOn) {
      laser.mesh.visible = true;
      laser.material.opacity = 1;
      laser.material.emissiveIntensity = 2.2;
    } else if (warn) {
      const blink = Math.floor(levelTime * 12) % 2 === 0;
      laser.mesh.visible = blink;
      laser.material.opacity = 0.9;
      laser.material.emissiveIntensity = blink ? 0.7 : 2.0;
    } else {
      laser.mesh.visible = false;
    }
    if (
      isOn &&
      invulnT <= 0 &&
      _pb.intersectsBox(laser.box)
    ) {
      hitHazard('Kena laser! Balik ke checkpoint…');
      break;
    }
  }

  // Crumbling platforms.
  for (const c of levelData.crumbles) {
    if (c.state === 'idle') {
      if (player.standingOnName === c.name) {
        c.state = 'warn';
        c.timer = c.name.endsWith('_1') ? 0.9 : 0.75;
      }
    } else if (c.state === 'warn') {
      c.timer -= dt;
      c.mesh.position.x = c.basePos.x + Math.sin(levelTime * 60) * 0.015;
      c.mesh.position.y = c.basePos.y - Math.max(0, 0.6 - c.timer) * 0.06;
      if (c.timer <= 0) {
        c.state = 'falling';
        c.fallVel = 0;
        c.box.makeEmpty();
      }
    } else if (c.state === 'falling') {
      c.fallVel += 14 * dt;
      c.mesh.position.y -= c.fallVel * dt;
      const dropped = c.basePos.y - c.mesh.position.y;
      c.material.opacity = Math.max(0, 1 - dropped * 0.18);
      if (dropped > 2.2) {
        c.state = 'hidden';
        c.timer = 1.2;
        c.mesh.visible = false;
      }
    } else {
      c.timer -= dt;
      if (c.timer <= 0) {
        c.state = 'idle';
        c.mesh.visible = true;
        c.mesh.position.copy(c.basePos);
        c.material.opacity = 1;
        c.box.copy(c.baseBox);
      }
    }
  }
}

function checkTriggers(dt: number): void {
  if (!player || !levelData) return;
  invulnT = Math.max(0, invulnT - dt);
  player.getBox(_pb);
  _pc.set(player.feet.x, player.feet.y + player.heightNow / 2, player.feet.z);
  const cfg = LEVELS[levelIndex];

  for (const pad of levelData.jumpPads) {
    const power = cfg.jumpPads[pad.name];
    if (!power || levelTime < pad.cooldownUntil) continue;
    if (
      _pb.intersectsBox(pad.box) &&
      player.vel.y <= 2.5 &&
      player.feet.y >= pad.box.min.y - 0.35
    ) {
      player.applyJumpPad(power);
      pad.cooldownUntil = levelTime + 0.6;
      sfx.jumpPad();
    }
  }
  for (const pad of levelData.boostPads) {
    const boost = cfg.boostPads[pad.name];
    if (!boost || levelTime < pad.cooldownUntil) continue;
    if (_pb.intersectsBox(pad.box)) {
      player.applyBoost(boost.dir[0], boost.dir[2], boost.speed);
      pad.cooldownUntil = levelTime + 0.8;
      sfx.boost();
    }
  }
  for (const orb of levelData.pickups) {
    orb.mesh.position.y =
      orb.basePos.y + Math.sin(levelTime * 2.2 + orb.phase) * 0.12;
    if (orb.collected) continue;
    const cy =
      orb.center.y + Math.sin(levelTime * 2.2 + orb.phase) * 0.12;
    const dx = _pc.x - orb.center.x;
    const dy = _pc.y - cy;
    const dz = _pc.z - orb.center.z;
    if (dx * dx + dy * dy + dz * dz < 0.9 * 0.9) {
      orb.collected = true;
      orb.mesh.visible = false;
      gemsCollected++;
      hud.setGems(gemsCollected, levelData.totalOrbs);
      sfx.pickup();
    }
  }
  if (invulnT <= 0) {
    for (const hz of levelData.hazards) {
      const angle = levelTime * hz.speed;
      const dx = _pc.x - hz.pivot.x;
      const dz = _pc.z - hz.pivot.z;
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      const lx = dx * cos - dz * sin;
      const lz = dx * sin + dz * cos;
      if (
        Math.abs(lx) <= hz.half.x + 0.35 &&
        Math.abs(lz) <= hz.half.z + 0.35 &&
        Math.abs(_pc.y - hz.pivot.y) <= hz.half.y + player.heightNow / 2
      ) {
        hitHazard('Kena hazard! Balik ke checkpoint…');
        break;
      }
    }
  }
}

const clock = new THREE.Clock();
function animate(): void {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.05);

  if (state === 'playing' && player && levelData) {
    levelTime += dt;
    updateMovers();
    for (const hz of levelData.hazards) {
      hz.group.rotation.y = levelTime * hz.speed;
    }
    player.update(dt, input);
    if (state === 'playing') {
      checkTriggers(dt);
      updateZonesLasersCrumbles(dt);
      if (!player.finished) elapsed += dt;
      hud.setTime(elapsed);
      hud.setMomentum(
        THREE.MathUtils.clamp((player.momentum - 1) / momentumDenom, 0, 1),
        player.isFlowActive,
        player.speed,
      );
      if (levelData.finishBox) {
        levelData.finishBox.getCenter(_finishC);
        hud.setDistance(
          Math.hypot(_finishC.x - player.feet.x, _finishC.z - player.feet.z),
        );
      }
      hud.setState(player.stateLabel);
      if (player.grounded && player.speed > 2) {
        footstepAcc += player.speed * dt;
        if (footstepAcc > 2.4) {
          footstepAcc = 0;
          sfx.footstep(player.standingOnName);
        }
      }
      sfx.setWind(player.speed);
    }
    // Sun/sky update lives in the always-on player block below (all states).
  }

  if (player) {
    if (state === 'menu') {
      // Slow drift so the menu backdrop feels alive.
      player.yaw = Math.sin(clock.elapsedTime * 0.12) * 0.18;
      player.pitch = -0.04;
    }
    player.applyCamera(camera);
    // Texel snapping: quantize the shadow target to the shadow-map texel
    // grid (52 m / 1024) so edges do not shimmer while running.
    const snap = 52 / 1024;
    const sx = Math.round(player.feet.x / snap) * snap;
    const sy = Math.round(player.feet.y / snap) * snap;
    const sz = Math.round(player.feet.z / snap) * snap;
    sun.position.set(
      sx + sky.sunDir.x * 40,
      sy + sky.sunDir.y * 40,
      sz + sky.sunDir.z * 40,
    );
    sun.target.position.set(sx, sy, sz);
    sun.target.updateMatrixWorld();
    rim.position.set(sx - sky.sunDir.x * 40, sy + 10, sz - sky.sunDir.z * 40);
    rim.target.position.set(sx, sy, sz);
    rim.target.updateMatrixWorld();
    // Passing-cloud dimming: slow ±8% breathing of sunlight.
    const cloudDim =
      0.92 +
      0.08 *
        Math.sin(clock.elapsedTime * 0.11) *
        Math.sin(clock.elapsedTime * 0.037 + 1.7);
    sun.intensity = sunBaseIntensity * cloudDim;
    sky.update(player.feet);
    const playing = state === 'playing';
    const vmState: VmState = {
      speed: playing ? player.speed : 0,
      grounded: playing ? player.grounded : true,
      velY: player.vel.y,
      wallRunning: playing ? player.isWallRunning : false,
      wallSliding: playing ? player.isWallSliding : false,
      wallSide: playing ? player.wallSide : 0,
      sliding: playing ? player.isSliding : false,
      crouching: playing ? player.isCrouching : false,
      runPhase: player.runPhase,
      doubleFlashT: player.doubleFlashT,
      yaw: player.yaw,
      pitch: player.pitch,
      wallFront: playing ? player.isWallFront : false,
    };
    viewmodel.update(dt, vmState);
    const legsState: LegsState = {
      feet: player.feet,
      yaw: player.yaw,
      pitch: player.pitch,
      speed: playing ? player.speed : 0,
      grounded: playing ? player.grounded : true,
      velY: player.vel.y,
      wallRunning: playing ? player.isWallRunning : false,
      wallSliding: playing ? player.isWallSliding : false,
      wallSide: playing ? player.wallSide : 0,
      sliding: playing ? player.isSliding : false,
      crouching: playing ? player.isCrouching : false,
      runPhase: player.runPhase,
    };
    legs.update(dt, legsState);
    if (levelData) {
      const bt = clock.elapsedTime;
      for (const a of levelData.animations) {
        if (a.kind === 'spin') a.obj.rotation.y += dt * a.speed;
        else if (a.kind === 'sway')
          a.obj.rotation.z = Math.sin(bt * a.speed + a.phase) * 0.045;
        else
          a.obj.position.y =
            a.basePos.y + Math.sin(bt * a.speed + a.phase) * 0.15;
      }
      for (const m of levelData.beaconMats) {
        m.emissiveIntensity = 1.7 + Math.sin(bt * 2.4) * 1.1;
      }
    }
    dust?.update(dt);
    if (blobShadow) {
      if (player.grounded) {
        lastGroundY = player.feet.y;
        lastGroundX = player.feet.x;
        lastGroundZ = player.feet.z;
      }
      const bh = Math.max(0, player.feet.y - lastGroundY);
      const bop = THREE.MathUtils.clamp(0.34 - bh * 0.055, 0, 0.34);
      blobShadow.position.set(player.feet.x, lastGroundY + 0.03, player.feet.z);
      const bsc = 1 + bh * 0.1;
      blobShadow.scale.set(bsc, bsc, 1);
      (blobShadow.material as THREE.MeshBasicMaterial).opacity = bop;
      // Tanpa safety_floor: disc tak boleh melayang di void — sembunyikan saat
      // airborne jauh secara horizontal dari titik grounded terakhir, atau saat
      // jatuh di bawah bidang tanah terakhir (bh ter-clamp 0 menipu opacity).
      const dh = Math.hypot(player.feet.x - lastGroundX, player.feet.z - lastGroundZ);
      const belowGround = player.feet.y < lastGroundY - 0.5;
      blobShadow.visible =
        bop > 0.01 && state === 'playing' && (player.grounded || dh < 1.5) && !belowGround;
    }
    streaks?.update(dt, player.feet, player.vel);
    if (player) motes?.update(dt, player.feet);
  }

  // Motion-blur damp follows speed + look velocity (afterimage trails).
  let dampTarget = 0;
  if (state === 'playing' && player) {
    const speedNorm = THREE.MathUtils.clamp((player.speed - 7.2) / 6.1, 0, 1);
    const dyaw = Math.atan2(
      Math.sin(player.yaw - prevYawBlur),
      Math.cos(player.yaw - prevYawBlur),
    );
    const dpitch = player.pitch - prevPitchBlur;
    const angVel = dt > 0 ? Math.hypot(dyaw, dpitch) / dt : 0;
    const lookNorm = THREE.MathUtils.clamp(angVel / 6, 0, 1);
    dampTarget = Math.max(
      speedNorm > 0 ? 0.55 + 0.35 * speedNorm : 0,
      lookNorm * 0.45,
    );
  }
  if (player) {
    prevYawBlur = player.yaw;
    prevPitchBlur = player.pitch;
  }
  blurDamp += (dampTarget - blurDamp) * Math.min(1, dt * 8);
  renderer.info.reset();
  if (composerUsable && qualityHigh && qStep < 5) {
    // First composer frame after a bypass stretch: one clean frame with
    // damp 0 so stale afterimage texture does not smear across the cut.
    afterimagePass.damp = wasBypassed ? 0 : blurDamp;
    wasBypassed = false;
    composer.render();
  } else {
    wasBypassed = true;
    renderer.clear();
    renderer.render(scene, camera);
  }
  adaptiveFrame(performance.now());
}

applySettings(save.settings);
void (async () => {
  const ok = await loadLevelIndex(save.progress.lastLevel);
  if (state === 'menu') {
    if (!ok) {
      const sub = document.getElementById('menu-sub');
      if (sub) sub.textContent = 'Gagal memuat level — reload halaman ya.';
    }
    screens.show('menu');
  }
  // Dev/QA affordance: ?autoplay&level=1 jumps straight into a level
  // (used for headless screenshots; harmless in production).
  const params = new URLSearchParams(window.location.search);
  if (params.has('autoplay')) {
    const parsed = Number.parseInt(params.get('level') ?? '', 10);
    const target = Number.isNaN(parsed)
      ? save.progress.lastLevel
      : Math.max(0, Math.min(LEVELS.length - 1, parsed));
    void startPlay(target);
  }
})();
animate();

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
  composer.setSize(window.innerWidth, window.innerHeight);
});
