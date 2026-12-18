/**
 * Input.ts — keyboard, mouse (pointer lock), dan kontrol sentuh (joystick +
 * tombol lompat/turun). Menghasilkan InputState per frame; tidak menyimpan
 * state gameplay.
 */
import { TUNING } from './constants';

export interface InputState {
  /** Strafe: -1 left .. +1 right. Keyboard is digital (magnitude 1);
   * touch joystick magnitude is analog 0..1 (partial tilt = partial speed). */
  moveX: number;
  /** Forward: -1 back .. +1 forward. Analog semantics as moveX. */
  moveY: number;
  crouchHeld: boolean;
  jumpHeld: boolean;
  /** Set on jump press; PlayerController consumes it. */
  jumpQueued: boolean;
  respawnQueued: boolean;
}

/**
 * Unified input: keyboard + pointer-lock mouse on desktop,
 * fixed joystick + drag-look + big buttons on touch.
 * The joystick base stays at its CSS-fixed position; only the knob
 * travels (analog magnitude = speed on the ground), right-thumb drag
 * look, large buttons clear of system edges.
 */
export class Input {
  readonly isTouch: boolean;
  locked = false;
  onLockChange: ((locked: boolean) => void) | null = null;

  private keys = new Set<string>();
  private lookDX = 0;
  private lookDY = 0;
  private jumpQueuedFlag = false;
  private respawnQueuedFlag = false;

  private joyId = -1;
  /** Fixed joystick centre (viewport px), cached from #joy-base rect at touchstart. */
  private joyCX = 0;
  private joyCY = 0;
  private joyX = 0;
  private joyY = 0;
  private lookId = -1;
  private lookLX = 0;
  private lookLY = 0;
  private btnJumpHeld = false;
  private btnDownHeld = false;

  private canvas: HTMLCanvasElement | null = null;
  private joyZone: HTMLElement | null = null;
  private joyBase: HTMLElement | null = null;
  private joyKnob: HTMLElement | null = null;

  constructor() {
    this.isTouch =
      window.matchMedia?.('(pointer: coarse)').matches ||
      'ontouchstart' in window;
  }

