/**
 * PlayerController.ts — fisika gerak pemain: auto-run, lompat/double jump,
 * wall-run/wall-slide, slide, momentum flow, dan tabrakan dengan collider
 * level. Konstanta tuning ada di constants.ts (tidak diubah di sini).
 */
import * as THREE from 'three';
import { TUNING, PLAYER_HALF } from './constants';
import type { LevelData } from '../world/level';
import type { Input, InputState } from './input';

const UP = new THREE.Vector3(0, 1, 0);
const EPS = 0.001;

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function moveToward(cur: number, target: number, maxDelta: number): number {
  return cur < target
    ? Math.min(cur + maxDelta, target)
    : Math.max(cur - maxDelta, target);
}

/** Strict AABB overlap (touching faces do not count). */
function overlapsStrict(a: THREE.Box3, b: THREE.Box3): boolean {
  const e = 1e-4;
  return (
    a.min.x < b.max.x - e &&
    a.max.x > b.min.x + e &&
    a.min.y < b.max.y - e &&
    a.max.y > b.min.y + e &&
    a.min.z < b.max.z - e &&
    a.max.z > b.min.z + e
  );
}

/**
 * First-person parkour controller, written from scratch (no physics engine).
 * Player is an AABB (feet-origin) moved axis-by-axis (X, Z, Y) against the
 * Box3 colliders derived from the Sculta GLB. Fixed 240 Hz substeps so a
 * 0.4 m wall cannot be tunneled through at wall-run speed.
 *
 * Order per tick (from research): sense wall/ground → timers (coyote,
 * buffer) → jump priority wall-jump > ground > double jump → wall state →
 * gravity → horizontal model → integrate → triggers.
 */
export class PlayerController {
  feet = new THREE.Vector3();
  vel = new THREE.Vector3();
  yaw = 0;
  pitch = 0;
  roll = 0;
  fov: number = TUNING.fovBase;
  grounded = false;
  stateLabel = '';
  finished = false;
  lastCheckpoint = 'cp_0';
  /** Multiplier from settings (0.4..2.2). */
  sensMul = 1;
  invertY = false;
  /** Name of the collider stood on last tick ('' when airborne). */
  standingOnName = '';
  /** Gravity multiplier from low-gravity zones (1 = normal). Set by main. */
  gravityScale = 1;
  onCheckpoint: ((name: string) => void) | null = null;
  onFinish: (() => void) | null = null;
  onJump: (() => void) | null = null;
  onDoubleJump: (() => void) | null = null;
  onWallJump: (() => void) | null = null;
  /** impact 0..1 scaled from fall speed. */
  onLand: ((impact: number) => void) | null = null;

  private colliders: LevelData['colliders'];
  private checkpoints: Map<string, THREE.Vector3>;
  private checkpointBoxes: Map<string, THREE.Box3>;
  private finishBox: THREE.Box3 | null;
  private respawnPoint: THREE.Vector3;
  private spawnPoint: THREE.Vector3;

  private coyote = 0;
  private buffer = 0;
  private wallCoyote = 0;
  private inputLock = 0;
  private airJumps = 1;
  private jumpCutDone = true;
  private doubleFlash = 0;

  private hasWall = false;
  private wallNormal = new THREE.Vector3();
  private wallSideDot = 0;
  private wallRunning = false;
  private wallSliding = false;
  private wallrunTimer = 0;

  // Momentum state (spec §6.1): multiplier over runSpeed, FLOW hysteresis
  // on at >=1.65 / off at <1.45, decay only grounded after stable expires.
  private momentumMul = 1;
  private flowActive = false;
  private momentumCap: number = TUNING.momentumCapChain;
  private momentumStableTimer = 0;
  private timeSinceLand = 999;
  private wallRunExitGrace = 0;

  private sliding = false;
  private crouching = false;
  private height: number = TUNING.heightStand;
  private eyeH: number = TUNING.eyeStand;
  private bobPhase = 0;
  private bobY = 0;

  private _wasGrounded = false;
  private _landed = false;
  private _landedName = '';
  private _wishX = 0;
  private _wishZ = 0;
  private _wishRight = 0;
  private _pBox = new THREE.Box3();
  private _wallDir = new THREE.Vector3();

