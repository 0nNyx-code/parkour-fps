/**
 * viewmodel.ts — lengan first-person gaya "runner gauntlet": carbon gelap,
 * pelat rounded-box, garis emissive oranye, sarung tangan ramping. Purely
 * kosmetik; pose dianimasikan dengan damping yang sama seperti v1.
 */
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

export interface VmState {
  speed: number;
  grounded: boolean;
  velY: number;
  wallRunning: boolean;
  wallSliding: boolean;
  wallSide: number;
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

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function wrapPi(a: number): number {
  return Math.atan2(Math.sin(a), Math.cos(a));
}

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
  private wallShrink = 0;
  private baseScale = 0.98;

  constructor() {
    const carbon = new THREE.MeshStandardMaterial({
      color: 0x14161b, roughness: 0.42, metalness: 0.55,
    });
    const graphite = new THREE.MeshStandardMaterial({
      color: 0x2b303a, roughness: 0.36, metalness: 0.7,
    });
    const glove = new THREE.MeshStandardMaterial({
      color: 0x1d2027, roughness: 0.62, metalness: 0.25,
    });
    const trim = new THREE.MeshStandardMaterial({
      color: 0x9aa4b4, roughness: 0.3, metalness: 0.85,
    });
    const glow = new THREE.MeshStandardMaterial({
      color: 0xff5a1a, emissive: 0xff4a12, emissiveIntensity: 2.2,
      roughness: 0.4, metalness: 0.2,
    });
    const glowCyan = new THREE.MeshStandardMaterial({
      color: 0x35d8ff, emissive: 0x25c8ff, emissiveIntensity: 1.6,
      roughness: 0.4, metalness: 0.2,
    });

    const buildArm = (side: 1 | -1): ArmRig => {
      const shoulder = new THREE.Group();
      shoulder.position.set(side * 0.235, -0.34, -0.42);

      // --- upper arm (mostly out of frame) ---
      const upper = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.045, 0.2, 10), carbon);
      upper.position.y = -0.08;
      shoulder.add(upper);

      // --- elbow joint ---
      const elbow = new THREE.Group();
      elbow.position.y = -0.2;
      shoulder.add(elbow);
      const elbowCap = new THREE.Mesh(new THREE.SphereGeometry(0.048, 12, 10), graphite);
      elbow.add(elbowCap);