  attach(canvas: HTMLCanvasElement): void {
    this.canvas = canvas;
    this.joyZone = document.getElementById('joy-zone');
    this.joyBase = document.getElementById('joy-base');
    this.joyKnob = document.getElementById('joy-knob');

    window.addEventListener('keydown', (e) => {
      // Form controls (Settings sliders/selects) keep native keyboard
      // behaviour: no preventDefault, no game-input processing while focused.
      const t = e.target as HTMLElement | null;
      if (
        t &&
        (t.tagName === 'INPUT' ||
          t.tagName === 'SELECT' ||
          t.tagName === 'TEXTAREA' ||
          t.isContentEditable)
      ) {
        return;
      }
      if (e.code === 'Space') {
        if (!e.repeat) this.jumpQueuedFlag = true;
        e.preventDefault();
      }
      if (e.code === 'KeyR' && !e.repeat) this.respawnQueuedFlag = true;
      if (e.code.startsWith('Arrow')) e.preventDefault();
      this.keys.add(e.code);
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => this.keys.clear());

    document.addEventListener('pointerlockchange', () => {
      this.locked = document.pointerLockElement === canvas;
      this.onLockChange?.(this.locked);
    });
    canvas.addEventListener('mousedown', () => {
      if (!this.isTouch && !this.locked) this.requestLock();
    });
    window.addEventListener('mousemove', (e) => {
      if (this.locked) {
        this.lookDX += e.movementX;
        this.lookDY += e.movementY;
      }
    });

    // Touch look: drag anywhere on the canvas (controls sit above it).
    canvas.addEventListener('pointerdown', (e) => {
      if (e.pointerType !== 'touch' || this.lookId !== -1) return;
      this.lookId = e.pointerId;
      this.lookLX = e.clientX;
      this.lookLY = e.clientY;
      canvas.setPointerCapture(e.pointerId);
    });
    canvas.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this.lookId) return;
      // Touch drags yield fewer px than mouse movement; scale up.
      this.lookDX += (e.clientX - this.lookLX) * 2.0;
      this.lookDY += (e.clientY - this.lookLY) * 2.0;
      this.lookLX = e.clientX;
      this.lookLY = e.clientY;
    });
    const endLook = (e: PointerEvent) => {
      if (e.pointerId === this.lookId) this.lookId = -1;
    };
    canvas.addEventListener('pointerup', endLook);
    canvas.addEventListener('pointercancel', endLook);

    this.attachJoystick();
    this.attachButtons();
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  private attachJoystick(): void {
    const zone = this.joyZone;
    const base = this.joyBase;
    const knob = this.joyKnob;
    if (!zone || !base || !knob) return;
    // Logical radius: touch offset (px) / MAX_R = analog vector (clamped to 1).
    // Knob travel is shorter (44px) so the knob stays visually usable in the rim.
    const MAX_R = 56;
    const KNOB_TRAVEL = 44;

    const applyJoy = (clientX: number, clientY: number): void => {
      const dx = clientX - this.joyCX;
      const dy = clientY - this.joyCY;
      const dist = Math.hypot(dx, dy);
      const ux = dist > 0 ? dx / dist : 0;
      const uy = dist > 0 ? dy / dist : 0;
      // Analog magnitude 0..1, clamped (never rescaled up): partial tilt
      // stays partial so PlayerController can walk instead of auto-running.
      const mag = Math.min(dist / MAX_R, 1);
      this.joyX = ux * mag;
      this.joyY = -uy * mag;
      // CSS knob base is translate(-50%, -50%) at 50%/50% of the base;
      // keep that term and add the stick vector * knob travel.
      knob.style.transform = `translate(calc(-50% + ${this.joyX * KNOB_TRAVEL}px), calc(-50% + ${uy * mag * KNOB_TRAVEL}px))`;
    };

    zone.addEventListener('pointerdown', (e) => {
      if (this.joyId !== -1) return;
      this.joyId = e.pointerId;
      zone.setPointerCapture(e.pointerId);
      // Fixed base: never reposition #joy-base. Show it first (CSS may gate
      // visibility on .active), then cache its centre for this touch.
      base.classList.add('active');
      const rect = base.getBoundingClientRect();
      this.joyCX = rect.left + rect.width / 2;
      this.joyCY = rect.top + rect.height / 2;
      applyJoy(e.clientX, e.clientY);
      e.preventDefault();
    });
    zone.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this.joyId) return;
      applyJoy(e.clientX, e.clientY);
      e.preventDefault();
    });
    const endJoy = (e: PointerEvent) => {
      if (e.pointerId !== this.joyId) return;
      this.joyId = -1;
      this.joyX = 0;
      this.joyY = 0;
      base.classList.remove('active');
      knob.style.transform = 'translate(-50%, -50%)';
    };
    zone.addEventListener('pointerup', endJoy);
    zone.addEventListener('pointercancel', endJoy);
  }

  private attachButtons(): void {
    const btnJump = document.getElementById('btn-jump');
    const btnDown = document.getElementById('btn-down');
    if (btnJump) {
      btnJump.addEventListener('pointerdown', (e) => {
        this.jumpQueuedFlag = true;
        this.btnJumpHeld = true;
        btnJump.setPointerCapture(e.pointerId);
        e.preventDefault();
      });
      const off = () => {
        this.btnJumpHeld = false;
      };
      btnJump.addEventListener('pointerup', off);
      btnJump.addEventListener('pointercancel', off);
      btnJump.addEventListener('contextmenu', (e) => e.preventDefault());
    }
    if (btnDown) {
      btnDown.addEventListener('pointerdown', (e) => {
        this.btnDownHeld = true;
        btnDown.setPointerCapture(e.pointerId);
        e.preventDefault();
      });
      const off = () => {
        this.btnDownHeld = false;
      };
      btnDown.addEventListener('pointerup', off);
      btnDown.addEventListener('pointercancel', off);
      btnDown.addEventListener('contextmenu', (e) => e.preventDefault());
    }
  }

  requestLock(): void {
    if (this.isTouch || !this.canvas) return;
    try {
      const result = this.canvas.requestPointerLock() as unknown as
        | Promise<void>
        | undefined;
      result?.catch?.(() => {
        // Chrome enforces a cooldown after Esc-exit; next click retries.
      });
    } catch {
      /* pointer lock unavailable; touch/keyboard still work */
    }
  }

  consumeLook(): { dx: number; dy: number } {
    const out = { dx: this.lookDX, dy: this.lookDY };
    this.lookDX = 0;
    this.lookDY = 0;
    return out;
  }

  getState(): InputState {
    let mx =
      (this.keys.has('KeyD') || this.keys.has('ArrowRight') ? 1 : 0) -
      (this.keys.has('KeyA') || this.keys.has('ArrowLeft') ? 1 : 0);
    let my =
      (this.keys.has('KeyW') || this.keys.has('ArrowUp') ? 1 : 0) -
      (this.keys.has('KeyS') || this.keys.has('ArrowDown') ? 1 : 0);
    if (this.joyId !== -1) {
      // Touch deadzone: a barely-drifted stick contributes nothing. Above
      // the deadzone the analog magnitude is passed through as-is (partial
      // tilt = partial ground speed in PlayerController). No normalization
      // to length 1 here; PlayerController clamps only when length > 1
      // (e.g. keyboard diagonal).
      const joyMag = Math.hypot(this.joyX, this.joyY);
      if (joyMag >= TUNING.joyDeadzone) {
        mx += this.joyX;
        my += this.joyY;
      }
    }
    const state: InputState = {
      moveX: mx,
      moveY: my,
      crouchHeld:
        this.keys.has('ControlLeft') ||
        this.keys.has('ControlRight') ||
        this.keys.has('KeyC') ||
        this.btnDownHeld,
      jumpHeld: this.keys.has('Space') || this.btnJumpHeld,
      jumpQueued: this.jumpQueuedFlag,
      respawnQueued: this.respawnQueuedFlag,
    };
    return state;
  }

  consumeJump(): void {
    this.jumpQueuedFlag = false;
  }

  consumeRespawn(): boolean {
    const queued = this.respawnQueuedFlag;
    this.respawnQueuedFlag = false;
    return queued;
  }
}