  constructor(level: LevelData) {
    this.colliders = level.colliders;
    this.checkpoints = level.checkpoints;
    this.checkpointBoxes = level.checkpointBoxes;
    this.finishBox = level.finishBox;
    this.spawnPoint = level.spawn.clone();
    this.respawnPoint = level.spawn.clone();
    this.feet.copy(level.spawn);
  }

  get speed(): number {
    return Math.hypot(this.vel.x, this.vel.z);
  }
  get isWallRunning(): boolean {
    return this.wallRunning;
  }
  get isWallSliding(): boolean {
    return this.wallSliding;
  }
  get isSliding(): boolean {
    return this.sliding;
  }
  get isCrouching(): boolean {
    return this.crouching;
  }
  get runPhase(): number {
    return this.bobPhase;
  }
  get heightNow(): number {
    return this.height;
  }
  get doubleFlashT(): number {
    return this.doubleFlash;
  }
  get wallSide(): number {
    return this.wallSideDot;
  }
  /** Current momentum multiplier over runSpeed (1 = plain auto-run). */
  get momentum(): number {
    return this.momentumMul;
  }
  get isFlowActive(): boolean {
    return this.flowActive;
  }
  /** True when the probed wall is immediately in front of the camera. */
  get isWallFront(): boolean {
    if (!this.hasWall) return false;
    const fx = -Math.sin(this.yaw);
    const fz = -Math.cos(this.yaw);
    return this.wallNormal.x * fx + this.wallNormal.z * fz < -0.5;
  }

  /** Per-level momentum ceiling (spec §6.1 table; lead wires at level load). */
  setMomentumCap(cap: number): void {
    if (!Number.isFinite(cap) || cap <= 0) return;
    this.momentumCap = clamp(cap, 1, TUNING.momentumPadCap);
    this.momentumMul = clamp(this.momentumMul, 1, this.effectiveCap());
    this.updateFlow();
  }

  /**
   * Effective ground cap: the per-level ceiling limited by the active tier
   * (chain before FLOW, flow cap once FLOW is on). Pad-only excess above
   * this stays honored until decay brings it down (the ground model uses
   * momentumMul as-is; this cap only limits gains).
   */
  private effectiveCap(): number {
    const tierCap = this.flowActive
      ? TUNING.momentumCapFlow
      : TUNING.momentumCapChain;
    return Math.min(this.momentumCap, tierCap);
  }

  private updateFlow(): void {
    if (!this.flowActive && this.momentumMul >= TUNING.momentumCapChain) {
      this.flowActive = true;
    } else if (this.flowActive && this.momentumMul < 1.45) {
      this.flowActive = false;
    }
  }

  private refreshStable(): void {
    this.momentumStableTimer = this.flowActive
      ? TUNING.momentumStableFlow
      : TUNING.momentumStableNormal;
  }

  private addMomentum(amount: number, floor = 1): void {
    // Pad excess above the tier cap is never trimmed by a gain: decay
    // brings it down gradually (review fix T1), gains only add up to it.
    const cap = Math.max(this.effectiveCap(), floor, this.momentumMul);
    this.momentumMul = clamp(
      Math.max(this.momentumMul + amount, floor),
      1,
      cap,
    );
    this.updateFlow();
    this.refreshStable();
  }

  /** Current player AABB (feet-origin), written into out. */
  getBox(out: THREE.Box3): THREE.Box3 {
    this.updatePlayerBox();
    return out.copy(this._pBox);
  }

  /** Launch pad: SETS vertical velocity, refills the double jump, +0.10 momentum. */
  applyJumpPad(power: number): void {
    this.vel.y = power;
    this.airJumps = 1;
    // Pad launches must never be jump-cut by an unheld jump button (K3).
    this.jumpCutDone = true;
    this.grounded = false;
    this.wallRunning = false;
    this.wallRunExitGrace = 0;
    this.addMomentum(0.1);
  }

  /**
   * Boost pad: SETS horizontal velocity along the given direction and sets
   * the momentum tier from it (clamp(speed/runSpeed, 1, padCap)) so the
   * ground model does not immediately trim the boost back to auto-run.
   */
  applyBoost(dirX: number, dirZ: number, speed: number): void {
    const len = Math.hypot(dirX, dirZ);
    if (len < 0.001) return;
    this.vel.x = (dirX / len) * speed;
    this.vel.z = (dirZ / len) * speed;
    this.momentumMul = clamp(
      speed / TUNING.runSpeed,
      1,
      TUNING.momentumPadCap,
    );
    this.updateFlow();
    this.refreshStable();
  }

