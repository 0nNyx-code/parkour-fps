/**
 * Viewmodel.ts — lengan/tangan first-person yang dipasang di kamera
 * (bob saat lari, ayunan saat lompat, pose wall-run). Murni visual.
 */
import * as THREE from 'three';

export interface VmState {
  speed: number;
  grounded: boolean;
  velY: number;
  wallRunning: boolean;
  wallSliding: boolean;
  /** >0 wall on the right, <0 wall on the left. */
  wallSide: number;
  /** True when a wall is immediately in front of the camera. */
  wallFront: boolean;
  sliding: boolean;
  crouching: boolean;
  runPhase: number;
  doubleFlashT: number;
  yaw: number;
  pitch: number;
}

interface Pose {
  shX: number;
  shZ: number;
  elX: number;
  wrX: number;
  curl: number;
}

interface FingerRig {
  base: THREE.Group;
  tip: THREE.Group;
  /** Per-finger curl multiplier (middle longest curls most). */
  factor: number;
}

interface ArmRig {
  side: 1 | -1;
  shoulder: THREE.Group;
  elbow: THREE.Group;
  wrist: THREE.Group;
  fingers: FingerRig[];
  pose: Pose;
}

/** Small seeded canvas texture (fabric weave / leather speckle), generated once. */
function makeClothTexture(base: string, fleckDark: string, fleckLight: string): THREE.CanvasTexture {
  const size = 128;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, size, size);
  let s = 1234567;
  const rnd = () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
  for (let i = 0; i < 2600; i++) {
    ctx.fillStyle = rnd() > 0.5 ? fleckDark : fleckLight;
    ctx.globalAlpha = 0.05 + rnd() * 0.1;
    ctx.fillRect(rnd() * size, rnd() * size, 1 + rnd() * 2, 1);
  }
  ctx.globalAlpha = 0.08;
  ctx.strokeStyle = fleckDark;
  for (let y = 0; y < size; y += 3) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(size, y);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

/** Wrap an angle delta to [-PI, PI] so look deltas across the yaw seam stay small. */
function wrapPi(a: number): number {
  return Math.atan2(Math.sin(a), Math.cos(a));
}

/**
 * First-person arms/hands, fully procedural (capsules + boxes, no model
 * files). Pattern A: the arm root is a child of the world camera (see
 * attachTo), so the hands inherit camera rotation, FOV and bob exactly —
 * one scene, one pass, no separate view rig. Sway is local: the arms
 * trail fast look movement by a clamped, damped rotation.
 *
 * Rig per arm: shoulder → elbow → wrist → palm/fingers/thumb, hanging
 * down -Y at bind pose. shoulder.rotation.x swings forward (+), .z
 * abducts outward (side-signed), elbow.rotation.x bends forward (+).
 * Poses are damped toward per-state targets (run swing on the shared
 * run phase, wall-side reach, slide trail-back, air spread).
 * Near a wall the whole rig shrinks and drops a little (damped) so the
 * hands do not clip through it.
 */
export class Viewmodel {
  private root = new THREE.Group();
  private arms: ArmRig[] = [];

  private phase = 0;
  private time = 0;
  private prevYaw = 0;
  private prevPitch = 0;
  private lagYaw = 0;
  private lagPitch = 0;
  private landDip = 0;
  private landDipVel = 0;
  /** 0 = normal size/height, 1 = wall-proximity shrink/drop. Damped. */
  private wallShrink = 0;

