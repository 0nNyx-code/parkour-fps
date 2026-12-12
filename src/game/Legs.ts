import * as THREE from 'three';

export interface LegsState {
  feet: THREE.Vector3;
  yaw: number;
  pitch: number;
  speed: number;
  grounded: boolean;
  velY: number;
  wallRunning: boolean;
  wallSliding: boolean;
  /** >0 wall on the right, <0 wall on the left. */
  wallSide: number;
  sliding: boolean;
  crouching: boolean;
  runPhase: number;
}

interface LegPose {
  thX: number;
  thZ: number;
  knX: number;
  ftX: number;
  ftZ: number;
}

interface LegRig {
  side: 1 | -1;
  hip: THREE.Group;
  knee: THREE.Group;
  ankle: THREE.Group;
  pose: LegPose;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

/**
 * First-person legs/feet in the WORLD scene (not the viewmodel scene),
 * following the Mirror's Edge approach: the root follows player yaw with
 * pitch attenuated (x0.35, sign flipped so looking down brings the feet
 * forward into frame), so feet stay planted plausibly against the ground
 * or the wall regardless of where the camera looks.
 *
 * Rig per leg: hip → knee → ankle → shoe. Hanging -Y at bind pose.
 * thigh.rotation.x swings forward (+), hip.rotation.z abducts outward
 * (side-signed), knee.rotation.x bends the shin backward (-), foot
 * rotation.x positive = toes up, rotation.z rolls the sole sideways for
 * wall contact. Poses are damped FK targets per movement state — the
 * cheap robust subset of the shipped IK foot-planting technique.
 */
export class Legs {
  private root = new THREE.Group();
  private legs: LegRig[] = [];
  private hipDrop = 0.95;

  constructor(scene: THREE.Scene) {
    const pants = new THREE.MeshStandardMaterial({
      color: 0x262a33,
      roughness: 0.85,
      flatShading: true,
    });
    const shoe = new THREE.MeshStandardMaterial({
      color: 0xff6a1a,
      roughness: 0.5,
      flatShading: true,
    });
    const sole = new THREE.MeshStandardMaterial({
      color: 0xe8e8e8,
      roughness: 0.6,
      flatShading: true,
    });

    const buildLeg = (side: 1 | -1): LegRig => {
      const hip = new THREE.Group();
      hip.position.set(side * 0.1, 0, 0);

      const thigh = new THREE.Mesh(
        new THREE.CapsuleGeometry(0.055, 0.3, 4, 10),
        pants,
      );
      thigh.position.y = -0.21;
      thigh.castShadow = true;
      hip.add(thigh);

      const knee = new THREE.Group();
      knee.position.y = -0.42;
      hip.add(knee);

      const shin = new THREE.Mesh(
        new THREE.CapsuleGeometry(0.045, 0.3, 4, 10),
        pants,
      );
      shin.position.y = -0.2;
      shin.castShadow = true;
      knee.add(shin);

      const ankle = new THREE.Group();
      ankle.position.y = -0.4;
      knee.add(ankle);

      const shoeMesh = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.07, 0.25), shoe);
      shoeMesh.position.set(0, -0.04, -0.05);
      shoeMesh.castShadow = true;
      ankle.add(shoeMesh);
      const soleMesh = new THREE.Mesh(new THREE.BoxGeometry(0.095, 0.025, 0.26), sole);
      soleMesh.position.set(0, -0.085, -0.05);
      soleMesh.castShadow = true;
      ankle.add(soleMesh);

      return {
        side,
        hip,
        knee,
        ankle,
        pose: { thX: 0, thZ: side * 0.06, knX: -0.12, ftX: 0, ftZ: 0 },
      };
    };