  update(dt: number, input: Input): void {
    const look = input.consumeLook();
    this.yaw -= look.dx * TUNING.mouseSensitivity * this.sensMul;
    const inv = this.invertY ? -1 : 1;
    this.pitch = clamp(
      this.pitch - look.dy * TUNING.mouseSensitivity * this.sensMul * inv,
      -TUNING.pitchMax,
      TUNING.pitchMax,
    );
    if (input.consumeRespawn()) this.respawn();
    const state = input.getState();
    const steps = Math.max(
      1,
      Math.min(24, Math.ceil(dt / TUNING.physicsStep)),
    );
    const sdt = dt / steps;
    for (let i = 0; i < steps; i++) this.tick(sdt, state, input);
    this.updateCameraDynamics(dt);
  }

  respawn(): void {
    if (this.finished) {
      this.finished = false;
      this.lastCheckpoint = 'cp_0';
      this.respawnPoint.copy(this.spawnPoint);
    }
    this.feet.copy(this.respawnPoint);
    this.vel.set(0, 0, 0);
    this.yaw = 0;
    this.pitch = 0;
    this.roll = 0;
    this.coyote = 0;
    this.buffer = 0;
    this.wallCoyote = 0;
    this.inputLock = 0;
    this.airJumps = 1;
    this.wallRunning = false;
    this.wallSliding = false;
    this.sliding = false;
    this.grounded = false;
    this.standingOnName = '';
    this.gravityScale = 1;
    this.momentumMul = 1;
    this.flowActive = false;
    this.momentumStableTimer = 0;
    this.timeSinceLand = 999;
    this.wallRunExitGrace = 0;
    this.crouching = false;
  }

  /** Full reset to the level spawn (menu backdrop / new run). */
  resetToSpawn(): void {
    this.lastCheckpoint = 'cp_0';
    this.respawnPoint.copy(this.spawnPoint);
    this.respawn();
  }