  constructor() {
    const sleeve = new THREE.MeshStandardMaterial({
      color: 0xd87838,
      map: makeClothTexture('#c8541a', '#8a3a10', '#f09050'),
      roughness: 0.88,
    });
    const sleeveDark = new THREE.MeshStandardMaterial({
      color: 0x8a3a14,
      roughness: 0.9,
    });
    const glove = new THREE.MeshStandardMaterial({
      color: 0x2c2f38,
      map: makeClothTexture('#23252c', '#101216', '#4a4e5c'),
      roughness: 0.48,
      metalness: 0.15,
    });
    const gloveTrim = new THREE.MeshStandardMaterial({
      color: 0x3d414e,
      roughness: 0.35,
      metalness: 0.45,
    });
    const skin = new THREE.MeshStandardMaterial({
      color: 0xc98d64,
      roughness: 0.65,
    });
    const band = new THREE.MeshStandardMaterial({
      color: 0xff8c3a,
      roughness: 0.4,
      emissive: 0xff6a1a,
      emissiveIntensity: 0.55,
      flatShading: true,
    });

    const buildArm = (side: 1 | -1): ArmRig => {
      const shoulder = new THREE.Group();
      shoulder.position.set(side * 0.27, -0.26, -0.42);

      const upper = new THREE.Mesh(
        new THREE.CapsuleGeometry(0.052, 0.13, 6, 14),
        sleeve,
      );
      upper.position.y = -0.09;
      shoulder.add(upper);
      // Shoulder pad + bicep strap (siluet lengan tidak lagi kapsul polos).
      const shoulderPad = new THREE.Mesh(new THREE.SphereGeometry(0.075, 14, 10), sleeveDark);
      shoulderPad.scale.set(1, 0.75, 1);
      shoulderPad.position.y = 0.015;
      shoulder.add(shoulderPad);
      const bicepStrap = new THREE.Mesh(new THREE.TorusGeometry(0.055, 0.013, 8, 18), sleeveDark);
      bicepStrap.rotation.x = Math.PI / 2;
      bicepStrap.position.y = -0.06;
      shoulder.add(bicepStrap);

      const elbow = new THREE.Group();
      elbow.position.y = -0.19;
      shoulder.add(elbow);
      const elbowPad = new THREE.Mesh(new THREE.SphereGeometry(0.052, 12, 10), gloveTrim);
      elbowPad.scale.set(0.95, 0.9, 0.95);
      elbowPad.position.set(0, -0.01, 0.025);
      elbow.add(elbowPad);

      const forearm = new THREE.Mesh(
        new THREE.CapsuleGeometry(0.042, 0.17, 6, 14),
        sleeve,
      );
      forearm.position.y = -0.1;
      elbow.add(forearm);
      const foreStrap = new THREE.Mesh(new THREE.TorusGeometry(0.045, 0.011, 8, 18), gloveTrim);
      foreStrap.rotation.x = Math.PI / 2;
      foreStrap.position.y = -0.13;
      elbow.add(foreStrap);

      const wristBand = new THREE.Mesh(
        new THREE.CylinderGeometry(0.043, 0.04, 0.035, 10),
        band,
      );
      wristBand.position.y = -0.2;
      elbow.add(wristBand);

      const wristSkin = new THREE.Mesh(
        new THREE.CylinderGeometry(0.034, 0.032, 0.05, 10),
        skin,
      );
      wristSkin.position.y = -0.235;
      elbow.add(wristSkin);

      const wrist = new THREE.Group();
      wrist.position.y = -0.26;
      elbow.add(wrist);

      const palm = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.1, 0.036), glove);
      palm.position.y = -0.05;
      wrist.add(palm);
      // Back-of-hand plate + knuckle strip (terbaca saat tangan menjangkau dinding).
      const backplate = new THREE.Mesh(new THREE.BoxGeometry(0.078, 0.085, 0.012), gloveTrim);
      backplate.position.set(0, -0.05, -0.023);
      wrist.add(backplate);
      const knuckle = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.022, 0.014), gloveTrim);
      knuckle.position.set(0, -0.095, -0.02);
      wrist.add(knuckle);

      // Empat jari, masing-masing dua ruas — curl digerakkan di update().
      const fingers: FingerRig[] = [];
      const fingerX = [-0.031, -0.0105, 0.0105, 0.031];
      const fingerFactor = [0.85, 1.0, 0.95, 0.75];
      for (let i = 0; i < 4; i++) {
        const base = new THREE.Group();
        base.position.set(fingerX[i], -0.1, 0);
        const proximal = new THREE.Mesh(new THREE.BoxGeometry(0.017, 0.045, 0.024), glove);
        proximal.position.y = -0.022;
        base.add(proximal);
        const tip = new THREE.Group();
        tip.position.y = -0.045;
        const distal = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.04, 0.022), glove);
        distal.position.y = -0.02;
        tip.add(distal);
        base.add(tip);
        wrist.add(base);
        fingers.push({ base, tip, factor: fingerFactor[i] });
      }

      // Ibu jari dua ruas.
      const thumbBase = new THREE.Group();
      thumbBase.position.set(-side * 0.048, -0.045, 0.012);
      thumbBase.rotation.z = side * 0.55;
      thumbBase.rotation.x = 0.35;
      const thumbSeg1 = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.05, 0.024), glove);
      thumbSeg1.position.y = -0.025;
      thumbBase.add(thumbSeg1);
      const thumbTip = new THREE.Group();
      thumbTip.position.y = -0.05;
      thumbTip.rotation.x = 0.3;
      const thumbSeg2 = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.04, 0.022), glove);
      thumbSeg2.position.y = -0.02;
      thumbTip.add(thumbSeg2);
      thumbBase.add(thumbTip);
      wrist.add(thumbBase);

      shoulder.traverse((o) => {
        if (o instanceof THREE.Mesh) o.frustumCulled = false;
      });
      return {
        side,
        shoulder,
        elbow,
        wrist,
        fingers,
        pose: { shX: 0.55, shZ: side * 0.18, elX: 0.85, wrX: 0.2, curl: 0.5 },
      };
    };

    this.arms = [buildArm(1), buildArm(-1)];
    for (const arm of this.arms) this.root.add(arm.shoulder);
    // Base scale from the old rig; update() re-derives it every frame
    // (base x wall-proximity shrink factor).
    this.root.scale.setScalar(1.15);
  }

  /**
   * Parent the arm rig to the world camera. Object3D allows one parent
   * only, so add() also detaches any previous parent. The camera itself
   * must be in the scene graph for the arms to be drawn.
   */
  attachTo(camera: THREE.Camera): void {
    camera.add(this.root);
  }

  setVisible(v: boolean): void {
    this.root.visible = v;
  }

  onLand(impact: number): void {
    this.landDipVel -= clamp(impact, 0, 1) * 1.1;
  }

  private poseTarget(arm: ArmRig, s: VmState, amt: number): Pose {
    const side = arm.side;
    const wallOnThisSide =
      (side === 1 && s.wallSide > 0.2) || (side === -1 && s.wallSide < -0.2);

    // Idle / breathe base.
    let t: Pose = {
      shX: 0.72,
      shZ: side * 0.18,
      elX: 1.0,
      wrX: 0.2,
      curl: 0.5 + Math.sin(this.time * 1.7) * 0.05 * (1 - amt),
    };
    if (amt > 0.02 && s.grounded) {
      const sw = Math.sin(s.runPhase + (side === 1 ? 0 : Math.PI));
      t = {
        shX: 0.55 + sw * 0.62 * amt,
        shZ: side * (0.18 + 0.1 * amt),
        elX: 0.95 + Math.max(0, -sw) * 0.5 * amt,
        wrX: 0.25,
        curl: 0.85,
      };
    }
    if (s.crouching) {
      t = { shX: 0.8, shZ: side * 0.3, elX: 0.8, wrX: 0.3, curl: 0.6 };
    }
    if (!s.grounded) {
      const fall = clamp(-s.velY / 10, 0, 1);
      t = {
        shX: 1.15 + fall * 0.35,
        shZ: side * (0.55 + fall * 0.35),
        elX: 0.45,
        wrX: 0.2,
        curl: 0.35,
      };
      if (s.doubleFlashT > 0.05) {
        t = { shX: 1.75, shZ: side * 0.7, elX: 0.15, wrX: 0.1, curl: 0.2 };
      }
    }
    if (s.wallRunning) {
      if (wallOnThisSide) {
        // Palm reaches flat to the wall.
        t = { shX: 1.35, shZ: side * 0.95, elX: 0.3, wrX: 0.5, curl: 0.08 };
      } else if (s.grounded) {
        t.shX = 0.55;
      } else {
        const sw = Math.sin(s.runPhase + (side === 1 ? 0 : Math.PI));
        t = {
          shX: 0.6 + sw * 0.4,
          shZ: side * 0.3,
          elX: 0.9,
          wrX: 0.25,
          curl: 0.7,
        };
      }
    }
    if (s.wallSliding) {
      if (wallOnThisSide) {
        t = { shX: 1.2, shZ: side * 0.85, elX: 0.6, wrX: 0.45, curl: 0.25 };
      }
    }
    if (s.sliding) {
      t = { shX: 0.75, shZ: side * 0.6, elX: 1.15, wrX: 0.3, curl: 0.6 };
    }
    return t;
  }

  update(dt: number, s: VmState): void {
    this.time += dt;
    if (s.grounded && s.speed > 0.5) this.phase = s.runPhase;
    const amt = s.grounded ? clamp((s.speed - 0.5) / 6.5, 0, 1) : 0;

    // Local look sway (arms trail fast turns). Deltas are wrapped to
    // [-PI, PI] first, so crossing the yaw seam never spikes the rig.
    if (dt > 0.0001) {
      const yawVel = wrapPi(s.yaw - this.prevYaw) / dt;
      const pitchVel = wrapPi(s.pitch - this.prevPitch) / dt;
      const targetYaw = clamp(-yawVel * 0.045, -0.06, 0.06);
      const targetPitch = clamp(pitchVel * 0.04, -0.06, 0.06);
      const k = 1 - Math.exp(-10 * dt);
      this.lagYaw += (targetYaw - this.lagYaw) * k;
      this.lagPitch += (targetPitch - this.lagPitch) * k;
    }
    this.prevYaw = s.yaw;
    this.prevPitch = s.pitch;
    this.root.rotation.y = this.lagYaw;
    this.root.rotation.x = -this.lagPitch;

    // Wall-proximity clip mitigation: while wall-running/sliding or a
    // wall is engaged on either side, shrink the rig to x0.82 of base
    // and drop it 0.03 (both damped, frame-rate independent).
    const wallNear =
      s.wallRunning || s.wallSliding || s.wallFront || Math.abs(s.wallSide) > 0.2;
    const kWall = 1 - Math.exp(-10 * dt);
    this.wallShrink += ((wallNear ? 1 : 0) - this.wallShrink) * kWall;
    this.root.scale.setScalar(1.15 * (1 + (0.82 - 1) * this.wallShrink));

    // Landing dip spring.
    const springAcc = -this.landDip * 110 - this.landDipVel * 11;
    this.landDipVel += springAcc * dt;
    this.landDip += this.landDipVel * dt;
    this.landDip = clamp(this.landDip, -0.02, 0.09);

    // Root bob / breathing.
    let bobY = 0;
    if (s.grounded && amt > 0.02) {
      bobY = -Math.abs(Math.sin(s.runPhase)) * 0.02 * amt;
      this.root.position.x = Math.sin(s.runPhase * 0.5) * 0.012 * amt;
    } else {
      bobY = Math.sin(this.time * 1.7) * 0.004 * (1 - amt);
      this.root.position.x *= 0.9;
    }
    if (s.sliding) bobY -= 0.03;
    this.root.position.y = bobY - this.landDip - 0.03 * this.wallShrink;

    // Pose blending per arm.
    const kPose = 1 - Math.exp(-16 * dt);
    for (const arm of this.arms) {
      const target = this.poseTarget(arm, s, amt);
      const p = arm.pose;
      p.shX += (target.shX - p.shX) * kPose;
      p.shZ += (target.shZ - p.shZ) * kPose;
      p.elX += (target.elX - p.elX) * kPose;
      p.wrX += (target.wrX - p.wrX) * kPose;
      p.curl += (target.curl - p.curl) * kPose;
      arm.shoulder.rotation.set(p.shX, 0, p.shZ);
      arm.elbow.rotation.x = p.elX;
      arm.wrist.rotation.x = p.wrX;
      for (const fg of arm.fingers) {
        fg.base.rotation.x = p.curl * fg.factor;
        fg.tip.rotation.x = p.curl * fg.factor * 0.7;
      }
    }
  }
}
