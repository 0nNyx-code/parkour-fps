/**
 * main.ts (v2) — entry point PARKOUR//ZERO.
 * Render pipeline baru (lihat render/postfx.ts), langit shader + HDRI, kota
 * latar instanced + laut awan, material PBR, menu baru, dan loop gameplay
 * yang sama dengan v1 (fisika tidak diubah).
 */
import * as THREE from 'three';
import './style.css';
import { loadLevel, disposeLevel, tickLevelFx } from './world/level';
import type { LevelData } from './world/level';
import { MaterialLibrary } from './world/materials';
import { Sky, SKY_PRESETS } from './world/sky';
import type { SkyPreset, SkyPresetName } from './world/sky';
import { City } from './world/city';
import { PlayerController } from './game/player';
import { Input } from './game/input';
import { Viewmodel } from './game/viewmodel';
import type { VmState } from './game/viewmodel';
import { Legs } from './game/legs';
import type { LegsState } from './game/legs';
import { DustPool, AmbientMotes, SpeedStreaks } from './world/particles';
import { Sfx } from './game/sfx';
import { LEVELS, starsForTime } from './game/levels';
import { loadSave, writeSave } from './game/progress';
import type { Settings } from './game/progress';
import { Hud, formatTime } from './ui/hud';
import { Menu } from './ui/menu';
import { RenderPipeline } from './render/postfx';
import type { GradeState } from './render/postfx';
import { QualityController, TIERS, effectivePixelRatio } from './render/quality';
import type { TierId } from './render/quality';
import { optimizeScene } from './game/perf';

type FlowState = 'loading' | 'menu' | 'playing' | 'paused' | 'complete';

const container = document.getElementById('scene')!;
const hud = new Hud();
const input = new Input();
const sfx = new Sfx();
const save = loadSave();
document.body.classList.toggle('is-touch', input.isTouch);

const pipeline = new RenderPipeline(container);
const renderer = pipeline.renderer;
const quality = new QualityController(input.isTouch);

const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0xc97448, 0.0028);
const camera = new THREE.PerspectiveCamera(74, window.innerWidth / window.innerHeight, 0.08, 700);
camera.position.set(0, 4, 6);
scene.add(camera);
pipeline.setScene(scene, camera);

const sky = new Sky(scene, renderer);

const hemi = new THREE.HemisphereLight(0xffcf9e, 0x4a2a38, 0.55);
scene.add(hemi);
const sun = new THREE.DirectionalLight(0xffb070, 2.7);
sun.castShadow = true;
sun.shadow.mapSize.set(1536, 1536);
sun.shadow.camera.left = -30;
sun.shadow.camera.right = 30;
sun.shadow.camera.top = 30;
sun.shadow.camera.bottom = -30;
sun.shadow.camera.near = 1;
sun.shadow.camera.far = 110;
sun.shadow.bias = -0.00035;
sun.shadow.normalBias = 0.04;
sun.shadow.radius = 2;
sun.shadow.intensity = 0.8;
scene.add(sun);
scene.add(sun.target);
const rim = new THREE.DirectionalLight(0xffd9b0, 0.45);
scene.add(rim);
scene.add(rim.target);
/// Pantulan langit/bounce dari bawah supaya sisi bawah platform tidak pekat.
const fill = new THREE.DirectionalLight(0xffb080, 0.38);
fill.position.set(0.1, -1, 0.25);
scene.add(fill);
let sunBaseIntensity = 2.7;

const mats = new MaterialLibrary();
const viewmodel = new Viewmodel();
viewmodel.attachTo(camera);
const legs = new Legs(scene);

let dust: DustPool | null = null;
let motes: AmbientMotes | null = null;
let streaks: SpeedStreaks | null = null;
try { dust = new DustPool(scene); } catch (e) { console.warn('DustPool off', e); }
try { motes = new AmbientMotes(scene); } catch (e) { console.warn('Motes off', e); }
try { streaks = new SpeedStreaks(scene); } catch (e) { console.warn('Streaks off', e); }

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
  grd.addColorStop(0, 'rgba(0,0,0,0.8)');
  grd.addColorStop(0.55, 'rgba(0,0,0,0.35)');
  grd.addColorStop(1, 'rgba(0,0,0,0)');
  bx.fillStyle = grd;
  bx.fillRect(0, 0, 128, 128);
  blobShadow = new THREE.Mesh(
    new THREE.PlaneGeometry(1.4, 1.4),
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
  console.warn('blob shadow off', e);
}