  private tick(dt: number, input: InputState, rawInput: Input): void {
    // 1) Sense wall at current position; snapshot grounded from last tick.
    this.probeWall();
    this._wasGrounded = this.grounded;
    if (this.grounded) {
      this.coyote = TUNING.coyoteTime;
      this.airJumps = 1;
    } else {
      this.coyote = Math.max(0, this.coyote - dt);
    }
    this.wallCoyote = this.hasWall
      ? TUNING.wallCoyoteTime
      : Math.max(0, this.wallCoyote - dt);
    if (input.jumpQueued) {
      this.buffer = TUNING.jumpBufferTime;
      input.jumpQueued = false;
      rawInput.consumeJump();
    } else {
      this.buffer = Math.max(0, this.buffer - dt);
    }
    this.inputLock = Math.max(0, this.inputLock - dt);
    this.doubleFlash = Math.max(0, this.doubleFlash - dt);
    this.timeSinceLand += dt;
    this.momentumStableTimer = Math.max(0, this.momentumStableTimer - dt);
    this.wallRunExitGrace = Math.max(0, this.wallRunExitGrace - dt);

    // Wish direction from yaw basis (pitch never affects ground movement).
    // Magnitude is preserved: keyboard WASD is 1, touch stick is analog
    // 0..1. Only clamp when length > 1 (keyboard diagonal); never rescale
    // a partial touch tilt up to full strength.
    const sinY = Math.sin(this.yaw);
    const cosY = Math.cos(this.yaw);
    let wishX = -sinY * input.moveY + cosY * input.moveX;
    let wishZ = -cosY * input.moveY - sinY * input.moveX;
    const wLen = Math.hypot(wishX, wishZ);
    if (wLen > 1) {
      wishX /= wLen;
      wishZ /= wLen;
    } else if (wLen <= 0.001) {
      wishX = 0;
      wishZ = 0;
    }
    this._wishX = wishX;
    this._wishZ = wishZ;
    this._wishRight = wishX * cosY + wishZ * -sinY;
    if (this.inputLock > 0) {
      wishX = 0;
      wishZ = 0;
    }

    // Crouch / slide state.
    const horizSpeed = this.speed;
    if (
      !this.sliding &&
      this.grounded &&
      input.crouchHeld &&
      horizSpeed > TUNING.slideMinSpeed
    ) {
      this.sliding = true;
      this.addMomentum(0.1);
    }
    if (this.sliding && (!this.grounded || horizSpeed < TUNING.slideExitSpeed)) {
      this.sliding = false;
    }
    this.crouching = input.crouchHeld && !this.sliding;
    this.height =
      this.crouching || this.sliding
        ? TUNING.heightCrouch
        : TUNING.heightStand;

    // Momentum decay: grounded only, after the stable timer expires;
    // crouching burns it twice as fast.
    if (this.grounded && this.momentumStableTimer <= 0 && this.momentumMul > 1) {
      const rate =
        TUNING.momentumDecayRate *
        (this.crouching ? TUNING.momentumCrouchDecayMul : 1);
      this.momentumMul = Math.max(1, this.momentumMul - rate * dt);
      this.updateFlow();
    }

    // 2) Jump priority: wall-jump > ground/coyote > double jump.
    let jumped = false;
    if (this.buffer > 0) {
      if (!this.grounded && this.hasWall && this.wallCoyote > 0) {
        this.doWallJump();
        jumped = true;
      } else if (this.grounded || this.coyote > 0) {
        // Clean jump at auto-run pace earns +0.08; a rejump within the
        // window after landing earns a further +0.15 (spec §6.1).
        if (horizSpeed >= TUNING.runSpeed * 0.9) this.addMomentum(0.08);
        if (this.timeSinceLand <= TUNING.momentumRejumpWindow) {
          this.addMomentum(0.15);
        }
        this.vel.y = TUNING.jumpVelocity;
        this.coyote = 0;
        this.jumpCutDone = false;
        this.grounded = false;
        jumped = true;
        this.onJump?.();
      } else if (this.airJumps > 0) {
        this.airJumps--;
        this.vel.y = TUNING.jumpVelocity * TUNING.doubleJumpFactor;
        this.jumpCutDone = false;
        this.doubleFlash = 0.35;
        this.addMomentum(0.08);
        jumped = true;
        this.onDoubleJump?.();
      }
      if (jumped) this.buffer = 0;
    }
    // Variable jump height: release while rising cuts the jump once.
    if (!input.jumpHeld && this.vel.y > 0 && !this.jumpCutDone) {
      this.vel.y *= TUNING.jumpCutFactor;
      this.jumpCutDone = true;
    }

    // 3) Wall state.
    const hasDir = this.computeWallDir(this._wallDir);
    const parallelSpeed = hasDir
      ? this.vel.x * this._wallDir.x + this.vel.z * this._wallDir.z
      : 0;
    const intoWall = -(
      wishX * this.wallNormal.x + wishZ * this.wallNormal.z
    );
    const wishAlong = wishX * this._wallDir.x + wishZ * this._wallDir.z;
    const normalSpeed = Math.abs(
      this.vel.x * this.wallNormal.x + this.vel.z * this.wallNormal.z,
    );
    // Speed-floor entry (spec §6.2): no camera-facing requirement. A wish
    // barely along the wall qualifies, and at high parallel speed the wish
    // is automatic (>=6.0 m/s along the wall).
    const canRun =
      !this.grounded &&
      this.hasWall &&
      hasDir &&
      horizSpeed >= TUNING.wallRunMinSpeed &&
      parallelSpeed >= TUNING.wallRunMinParallel &&
      normalSpeed <= TUNING.wallRunMaxNormalSpeed &&
      (wishAlong >= TUNING.wallRunWishAlongMin || parallelSpeed >= 6.0);
    if (canRun && !this.wallRunning) {
      this.wallRunning = true;
      this.wallrunTimer = TUNING.wallRunMaxTime;
      // Entry: discard the into-wall velocity component, clamp vertical
      // speed; the wall-run model below re-presses into the wall each
      // substep (magnet-snap) so the player sticks instead of bouncing off.
      const vn =
        this.vel.x * this.wallNormal.x + this.vel.z * this.wallNormal.z;
      this.vel.x -= this.wallNormal.x * vn;
      this.vel.z -= this.wallNormal.z * vn;
      this.vel.y = clamp(this.vel.y, -1.0, 1.5);
      this.wallRunExitGrace = 0;
      this.addMomentum(0.12, TUNING.momentumWallRunFloor);
    }
    if (this.wallRunning) {
      this.wallrunTimer -= dt;
      if (
        this.wallrunTimer <= 0 ||
        !hasDir ||
        parallelSpeed < TUNING.wallRunExitParallelSpeed ||
        this.grounded ||
        jumped
      ) {
        this.wallRunning = false;
        // Natural exit (wall ended / timer / too slow): grace gravity so
        // leaving the wall does not punish with an instant sink.
        if (!jumped && !this.grounded) {
          this.wallRunExitGrace = TUNING.wallRunExitGraceTime;
        }
      }
    }
    this.wallSliding =
      !this.grounded &&
      this.hasWall &&
      !this.wallRunning &&
      intoWall > 0.15 &&
      this.vel.y < 2;

    // 4) Gravity (asymmetric; wall states override).
    if (!this.grounded) {
      if (this.wallRunning) {
        this.vel.y -= TUNING.gravityRise * 0.12 * dt;
        this.vel.y = clamp(this.vel.y, -1.2, 1.0);
      } else {
        let g =
          (this.vel.y > 0 ? TUNING.gravityRise : TUNING.gravityFall) *
          this.gravityScale;
        const inExitGrace = this.wallRunExitGrace > 0;
        if (inExitGrace) g *= 0.35;
        this.vel.y -= g * dt;
        if (inExitGrace) this.vel.y = Math.max(this.vel.y, -3.5);
        if (this.wallSliding) {
          this.vel.y = Math.max(this.vel.y, -TUNING.wallSlideFall);
        }
        const terminal =
          TUNING.terminalVelocity *
          Math.max(0.45, Math.sqrt(this.gravityScale));
        this.vel.y = Math.max(this.vel.y, -terminal);
      }
    } else if (this.vel.y < 0) {
      this.vel.y = 0;
    }

    // 5) Horizontal velocity model.
    if (this.wallRunning && hasDir) {
      // Target = runSpeed x max(momentum, wall-run floor) x wallRunMul
      // (minimum 9.94 m/s). Excess along-speed (e.g. from a pad) is kept.
      // The -normal*0.4 press is the magnet-snap, reapplied every substep.
      const along = this.vel.x * this._wallDir.x + this.vel.z * this._wallDir.z;
      const floorTarget =
        TUNING.runSpeed *
        Math.max(this.momentumMul, TUNING.momentumWallRunFloor) *
        TUNING.wallRunMul;
      const targetAlong = Math.max(along, floorTarget);
      const newAlong = moveToward(along, targetAlong, 30 * dt);
      this.vel.x = this._wallDir.x * newAlong - this.wallNormal.x * 0.4;
      this.vel.z = this._wallDir.z * newAlong - this.wallNormal.z * 0.4;
    } else if (this.inputLock > 0 && !this.grounded) {
      // Wall-jump launch: preserve velocity during the lock window.
    } else if (this.sliding && this.grounded) {
      const sp = this.speed;
      if (sp > 0.01) {
        const ns = Math.max(0, sp - TUNING.slideFriction * dt);
        const k = ns / sp;
        this.vel.x *= k;
        this.vel.z *= k;
      }
      this.vel.x += wishX * TUNING.slideSteerAccel * dt;
      this.vel.z += wishZ * TUNING.slideSteerAccel * dt;
    } else {
      const wishMag = Math.hypot(wishX, wishZ);
      if (!this.grounded && wishMag < 0.05) {
        // Airborne with no wish: keep momentum.
      } else {
        // Unit wish direction for target vectors; the analog magnitude is
        // applied once, as speedFactor on the ground (below), so a partial
        // stick tilt walks instead of auto-running at full speed.
        const dirX = wishMag > 0.001 ? wishX / wishMag : 0;
        const dirZ = wishMag > 0.001 ? wishZ / wishMag : 0;
        // Auto-run model: runSpeed x momentumMul as-is. The tier cap is
        // enforced on gains (addMomentum), never by trimming the ground
        // model, so boost-pad excess decays gradually instead of snapping
        // back to the cap (review fix T1). While crouching, momentum is
        // ignored entirely (plain crouch factor).
        let targetSpeed: number;
        if (this.crouching) {
          targetSpeed = TUNING.runSpeed * TUNING.crouchFactor;
        } else {
          targetSpeed = TUNING.runSpeed * this.momentumMul;
        }
        if (!this.grounded) {
          // Air steering preserves speed: steer toward the wish direction
          // at whatever speed the player already has (or the capped target
          // if faster), never dragging excess speed down to the cap. The
          // unscaled target is deliberate: a small stick magnitude in the
          // air must not drag momentum down (desiredSpeed stays max()).
          const desiredSpeed = Math.max(this.speed, targetSpeed);
          const tx = dirX * desiredSpeed;
          const tz = dirZ * desiredSpeed;
          const dx = tx - this.vel.x;
          const dz = tz - this.vel.z;
          const d = Math.hypot(dx, dz);
          const step = TUNING.airAccel * dt;
          if (d <= step) {
            this.vel.x = tx;
            this.vel.z = tz;
          } else if (d > 0) {
            this.vel.x += (dx / d) * step;
            this.vel.z += (dz / d) * step;
          }
        } else {
          // Grounded analog walk: partial tilt = partial speed
          // (normal and crouch targets alike), full tilt = full run.
          // Direction comes from dirX/dirZ (unit), so the magnitude is
          // applied exactly once via speedFactor.
          const speedFactor = clamp(wishMag, 0, 1);
          const tx = dirX * targetSpeed * speedFactor;
          const tz = dirZ * targetSpeed * speedFactor;
          const rate =
            wishMag > 0.05 ? TUNING.groundAccel : TUNING.groundFriction;
          const dx = tx - this.vel.x;
          const dz = tz - this.vel.z;
          const d = Math.hypot(dx, dz);
          const step = rate * dt;
          if (d <= step) {
            this.vel.x = tx;
            this.vel.z = tz;
          } else if (d > 0) {
            this.vel.x += (dx / d) * step;
            this.vel.z += (dz / d) * step;
          }
        }
      }
    }

    // 6) Integrate axis-separated: X, Z, Y.
    const vyBeforeAxes = this.vel.y;
    this._landed = false;
    this._landedName = '';
    this.moveAxis('x', this.vel.x * dt);
    this.moveAxis('z', this.vel.z * dt);
    this.moveAxis('y', this.vel.y * dt);
    let groundedNow = this._landed;
    if (!groundedNow && this._wasGrounded && !jumped && this.vel.y <= 0.01) {
      groundedNow = this.groundSnap();
    }
    this.grounded = groundedNow;
    this.standingOnName = groundedNow ? this._landedName : '';
    if (groundedNow && !this._wasGrounded) {
      // Landing restarts the rejump window and grants a stable grace
      // before grounded momentum decay starts eating the tier.
      this.timeSinceLand = 0;
      this.refreshStable();
      if (vyBeforeAxes < -1) {
        this.onLand?.(clamp(-vyBeforeAxes / 18, 0, 1));
      }
    }

    // 7) Triggers / fall handling / label.
    // Void di bawah course (safety_floor dihapus total 2026-12-14): satu-satunya
    // kill-check adalah threshold relatif checkpoint ini — dievaluasi tiap substep
    // tanpa syarat state, jadi jatuh bebas/wall-slide/lowgrav-sink selalu berakhir
    // respawn (maks ~0.65s normal, ~1.1s di lowgrav 0.35).
    this.checkTriggers();
    if (this.feet.y < this.respawnPoint.y - 6) {
      this.respawn();
    }
    this.stateLabel = this.wallRunning
      ? 'WALLRUN!'
      : this.wallSliding
        ? 'WALL SLIDE'
        : this.sliding
          ? 'SLIDING!'
          : this.doubleFlash > 0
            ? 'DOUBLE JUMP!'
            : this.flowActive
              ? 'FLOW'
              : '';
  }