    this.legs = [buildLeg(1), buildLeg(-1)];
    for (const leg of this.legs) this.root.add(leg.hip);
    this.root.rotation.order = 'YXZ';
    scene.add(this.root);
  }

  private poseTarget(leg: LegRig, s: LegsState, amt: number): LegPose {
    const side = leg.side;
    const wallOnThisSide =
      (side === 1 && s.wallSide > 0.2) || (side === -1 && s.wallSide < -0.2);
    const off = side === 1 ? 0 : Math.PI;

    // Idle stance.
    let t: LegPose = {
      thX: side * 0.12,
      thZ: side * 0.07,
      knX: -0.12,
      ftX: 0,
      ftZ: 0,
    };
    if (s.grounded && amt > 0.02) {
      const sw = Math.sin(s.runPhase + off);
      const bend = Math.max(0, Math.sin(s.runPhase + off - 0.9));
      t = {
        thX: sw * 0.85 * amt,
        thZ: side * 0.07,
        knX: -(0.2 + bend * 1.05 * amt),
        ftX: 0,
        ftZ: 0,
      };
    }
    if (s.crouching) {
      t = { thX: 0.95, thZ: side * 0.16, knX: -1.35, ftX: 0.4, ftZ: 0 };
    }
    if (!s.grounded) {
      // Airborne tuck, extending late in the fall to prepare landing.
      const lateFall = s.velY < -7;
      t = lateFall
        ? { thX: 0.3, thZ: side * 0.1, knX: -0.35, ftX: 0.1, ftZ: 0 }
        : { thX: 0.5, thZ: side * 0.14, knX: -1.6, ftX: -0.5, ftZ: 0 };
    }
    if (s.wallRunning) {
      if (wallOnThisSide) {
        // Sole flat on the wall, toe pointing along travel.
        t = { thX: 0.95, thZ: side * 0.95, knX: -0.45, ftX: 0, ftZ: side * 1.25 };
      } else {
        const sw = Math.sin(s.runPhase + off);
        t = {
          thX: sw * 0.6 * amt,
          thZ: side * 0.1,
          knX: -(0.2 + Math.max(0, -sw) * 0.8 * amt),
          ftX: 0,
          ftZ: 0,
        };
      }
    }
    if (s.wallSliding) {
      if (wallOnThisSide) {
        t = { thX: 0.55, thZ: side * 0.95, knX: -0.7, ftX: 0, ftZ: side * 1.25 };
      } else {
        // Trailing leg also plants on the wall, lower and staggered.
        t = { thX: -0.5, thZ: side * 0.15, knX: -1.0, ftX: 0, ftZ: side * 0.35 };
      }
    }
    if (s.sliding) {
      t = { thX: 1.5, thZ: side * 0.12, knX: -0.18, ftX: 0.55, ftZ: 0 };
    }

    // Keep soles flat on the ground during ordinary ground locomotion.
    if (s.grounded && !s.wallRunning && !s.wallSliding && !s.sliding) {
      t.ftX = -(t.thX + t.knX) * 0.9;
    }
    return t;
  }

  update(dt: number, s: LegsState): void {
    const amt = s.grounded ? clamp(s.speed / 7.2, 0, 1) : 0;
    const hipTarget = s.sliding ? 0.55 : s.crouching ? 0.66 : 0.95;
    this.hipDrop += (hipTarget - this.hipDrop) * Math.min(1, dt * 10);

    this.root.position.set(s.feet.x, s.feet.y + this.hipDrop, s.feet.z);
    this.root.rotation.set(-s.pitch * 0.35, s.yaw, 0);
    // Deep look-down: shift the rig back so knees never clip the camera.
    if (s.pitch < -0.85) {
      const back = clamp((-s.pitch - 0.85) * 0.5, 0, 0.22);
      this.root.position.x += Math.sin(s.yaw) * back;
      this.root.position.z += Math.cos(s.yaw) * back;
    }

    const k = 1 - Math.exp(-16 * dt);
    for (const leg of this.legs) {
      const target = this.poseTarget(leg, s, amt);
      const p = leg.pose;
      p.thX += (target.thX - p.thX) * k;
      p.thZ += (target.thZ - p.thZ) * k;
      p.knX += (target.knX - p.knX) * k;
      p.ftX += (target.ftX - p.ftX) * k;
      p.ftZ += (target.ftZ - p.ftZ) * k;
      leg.hip.rotation.set(p.thX, 0, p.thZ);
      leg.knee.rotation.x = p.knX;
      leg.ankle.rotation.set(p.ftX, 0, p.ftZ);
    }
  }
}