let player: PlayerController | null = null;
let levelData: LevelData | null = null;
let city: City | null = null;
let levelIndex = 0;
let loadGen = 0;
let momentumDenom = 0.35;
let state: FlowState = 'loading';
let levelTime = 0;
let elapsed = 0;
let gemsCollected = 0;
let invulnT = 0;
let footstepAcc = 0;
let fade = 1;
let flash = 0;
const flashColor = new THREE.Color(1, 0.92, 0.8);
let menuTime = 0;
let noFade = false;
let currentPreset: SkyPreset = SKY_PRESETS.goldenDawn;
let currentTier: TierId = 'high';

const _pb = new THREE.Box3();
const _pc = new THREE.Vector3();
const _finishC = new THREE.Vector3();
let prevYawBlur = 0;
let prevPitchBlur = 0;
let blurDamp = 0;

/* ------------------------------------------------------------------ */
/* quality                                                             */
/* ------------------------------------------------------------------ */

function applyShadowSize(px: number): void {
  if (sun.shadow.mapSize.x === px) return;
  sun.shadow.mapSize.set(px, px);
  if (sun.shadow.map) {
    sun.shadow.map.dispose();
    sun.shadow.map = null;
  }
}

function applyTier(id: TierId): void {
  currentTier = id;
  const spec = TIERS[id];
  const dpr = window.devicePixelRatio || 1;
  pipeline.setViewport(
    window.innerWidth,
    window.innerHeight,
    effectivePixelRatio(spec, window.innerWidth, window.innerHeight, dpr),
  );
  pipeline.configure({
    bloom: spec.bloom,
    fxaa: spec.fxaa,
    direct: spec.direct,
    exposure: currentPreset.exposure,
  });
  applyShadowSize(spec.shadowSize);
  if (levelData) levelData.glows.visible = spec.glows;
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
  const tier = quality.applyPref(s.quality);
  applyTier(tier);
}

function applySky(name?: string): void {
  const p: SkyPreset =
    (SKY_PRESETS as Record<string, SkyPreset | undefined>)[name ?? ''] ?? SKY_PRESETS.redDusk;
  currentPreset = p;
  sky.applyPreset(p, camera);
  if (scene.fog instanceof THREE.FogExp2) {
    scene.fog.color.setHex(p.fog);
    scene.fog.density = p.fogDensity;
  }
  hemi.color.setHex(p.hemiSky);
  hemi.groundColor.setHex(p.hemiGround);
  hemi.intensity = p.hemiIntensity * 0.62;
  sun.color.setHex(p.sunColor);
  sun.intensity = p.sunIntensity * 1.16;
  sunBaseIntensity = sun.intensity;
  rim.color.setHex(p.sunGlow);
  rim.intensity = p.sunIntensity * 0.16;
  fill.color.setHex(p.horizon);
  fill.intensity = 0.28 + p.hemiIntensity * 0.45;
  pipeline.configure({
    bloom: TIERS[currentTier].bloom,
    fxaa: TIERS[currentTier].fxaa,
    direct: TIERS[currentTier].direct,
    exposure: p.exposure,
  });
  motes?.setColor(p.horizon);
  city?.applyAtmosphere({
    fogColor: p.fog,
    fogDensity: p.fogDensity,
    sunColor: p.sunColor,
    sunDir: sky.sunDir,
    ambient: 0.22 + p.hemiIntensity * 0.25,
  });
}

/* ------------------------------------------------------------------ */
/* menu wiring                                                         */
/* ------------------------------------------------------------------ */

const menu = new Menu(save, {
  onPlayLevel: (i) => void startPlay(i),
  onResume: () => resumeGame(),
  onRestartLevel: () => void restartLevel(),
  onQuitToMenu: () => quitToMenu(),
  onSettings: (s) => applySettings(s),
  onResetProgress: () => {
    save.progress = { unlockedMax: 0, best: {}, stars: {}, gems: {}, lastLevel: 0 };
    writeSave(save);
    menu.refreshMenu();
    hud.showMessage('Progres direset. Semangat dari Level 1 lagi!');
  },
});