  private doWallJump(): void {
    const dir = new THREE.Vector3();
    this.computeWallDir(dir);
    const along = this.vel.x * dir.x + this.vel.z * dir.z;
    const alongPush = along * TUNING.wallJumpAlongFactor;
    this.vel.x = this.wallNormal.x * TUNING.wallJumpAway + dir.x * alongPush;
    this.vel.z = this.wallNormal.z * TUNING.wallJumpAway + dir.z * alongPush;
    this.vel.y = TUNING.wallJumpUp;
    this.inputLock = TUNING.wallInputLock;
    this.wallRunning = false;
    this.wallRunExitGrace = 0;
    this.wallCoyote = 0;
    // Wall-jumps always launch at full height (never jump-cut).
    this.jumpCutDone = true;
    this.addMomentum(0.15, 1.35);
    this.onWallJump?.();
  }

  /** Oriented direction along the wall (with the motion, not against it). */
  private computeWallDir(out: THREE.Vector3): boolean {
    if (!this.hasWall) return false;
    out.crossVectors(UP, this.wallNormal);
    let refX = this.vel.x;
    let refZ = this.vel.z;
    if (Math.hypot(refX, refZ) < 0.5) {
      refX = this._wishX;
      refZ = this._wishZ;
    }
    if (out.x * refX + out.z * refZ < 0) out.negate();
    if (Math.hypot(out.x, out.z) < 0.5) return false;
    out.y = 0;
    out.normalize();
    return true;
  }