      // --- forearm: tapered sleeve + armor plates + glow seam ---
      const forearm = new THREE.Mesh(new THREE.CylinderGeometry(0.047, 0.036, 0.24, 12), carbon);
      forearm.position.y = -0.11;
      elbow.add(forearm);
      const plate = new THREE.Mesh(new RoundedBoxGeometry(0.072, 0.19, 0.05, 3, 0.014), graphite);
      plate.position.set(0, -0.1, 0.022);
      elbow.add(plate);
      const plateTrim = new THREE.Mesh(new RoundedBoxGeometry(0.03, 0.16, 0.02, 2, 0.008), trim);
      plateTrim.position.set(side * 0.033, -0.1, 0.02);
      elbow.add(plateTrim);
      const seam = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.15, 0.006), glow);
      seam.position.set(-side * 0.026, -0.1, 0.05);
      elbow.add(seam);
      // wrist computer (left arm only)
      if (side === -1) {
        const screen = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.035, 0.008), glowCyan);
        screen.position.set(0, -0.185, 0.04);
        elbow.add(screen);
        const bezel = new THREE.Mesh(new THREE.BoxGeometry(0.062, 0.047, 0.012), carbon);
        bezel.position.set(0, -0.185, 0.032);
        elbow.add(bezel);
      }

      // --- wrist ---
      const wrist = new THREE.Group();
      wrist.position.y = -0.245;
      elbow.add(wrist);
      const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.037, 0.034, 0.04, 10), trim);
      cuff.position.y = 0.005;
      wrist.add(cuff);

      // --- palm ---
      const palm = new THREE.Mesh(new RoundedBoxGeometry(0.082, 0.092, 0.038, 3, 0.012), glove);
      palm.position.y = -0.05;
      wrist.add(palm);
      const backplate = new THREE.Mesh(new RoundedBoxGeometry(0.07, 0.075, 0.014, 3, 0.005), graphite);
      backplate.position.set(0, -0.05, 0.024);
      wrist.add(backplate);
      const knuckle = new THREE.Mesh(new THREE.BoxGeometry(0.066, 0.008, 0.008), glow);
      knuckle.position.set(0, -0.088, 0.032);
      wrist.add(knuckle);

      // --- fingers (capsules) ---
      const fingers: FingerRig[] = [];
      const fingerX = [-0.03, -0.01, 0.01, 0.03];
      const fingerFactor = [0.85, 1.0, 0.95, 0.78];
      for (let i = 0; i < 4; i++) {
        const base = new THREE.Group();
        base.position.set(fingerX[i], -0.094, 0);
        const proximal = new THREE.Mesh(
          new THREE.CapsuleGeometry(0.0095, 0.028, 3, 8),
          glove,
        );
        proximal.position.y = -0.02;
        base.add(proximal);
        const tip = new THREE.Group();
        tip.position.y = -0.044;
        const distal = new THREE.Mesh(new THREE.CapsuleGeometry(0.0085, 0.024, 3, 8), glove);
        distal.position.y = -0.018;
        tip.add(distal);
        base.add(tip);
        wrist.add(base);
        fingers.push({ base, tip, factor: fingerFactor[i] });
      }

      // --- thumb ---
      const thumbBase = new THREE.Group();
      thumbBase.position.set(-side * 0.045, -0.04, 0.012);
      thumbBase.rotation.z = side * 0.55;
      thumbBase.rotation.x = 0.35;
      const thumbSeg1 = new THREE.Mesh(new THREE.CapsuleGeometry(0.011, 0.028, 3, 8), glove);
      thumbSeg1.position.y = -0.02;
      thumbBase.add(thumbSeg1);
      const thumbTip = new THREE.Group();
      thumbTip.position.y = -0.045;
      thumbTip.rotation.x = 0.3;
      const thumbSeg2 = new THREE.Mesh(new THREE.CapsuleGeometry(0.0095, 0.022, 3, 8), glove);
      thumbSeg2.position.y = -0.016;
      thumbTip.add(thumbSeg2);
      thumbBase.add(thumbTip);
      wrist.add(thumbBase);

      shoulder.traverse((o) => {
        if (o instanceof THREE.Mesh) {
          o.frustumCulled = false;
          o.castShadow = false;
          o.receiveShadow = false;
        }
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
    this.root.scale.setScalar(this.baseScale);
    this.root.renderOrder = 10;
  }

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

    let t: Pose = {
      shX: 0.68,
      shZ: side * 0.2,
      elX: 1.0,
      wrX: 0.2,
      curl: 0.55 + Math.sin(this.time * 1.7) * 0.05 * (1 - amt),
    };
    if (amt > 0.02 && s.grounded) {
      const sw = Math.sin(s.runPhase + (side === 1 ? 0 : Math.PI));
      t = {
        shX: 0.5 + sw * 0.6 * amt,
        shZ: side * (0.2 + 0.1 * amt),
        elX: 0.95 + Math.max(0, -sw) * 0.5 * amt,
        wrX: 0.25,
        curl: 0.85,
      };
    }
    if (s.crouching) {
      t = { shX: 0.78, shZ: side * 0.3, elX: 0.8, wrX: 0.3, curl: 0.6 };
    }
    if (!s.grounded) {
      const fall = clamp(-s.velY / 10, 0, 1);
      t = {
        shX: 1.1 + fall * 0.35,
        shZ: side * (0.55 + fall * 0.35),
        elX: 0.45,
        wrX: 0.2,
        curl: 0.35,
      };
      if (s.doubleFlashT > 0.05) {
        t = { shX: 1.7, shZ: side * 0.7, elX: 0.15, wrX: 0.1, curl: 0.2 };
      }
    }
    if (s.wallRunning) {
      if (wallOnThisSide) {
        t = { shX: 1.3, shZ: side * 0.95, elX: 0.3, wrX: 0.5, curl: 0.08 };
      } else if (s.grounded) {
        t.shX = 0.5;
      } else {
        const sw = Math.sin(s.runPhase + (side === 1 ? 0 : Math.PI));
        t = {
          shX: 0.58 + sw * 0.4,
          shZ: side * 0.3,
          elX: 0.9,
          wrX: 0.25,
          curl: 0.7,
        };
      }
    }
    if (s.wallSliding && wallOnThisSide) {
      t = { shX: 1.18, shZ: side * 0.85, elX: 0.6, wrX: 0.45, curl: 0.25 };
    }
    if (s.sliding) {
      t = { shX: 0.72, shZ: side * 0.6, elX: 1.15, wrX: 0.3, curl: 0.6 };
    }
    return t;
  }

  update(dt: number, s: VmState): void {
    this.time += dt;
    if (s.grounded && s.speed > 0.5) this.phase = s.runPhase;
    const amt = s.grounded ? clamp((s.speed - 0.5) / 6.5, 0, 1) : 0;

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

    const wallNear =
      s.wallRunning || s.wallSliding || s.wallFront || Math.abs(s.wallSide) > 0.2;
    const kWall = 1 - Math.exp(-10 * dt);
    this.wallShrink += ((wallNear ? 1 : 0) - this.wallShrink) * kWall;
    this.root.scale.setScalar(this.baseScale * (1 + (0.84 - 1) * this.wallShrink));

    const springAcc = -this.landDip * 110 - this.landDipVel * 11;
    this.landDipVel += springAcc * dt;
    this.landDip += this.landDipVel * dt;
    this.landDip = clamp(this.landDip, -0.02, 0.09);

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