input.attach(renderer.domElement);
input.onLockChange = (locked) => {
  if (input.isTouch) return;
  if (locked && state === 'paused') {
    state = 'playing';
    menu.show(null);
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
  menu.setPauseInfo(`LEVEL ${levelIndex + 1} — ${cfg.name} · ${formatTime(elapsed)}`);
  menu.show('pause');
  sfx.setWind(0);
}

function resumeGame(): void {
  if (state !== 'paused') return;
  sfx.init();
  if (input.isTouch) {
    state = 'playing';
    menu.show(null);
  } else {
    input.requestLock();
  }
}

function quitToMenu(): void {
  state = 'menu';
  fade = 1;
  menuSnap = true;
  if (document.pointerLockElement) document.exitPointerLock();
  player?.resetToSpawn();
  sfx.setWind(0);
  menu.show('menu');
}

/* ------------------------------------------------------------------ */
/* level loading                                                       */
/* ------------------------------------------------------------------ */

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
    if (city) {
      city.dispose();
      city = null;
    }
    const data = await loadLevel(scene, cfg, mats);
    if (gen !== loadGen) {
      scene.remove(data.root);
      disposeLevel(data.root);
      return false;
    }
    levelData = data;
    levelIndex = index;
    levelTime = 0;
    elapsed = 0;
    gemsCollected = 0;
    invulnT = 0;
    footstepAcc = 0;

    applySky(cfg.sky);

    const b = data.bounds;
    const center = b.getCenter(new THREE.Vector3());
    city = new City(scene, {
      center: new THREE.Vector3(center.x, 0, center.z),
      span: Math.max(120, b.max.z - b.min.z),
      seed: 7919 + index * 131,
      fogColor: currentPreset.fog,
      fogDensity: currentPreset.fogDensity,
      sunDir: sky.sunDir,
      sunColor: currentPreset.sunColor,
      ambient: 0.22 + currentPreset.hemiIntensity * 0.25,
    });
    city.applyAtmosphere({
      fogColor: currentPreset.fog,
      fogDensity: currentPreset.fogDensity,
      sunColor: currentPreset.sunColor,
      sunDir: sky.sunDir,
      ambient: 0.22 + currentPreset.hemiIntensity * 0.25,
    });

    player = new PlayerController(data);
    player.sensMul = save.settings.sens;
    player.invertY = save.settings.invertY;
    player.setMomentumCap(cfg.momentumCap ?? 1.65);
    momentumDenom = Math.max(0.1, (cfg.momentumCap ?? 1.65) - 1);
    player.onCheckpoint = (name) => {
      hud.setCheckpoint(name);
      if (name !== 'cp_0') {
        sfx.checkpoint();
        hud.showMessage('CHECKPOINT');
        flash = Math.max(flash, 0.22);
        flashColor.setRGB(0.5, 1, 0.72);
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
        try { navigator.vibrate?.(12); } catch { /* noop */ }
      }
    };

    // Kurangi draw pass shadow untuk objek kecil/dekor dan latar.
    optimizeScene(scene, levelData.root, camera);

    save.progress.lastLevel = index;
    writeSave(save);
    hud.setLevel(`LEVEL ${index + 1} — ${cfg.name}`, index);
    hud.setGems(0, data.totalOrbs);
    hud.setCheckpoint('cp_0');
    hud.setTime(0);
    hud.setMomentum(0, false, 0);
    hud.setState('');
    if (player) player.applyCamera(camera);
    applyTier(currentTier);
    return true;
  } catch (err) {
    console.error('[PARKOUR//ZERO] gagal memuat level:', err);
    return false;
  }
}

let playLoadInFlight = false;