  private probeWall(): void {
    this.hasWall = false;
    const exp = TUNING.wallProbeExpand;
    this._pBox.min.set(
      this.feet.x - PLAYER_HALF - exp,
      this.feet.y + 0.1,
      this.feet.z - PLAYER_HALF - exp,
    );
    this._pBox.max.set(
      this.feet.x + PLAYER_HALF + exp,
      this.feet.y + this.height - 0.1,
      this.feet.z + PLAYER_HALF + exp,
    );
    let bestPen = Infinity;
    let found = false;
    let bestNx = 0;
    let bestNz = 0;
    for (const c of this.colliders) {
      const b = c.box;
      if (!this._pBox.intersectsBox(b)) continue;
      // Standing on (or stepping onto) this top: ground, not a wall.
      if (this.feet.y > b.max.y - TUNING.stepHeight) continue;
      const oy =
        Math.min(this.feet.y + this.height, b.max.y) -
        Math.max(this.feet.y, b.min.y);
      if (oy < 0.3) continue;
      const penX =
        Math.min(this._pBox.max.x, b.max.x) - Math.max(this._pBox.min.x, b.min.x);
      const penZ =
        Math.min(this._pBox.max.z, b.max.z) - Math.max(this._pBox.min.z, b.min.z);
      const pen = Math.min(penX, penZ);
      if (pen < bestPen) {
        bestPen = pen;
        found = true;
        const centerX = (b.min.x + b.max.x) / 2;
        const centerZ = (b.min.z + b.max.z) / 2;
        if (penX <= penZ) {
          bestNx = this.feet.x < centerX ? -1 : 1;
          bestNz = 0;
        } else {
          bestNx = 0;
          bestNz = this.feet.z < centerZ ? -1 : 1;
        }
      }
    }
    if (found) {
      this.hasWall = true;
      this.wallNormal.set(bestNx, 0, bestNz);
      const rightX = Math.cos(this.yaw);
      const rightZ = -Math.sin(this.yaw);
      // Positive when the wall is on the player's right.
      this.wallSideDot = -bestNx * rightX + -bestNz * rightZ;
    }
  }

