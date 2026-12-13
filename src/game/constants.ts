// Tuning values: UTRS overhaul spec §6.1/6.2 (docs/superpowers/specs/2026-12-13-utrs-overhaul-design.md).
export const TUNING = {
  gravityRise: 20,
  gravityFall: 30,
  terminalVelocity: 22,

  // Auto-run base speed (spec §6.1): always on when move input is active.
  runSpeed: 7.2,

  jumpVelocity: 7.2,
  doubleJumpFactor: 0.85,
  coyoteTime: 0.15,
  jumpBufferTime: 0.20,
  jumpCutFactor: 0.6,

  groundAccel: 55,
  groundFriction: 45,
  airAccel: 34,

  crouchFactor: 0.45,
  slideMinSpeed: 6.0,
  slideExitSpeed: 2.2,
  slideFriction: 3.5,
  slideSteerAccel: 6,

  stepHeight: 0.55,

  // Momentum tiers (spec §6.1). Effective ground cap is
  // min(per-level cap, flowActive ? momentumCapFlow : momentumCapChain);
  // the pad cap is a pad-only exception (air steering preserves excess).
  momentumCapChain: 1.65,
  momentumCapFlow: 1.85,
  momentumPadCap: 2.25,
  momentumStableNormal: 0.5,
  momentumStableFlow: 1.0,
  momentumDecayRate: 0.45,
  momentumRejumpWindow: 0.25,
  momentumCrouchDecayMul: 2.0,
  momentumWallRunFloor: 1.20,

  // Wall mechanics (spec §6.2): speed-floor entry, no camera-facing rule.
  wallProbeExpand: 0.45,
  wallRunMinSpeed: 3.4,
  wallRunMinParallel: 3.2,
  wallRunMaxNormalSpeed: 4.5,
  wallRunWishAlongMin: 0.05,
  wallRunMul: 1.15,
  wallRunMaxTime: 2.5,
  wallRunExitParallelSpeed: 2.5,
  wallRunExitGraceTime: 0.35,
  wallRunRollDeg: 12.5,
  wallSlideFall: 2.5,
  wallSlideRollDeg: 7,
  wallJumpAway: 6.0,
  wallJumpUp: 7.5,
  wallJumpAlongFactor: 0.85,
  wallInputLock: 0.12,
  wallCoyoteTime: 0.25,

  eyeStand: 1.62,
  eyeCrouch: 1.05,
  heightStand: 1.8,
  heightCrouch: 1.15,

  fovBase: 75,
  fovKickRun: 4,
  fovKickChain: 7,
  fovKickHigh: 10,
  fovKickFlow: 12,

  // Touch joystick deadzone: below this the stick contributes nothing;
  // above it the analog magnitude passes through to PlayerController
  // (partial tilt = partial ground speed; clamped only when > 1).
  joyDeadzone: 0.22,

  mouseSensitivity: 0.0023,
  pitchMax: 1.553, // ~89 degrees

  physicsStep: 1 / 240,
} as const;

export const PLAYER_HALF = 0.35;
