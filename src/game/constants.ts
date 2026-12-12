// Tuning values from docs/research/2026-12-12-deep-research.md (shipped-game synthesis).
export const TUNING = {
  gravityRise: 20,
  gravityFall: 30,
  terminalVelocity: 22,

  jumpVelocity: 7.2,
  doubleJumpFactor: 0.85,
  coyoteTime: 0.1,
  jumpBufferTime: 0.12,
  jumpCutFactor: 0.45,

  walkSpeed: 5.0,
  sprintSpeed: 7.2,
  groundAccel: 55,
  groundFriction: 45,
  airAccel: 14,

  crouchFactor: 0.45,
  slideMinSpeed: 5.2,
  slideExitSpeed: 2.2,
  slideFriction: 3.5,
  slideSteerAccel: 6,

  stepHeight: 0.55,

  wallRunMinSpeed: 4.2,
  wallRunSpeed: 8.5,
  wallRunMaxTime: 1.75,
  wallRunRollDeg: 12.5,
  wallSlideFall: 2.5,
  wallSlideRollDeg: 7,
  wallJumpAway: 6.0,
  wallJumpUp: 7.5,
  wallJumpAlongFactor: 0.6,
  wallInputLock: 0.15,
  wallCoyoteTime: 0.1,

  eyeStand: 1.62,
  eyeCrouch: 1.05,
  heightStand: 1.8,
  heightCrouch: 1.15,

  fovBase: 75,
  fovKick: 10,

  mouseSensitivity: 0.0023,
  pitchMax: 1.553, // ~89 degrees

  physicsStep: 1 / 240,
} as const;

export const PLAYER_HALF = 0.35;