  private updatePlayerBox(): void {
    this._pBox.min.set(
      this.feet.x - PLAYER_HALF,
      this.feet.y,
      this.feet.z - PLAYER_HALF,
    );
    this._pBox.max.set(
      this.feet.x + PLAYER_HALF,
      this.feet.y + this.height,
      this.feet.z + PLAYER_HALF,
    );
  }

  private moveAxis(axis: 'x' | 'z' | 'y', delta: number): void {
    if (axis === 'x') this.feet.x += delta;
    else if (axis === 'z') this.feet.z += delta;
    else this.feet.y += delta;
    this.updatePlayerBox();
    for (const c of this.colliders) {
      const b = c.box;
      if (!overlapsStrict(this._pBox, b)) continue;
      if (axis === 'y') {
        if (delta < 0) {
          this.feet.y = b.max.y;
          this.vel.y = 0;
          this._landed = true;
          this._landedName = c.name;
        } else if (delta > 0) {
          this.feet.y = b.min.y - this.height;
          this.vel.y = 0;
        } else if (this.feet.y < b.max.y && this.feet.y > b.max.y - 0.5) {
          this.feet.y = b.max.y;
          this._landed = true;
          this._landedName = c.name;
        }
        this.updatePlayerBox();
        continue;
      }
      // Step-up (stairs) only when previously grounded and not rising fast.
      const topDelta = b.max.y - this.feet.y;
      const isStep =
        this._wasGrounded &&
        this.vel.y <= 0.5 &&
        topDelta > 0.001 &&
        topDelta <= TUNING.stepHeight &&
        b.min.y < this.feet.y + 0.05;
      if (isStep) {
        this.feet.y = b.max.y;
        this._landed = true;
        this._landedName = c.name;
        this.updatePlayerBox();
        if (!overlapsStrict(this._pBox, b)) continue;
      }
      if (axis === 'x') {
        if (delta > 0) this.feet.x = b.min.x - PLAYER_HALF - EPS;
        else if (delta < 0) this.feet.x = b.max.x + PLAYER_HALF + EPS;
        if (delta !== 0) this.vel.x = 0;
      } else {
        if (delta > 0) this.feet.z = b.min.z - PLAYER_HALF - EPS;
        else if (delta < 0) this.feet.z = b.max.z + PLAYER_HALF + EPS;
        if (delta !== 0) this.vel.z = 0;
      }
      this.updatePlayerBox();
    }
  }