async function startPlay(index: number): Promise<void> {
  if (playLoadInFlight) return;
  playLoadInFlight = true;
  try {
    sfx.init();
    const ok = await loadLevelIndex(index);
    if (!ok || !player) {
      menu.show('menu');
      hud.showMessage('Gagal memuat level — coba lagi.');
      return;
    }
    state = 'playing';
    menu.show(null);
    fade = noFade ? 0 : 1;
    if (!input.isTouch) input.requestLock();
    menu.refreshMenu();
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
  save.progress.stars[cfg.id] = Math.max(save.progress.stars[cfg.id] ?? 0, starsForTime(cfg, t));
  save.progress.gems[cfg.id] = Math.max(save.progress.gems[cfg.id] ?? 0, gemsCollected);
  save.progress.unlockedMax = Math.min(LEVELS.length - 1, Math.max(save.progress.unlockedMax, levelIndex + 1));
  save.progress.lastLevel = Math.min(LEVELS.length - 1, levelIndex + 1);
  writeSave(save);

  state = 'complete';
  sfx.finish();
  sfx.setWind(0);
  if (document.pointerLockElement) document.exitPointerLock();
  flash = 0.5;
  flashColor.setRGB(1, 0.8, 0.45);
  menu.showComplete({
    levelIndex,
    time: t,
    best: prevBest ?? t,
    isNewBest,
    gems: gemsCollected,
    totalOrbs: levelData.totalOrbs,
  });
}

/* ------------------------------------------------------------------ */
/* gameplay helpers (ported from v1)                                   */
/* ------------------------------------------------------------------ */

function updateMovers(): void {
  if (!levelData) return;
  for (const m of levelData.movers) {
    const offset = Math.sin(levelTime * m.cfg.speed + m.cfg.phase) * m.cfg.distance;
    const d = offset - m.prevOffset;
    m.prevOffset = offset;
    const ax = m.cfg.axis === 'x' ? d : 0;
    const ay = m.cfg.axis === 'y' ? d : 0;
    const az = m.cfg.axis === 'z' ? d : 0;
    m.delta.set(ax, ay, az);
    m.mesh.position.copy(m.basePos);
    if (m.cfg.axis === 'x') m.mesh.position.x += offset;
    else if (m.cfg.axis === 'y') m.mesh.position.y += offset;
    else m.mesh.position.z += offset;
    m.box.copy(m.baseBox);
    if (m.cfg.axis === 'x') { m.box.min.x += offset; m.box.max.x += offset; }
    else if (m.cfg.axis === 'y') { m.box.min.y += offset; m.box.max.y += offset; }
    else { m.box.min.z += offset; m.box.max.z += offset; }
    if (player && player.grounded && player.standingOnName === m.name) {
      player.feet.add(m.delta);
    }
  }
}

function hitHazard(message: string): void {
  if (!player) return;
  sfx.hit();
  try { navigator.vibrate?.(70); } catch { /* noop */ }
  player.respawn();
  invulnT = 0.9;
  hud.showMessage(message, 1400);
  viewmodel.onLand(0.5);
  flash = 0.35;
  flashColor.setRGB(1, 0.25, 0.2);
}

function updateZonesLasersCrumbles(dt: number): void {
  if (!player || !levelData) return;
  let targetScale = 1;
  _pc.set(player.feet.x, player.feet.y + player.heightNow / 2, player.feet.z);
  for (const zone of levelData.gravityZones) {
    if (zone.box.containsPoint(_pc)) { targetScale = zone.scale; break; }
  }
  player.gravityScale += (targetScale - player.gravityScale) * Math.min(1, dt * 6);

  for (const laser of levelData.lasers) {
    const { period, onTime, phase } = laser.cfg;
    const phaseT = (levelTime + phase) % period;
    const isOn = phaseT < onTime;
    const warn = !isOn && phaseT >= period - 0.3;
    if (isOn) {
      laser.mesh.visible = true;
      laser.material.opacity = 1;
      laser.material.emissiveIntensity = 2.6;
    } else if (warn) {
      const blink = Math.floor(levelTime * 12) % 2 === 0;
      laser.mesh.visible = blink;
      laser.material.opacity = 0.9;
      laser.material.emissiveIntensity = blink ? 0.8 : 2.4;
    } else {
      laser.mesh.visible = false;
    }
    if (isOn && invulnT <= 0 && _pb.intersectsBox(laser.box)) {
      hitHazard('Kena laser! Balik ke checkpoint…');
      break;
    }
  }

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
    if (_pb.intersectsBox(pad.box) && player.vel.y <= 2.5 && player.feet.y >= pad.box.min.y - 0.35) {
      player.applyJumpPad(power);
      pad.cooldownUntil = levelTime + 0.6;
      sfx.jumpPad();
      flash = Math.max(flash, 0.18);
      flashColor.setRGB(1, 0.72, 0.4);
    }
  }
  for (const pad of levelData.boostPads) {
    const boost = cfg.boostPads[pad.name];
    if (!boost || levelTime < pad.cooldownUntil) continue;
    if (_pb.intersectsBox(pad.box)) {
      player.applyBoost(boost.dir[0], boost.dir[2], boost.speed);
      pad.cooldownUntil = levelTime + 0.8;
      sfx.boost();
      flash = Math.max(flash, 0.2);
      flashColor.setRGB(0.45, 0.88, 1);
    }
  }
  for (const orb of levelData.pickups) {
    if (orb.collected) continue;
    const cy = orb.center.y + Math.sin(levelTime * 2.2 + orb.phase) * 0.12;
    const dx = _pc.x - orb.center.x;
    const dy = _pc.y - cy;
    const dz = _pc.z - orb.center.z;
    if (dx * dx + dy * dy + dz * dz < 0.9 * 0.9) {
      orb.collected = true;
      orb.mesh.visible = false;
      gemsCollected++;
      hud.setGems(gemsCollected, levelData.totalOrbs);
      sfx.pickup();
      flash = Math.max(flash, 0.12);
      flashColor.setRGB(0.45, 0.9, 1);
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

/* ------------------------------------------------------------------ */
/* loop                                                                */
/* ------------------------------------------------------------------ */

const clock = new THREE.Clock();
const gradeState: GradeState = { speed: 0, flash: 0, flashColor, fade: 1, time: 0 };
let lastNow = performance.now();
let perfLogAt = 0;

let freeCam: { pos: THREE.Vector3; look: THREE.Vector3 } | null = null;
let menuSnap = true;

function menuCamera(dt: number): void {
  menuTime += dt;
  if (freeCam) {
    camera.position.copy(freeCam.pos);
    camera.fov += (62 - camera.fov) * Math.min(1, dt * 3);
    camera.updateProjectionMatrix();
    camera.lookAt(freeCam.look);
    return;
  }
  const spawn = levelData?.spawn ?? new THREE.Vector3(0, 1, -2);
  const t = menuTime;
  const px = spawn.x + 10.5 + Math.sin(t * 0.07) * 1.6;
  const py = spawn.y + 8.2 + Math.sin(t * 0.09) * 0.4;
  const pz = spawn.z - 5.0 + Math.cos(t * 0.05) * 1.3;
  if (menuSnap) {
    camera.position.set(px, py, pz);
    menuSnap = false;
  } else {
    camera.position.lerp(new THREE.Vector3(px, py, pz), 1 - Math.exp(-2 * dt));
  }
  camera.fov += (60 - camera.fov) * Math.min(1, dt * 3);
  camera.updateProjectionMatrix();
  camera.lookAt(spawn.x - 1 + Math.sin(t * 0.04) * 1.2, spawn.y + 2.2, spawn.z - 42);
}

function animate(): void {
  requestAnimationFrame(animate);
  const now = performance.now();
  const rawDt = (now - lastNow) / 1000;
  lastNow = now;
  const dt = Math.min(clock.getDelta(), 0.05);
  const time = clock.elapsedTime;

  if (state === 'playing' && player && levelData) {
    levelTime += dt;
    updateMovers();
    for (const hz of levelData.hazards) hz.group.rotation.y = levelTime * hz.speed;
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
        hud.setDistance(Math.hypot(_finishC.x - player.feet.x, _finishC.z - player.feet.z));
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
  }

  // orbs
  if (levelData) {
    for (const orb of levelData.pickups) {
      if (orb.collected) continue;
      orb.mesh.rotation.y += dt * 1.4;
      orb.mesh.rotation.x += dt * 0.5;
      orb.mesh.position.y = orb.basePos.y + Math.sin(levelTime * 2.2 + orb.phase) * 0.12;
    }
    const ring = levelData.glows.getObjectByName('finish_ring');
    if (ring) {
      ring.rotation.z += dt * 0.6;
      ring.position.y += Math.sin(time * 1.8) * 0.0015;
    }
  }

  if (state === 'menu' || state === 'paused' || state === 'complete') {
    if (state === 'menu') menuCamera(dt);
  }

  if (player) {
    if (state !== 'menu') {
      camera.fov += (74 - camera.fov) * Math.min(1, dt * 5);
      camera.updateProjectionMatrix();
      player.applyCamera(camera);
    }
    const snap = 60 / 1536;
    const sx = Math.round(player.feet.x / snap) * snap;
    const sy = Math.round(player.feet.y / snap) * snap;
    const sz = Math.round(player.feet.z / snap) * snap;
    sun.position.set(sx + sky.sunDir.x * 46, sy + sky.sunDir.y * 46, sz + sky.sunDir.z * 46);
    sun.target.position.set(sx, sy, sz);
    sun.target.updateMatrixWorld();
    rim.position.set(sx - sky.sunDir.x * 40, sy + 12, sz - sky.sunDir.z * 40);
    rim.target.position.set(sx, sy, sz);
    rim.target.updateMatrixWorld();
    const cloudDim = 0.93 + 0.07 * Math.sin(time * 0.11) * Math.sin(time * 0.037 + 1.7);
    sun.intensity = sunBaseIntensity * cloudDim;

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
    viewmodel.setVisible(playing || state === 'paused');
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
      const bt = time;
      for (const a of levelData.animations) {
        if (a.kind === 'spin') a.obj.rotation.y += dt * a.speed;
        else if (a.kind === 'sway') a.obj.rotation.z = Math.sin(bt * a.speed + a.phase) * 0.045;
        else a.obj.position.y = a.basePos.y + Math.sin(bt * a.speed + a.phase) * 0.15;
      }
      for (const m of levelData.beaconMats) {
        m.emissiveIntensity = 1.8 + Math.sin(bt * 2.4) * 1.1;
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
      const dh = Math.hypot(player.feet.x - lastGroundX, player.feet.z - lastGroundZ);
      const belowGround = player.feet.y < lastGroundY - 0.5;
      blobShadow.visible =
        bop > 0.01 && state === 'playing' && (player.grounded || dh < 1.5) && !belowGround;
    }
    streaks?.update(dt, player.feet, player.vel);
    motes?.update(dt, player.feet);
  }

  // grade state
  let dampTarget = 0;
  if (state === 'playing' && player) {
    const speedNorm = THREE.MathUtils.clamp((player.speed - 7.2) / 6.5, 0, 1);
    const dyaw = Math.atan2(Math.sin(player.yaw - prevYawBlur), Math.cos(player.yaw - prevYawBlur));
    const dpitch = player.pitch - prevPitchBlur;
    const angVel = dt > 0 ? Math.hypot(dyaw, dpitch) / dt : 0;
    const lookNorm = THREE.MathUtils.clamp(angVel / 6, 0, 1);
    dampTarget = Math.max(speedNorm > 0 ? 0.5 + 0.5 * speedNorm : 0, lookNorm * 0.4);
  }
  if (player) {
    prevYawBlur = player.yaw;
    prevPitchBlur = player.pitch;
  }
  blurDamp += (dampTarget - blurDamp) * Math.min(1, dt * 8);
  fade += (0 - fade) * Math.min(1, dt * 4.5);
  if (fade < 0.002) fade = 0;
  flash *= Math.exp(-dt * 7.5);

  if (freeCam) {
    camera.position.copy(freeCam.pos);
    camera.fov = 62;
    camera.updateProjectionMatrix();
    camera.lookAt(freeCam.look);
  }

  mats.tick(time);
  tickLevelFx(time);
  sky.update(time, camera);
  city?.update(time, camera);

  gradeState.time = time;
  gradeState.speed = blurDamp;
  gradeState.flash = flash;
  gradeState.fade = fade;

  renderer.info.reset();
  pipeline.render(scene, camera, gradeState);

  // adaptive quality
  const newTier = quality.onFrame(now, rawDt * 1000);
  if (newTier) {
    applyTier(newTier);
    hud.showMessage(`KUALITAS: ${TIERS[newTier].label.toUpperCase()}`, 1200);
  }

  // perf probe for QA / docs
  if (now - perfLogAt > 1000) {
    perfLogAt = now;
    const w = window as unknown as { parkourPerf?: Record<string, unknown> };
    w.parkourPerf = {
      tier: currentTier,
      emaMs: +quality.emaMs.toFixed(1),
      pr: renderer.getPixelRatio(),
      calls: renderer.info.render.calls,
      tris: renderer.info.render.triangles,
      programs: renderer.info.programs?.length ?? 0,
      state,
    };
  }
}

/* ------------------------------------------------------------------ */
/* boot                                                                */
/* ------------------------------------------------------------------ */

async function boot(): Promise<void> {
  const p = quality.applyPref(save.settings.quality);
  currentTier = p;
  applyTier(p);
  applySky('goldenDawn');
  menu.setLoading(6, 'MENYALAKAN MESIN');
  await mats.load();
  menu.setLoading(42, 'MENYIAPKAN KOTA');
  const startIdx = Math.min(Math.max(save.progress.lastLevel, 0), LEVELS.length - 1);
  const ok = await loadLevelIndex(startIdx);
  if (!ok) {
    menu.setLoading(100, 'GAGAL MEMUAT — COBA RELOAD');
    return;
  }
  menu.setLoading(100, 'SIAP');
  await new Promise((r) => setTimeout(r, 180));
  state = 'menu';
  fade = 1;
  menuSnap = true;
  menu.show('menu');
  animate();

  const params = new URLSearchParams(window.location.search);
  if (params.has('noanim')) document.documentElement.classList.add('no-anim');
  noFade = params.has('nofade');
  if (noFade) fade = 0;
  if (params.has('art')) {
    // QA art mode: seed a save so every level is unlocked
    save.progress.unlockedMax = LEVELS.length - 1;
  }
  if (params.has('tier')) {
    const t = params.get('tier') as TierId;
    if (t in TIERS) {
      currentTier = t;
      applyTier(t);
    }
  }
  if (params.has('autoplay')) {
    const parsed = Number.parseInt(params.get('level') ?? '', 10);
    const target = Number.isNaN(parsed)
      ? startIdx
      : Math.max(0, Math.min(LEVELS.length - 1, parsed));
    void startPlay(target);
  }
}

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  const spec = TIERS[currentTier];
  pipeline.setViewport(
    window.innerWidth,
    window.innerHeight,
    effectivePixelRatio(spec, window.innerWidth, window.innerHeight, window.devicePixelRatio || 1),
  );
});

// expose a tiny QA hook
(window as unknown as { parkour?: unknown }).parkour = {
  start: (i: number) => startPlay(i),
  menu: () => quitToMenu(),
  setFade: (v: number) => { fade = v; },
  setCam: (px: number, py: number, pz: number, lx: number, ly: number, lz: number) => {
    freeCam = { pos: new THREE.Vector3(px, py, pz), look: new THREE.Vector3(lx, ly, lz) };
  },
  clearCam: () => { freeCam = null; },
  setTier: (id: TierId) => { applyTier(id); },
  skipTo: (t: number) => { levelTime = t; elapsed = t; },
  finish: () => completeLevel(),
  pause: () => pauseGame(),
  pick: () => {
    const rc = new THREE.Raycaster();
    rc.setFromCamera(new THREE.Vector2(0, -0.35), camera);
    const hits = levelData ? rc.intersectObject(levelData.root, true) : [];
    return hits.slice(0, 4).map((h) => ({
      m: (h.object as THREE.Mesh).material && ((h.object as THREE.Mesh).material as THREE.MeshStandardMaterial).name,
      n: h.object.name,
      d: +h.distance.toFixed(1),
      p: [+h.point.x.toFixed(1), +h.point.y.toFixed(1), +h.point.z.toFixed(1)],
    }));
  },
  get state() { return state; },
  get player() { return player; },
  get level() { return levelData; },
  get camera() { return camera; },
  get scene() { return scene; },
  get renderer() { return renderer; },
  get input() { return input; },
  get inputState() { return input.getState(); },
};

void boot();
