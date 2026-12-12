export interface InputState {
  /** Strafe: -1 left .. +1 right. */
  moveX: number;
  /** Forward: -1 back .. +1 forward. */
  moveY: number;
  sprint: boolean;
  crouchHeld: boolean;
  jumpHeld: boolean;
  /** Set on jump press; PlayerController consumes it. */
  jumpQueued: boolean;
  respawnQueued: boolean;
}

/**
 * Unified input: keyboard + pointer-lock mouse on desktop,
 * floating dynamic joystick + drag-look + big buttons on touch.
 * Touch research (see docs/research): floating stick that recenters on
 * drift, right-thumb drag look, large buttons clear of system edges.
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
  private joyOX = 0;
  private joyOY = 0;
  private joyX = 0;
  private joyY = 0;
  private lookId = -1;
  private lookLX = 0;
  private lookLY = 0;
  private btnJumpHeld = false;
  private btnDownHeld = false;
  private btnRunHeld = false;
  /** 'stick': joystick-to-rim sprints. 'pad': joystick never sprints. */
  sprintMode: 'stick' | 'pad' = 'stick';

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
    this.attachRunButton();
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  private attachJoystick(): void {
    const zone = this.joyZone;
    const base = this.joyBase;
    const knob = this.joyKnob;
    if (!zone || !base || !knob) return;
    const MAX_R = 56;

    zone.addEventListener('pointerdown', (e) => {
      if (this.joyId !== -1) return;
      this.joyId = e.pointerId;
      this.joyOX = e.clientX;
      this.joyOY = e.clientY;
      this.joyX = 0;
      this.joyY = 0;
      zone.setPointerCapture(e.pointerId);
      base.style.left = `${e.clientX}px`;
      base.style.top = `${e.clientY}px`;
      base.classList.add('active');
      knob.style.transform = 'translate(-50%, -50%)';
      e.preventDefault();
    });
    zone.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this.joyId) return;
      let dx = e.clientX - this.joyOX;
      let dy = e.clientY - this.joyOY;
      let dist = Math.hypot(dx, dy);
      // Dynamic recentering: origin follows the thumb beyond the rim,
      // so input never saturates/drops while the player keeps pushing.
      if (dist > MAX_R) {
        const excess = dist - MAX_R;
        this.joyOX += (dx / dist) * excess;
        this.joyOY += (dy / dist) * excess;
        base.style.left = `${this.joyOX}px`;
        base.style.top = `${this.joyOY}px`;
        dx = e.clientX - this.joyOX;
        dy = e.clientY - this.joyOY;
        dist = Math.hypot(dx, dy);
      }
      const clamped = Math.min(dist, MAX_R);
      const nx = dist > 0 ? dx / dist : 0;
      const ny = dist > 0 ? dy / dist : 0;
      knob.style.transform = `translate(calc(-50% + ${nx * clamped}px), calc(-50% + ${ny * clamped}px))`;
      this.joyX = (dx / MAX_R);
      this.joyY = (-dy / MAX_R);
      const len = Math.hypot(this.joyX, this.joyY);
      if (len > 1) {
        this.joyX /= len;
        this.joyY /= len;
      }
      e.preventDefault();
    });
    const endJoy = (e: PointerEvent) => {
      if (e.pointerId !== this.joyId) return;
      this.joyId = -1;
      this.joyX = 0;
      this.joyY = 0;
      base.classList.remove('active');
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

  private attachRunButton(): void {
    const btnRun = document.getElementById('btn-run');
    if (!btnRun) return;
    btnRun.addEventListener('pointerdown', (e) => {
      this.btnRunHeld = true;
      btnRun.setPointerCapture(e.pointerId);
      e.preventDefault();
    });
    const off = () => {
      this.btnRunHeld = false;
    };
    btnRun.addEventListener('pointerup', off);
    btnRun.addEventListener('pointercancel', off);
    btnRun.addEventListener('contextmenu', (e) => e.preventDefault());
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
      mx += this.joyX;
      my += this.joyY;
    }
    const len = Math.hypot(mx, my);
    if (len > 1) {
      mx /= len;
      my /= len;
    }
    const joyMag = this.joyId !== -1 ? Math.hypot(this.joyX, this.joyY) : 0;
    const state: InputState = {
      moveX: mx,
      moveY: my,
      sprint:
        this.keys.has('ShiftLeft') ||
        this.keys.has('ShiftRight') ||
        this.btnRunHeld ||
        (this.sprintMode === 'stick' && joyMag > 0.92),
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