  private groundSnap(): boolean {
    let bestTop = -Infinity;
    let bestName = '';
    for (const c of this.colliders) {
      const b = c.box;
      if (
        this.feet.x + PLAYER_HALF <= b.min.x ||
        this.feet.x - PLAYER_HALF >= b.max.x ||
        this.feet.z + PLAYER_HALF <= b.min.z ||
        this.feet.z - PLAYER_HALF >= b.max.z
      ) {
        continue;
      }
      const top = b.max.y;
      if (top <= this.feet.y + 0.01 && this.feet.y - top <= 0.6 && top > bestTop) {
        bestTop = top;
        bestName = c.name;
      }
    }
    if (bestTop > -Infinity) {
      this.feet.y = bestTop;
      this._landedName = bestName;
      return true;
    }
    return false;
  }

  private checkTriggers(): void {
    this.updatePlayerBox();
    for (const [name, box] of this.checkpointBoxes) {
      if (name === this.lastCheckpoint) continue;
      if (this._pBox.intersectsBox(box) && this.grounded) {
        this.lastCheckpoint = name;
        const p = this.checkpoints.get(name);
        if (p) this.respawnPoint.copy(p);
        this.onCheckpoint?.(name);
      }
    }
    if (
      this.finishBox &&
      !this.finished &&
      this._pBox.intersectsBox(this.finishBox) &&
      this.grounded
    ) {
      this.finished = true;
      this.onFinish?.();
    }
  }

  private updateCameraDynamics(dt: number): void {
    let rollTarget = 0;
    if (this.wallRunning) {
      rollTarget =
        -this.wallSideDot * THREE.MathUtils.degToRad(TUNING.wallRunRollDeg);
    } else if (this.wallSliding) {
      rollTarget =
        -this.wallSideDot * THREE.MathUtils.degToRad(TUNING.wallSlideRollDeg);
    }
    if (this.sliding) rollTarget += -this._wishRight * 0.045;
    this.roll += (rollTarget - this.roll) * Math.min(1, dt * 12);

    const eyeTarget =
      this.crouching || this.sliding ? TUNING.eyeCrouch : TUNING.eyeStand;
    this.eyeH += (eyeTarget - this.eyeH) * Math.min(1, dt * 10);

    const sp = this.speed;
    // FOV kick by momentum tier (spec §6.7): run / chain / high / FLOW.
    let kick = 0;
    if (this.flowActive) {
      kick = TUNING.fovKickFlow;
    } else if (this.momentumMul >= 1.45) {
      kick = TUNING.fovKickHigh;
    } else if (this.momentumMul >= TUNING.momentumWallRunFloor) {
      kick = TUNING.fovKickChain;
    } else if (sp > 1.0 || this.wallRunning) {
      kick = TUNING.fovKickRun;
    }
    const fovTarget = TUNING.fovBase + kick;
    this.fov += (fovTarget - this.fov) * Math.min(1, dt * 8);

    if (this.grounded && sp > 0.5) {
      this.bobPhase += sp * dt * 1.35;
      this.bobY =
        Math.sin(this.bobPhase * 2) * 0.02 * Math.min(1, sp / 7);
    } else {
      this.bobY *= Math.max(0, 1 - dt * 8);
    }
  }

  applyCamera(camera: THREE.PerspectiveCamera): void {
    camera.position.set(
      this.feet.x,
      this.feet.y + this.eyeH + this.bobY,
      this.feet.z,
    );
    camera.rotation.order = 'YXZ';
    camera.rotation.set(this.pitch, this.yaw, this.roll);
    if (Math.abs(camera.fov - this.fov) > 0.01) {
      camera.fov = this.fov;
      camera.updateProjectionMatrix();
    }
  }
}
