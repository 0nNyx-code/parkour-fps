/**
 * Legs.ts — visual kaki first-person (dua capsule) yang mengikuti langkah,
 * slide, wall-run, dan lompat; murni kosmetik tanpa collider.
 */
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

/** Canvas weave for the pants material, generated once (seeded). */
function makePantsTexture(): THREE.CanvasTexture {
  const size = 128;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#262a33';
  ctx.fillRect(0, 0, size, size);
  let s = 987654321;
  const rnd = () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
  for (let i = 0; i < 2400; i++) {
    ctx.fillStyle = rnd() > 0.5 ? '#171a20' : '#3a404c';
    ctx.globalAlpha = 0.06 + rnd() * 0.1;
    ctx.fillRect(rnd() * size, rnd() * size, 1 + rnd() * 2, 1);
  }
  ctx.globalAlpha = 0.07;
  ctx.strokeStyle = '#101216';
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
      color: 0x39404e,
      map: makePantsTexture(),
      roughness: 0.88,
    });
    const pantsDark = new THREE.MeshStandardMaterial({
      color: 0x1d2129,
      roughness: 0.9,
    });
    const shoe = new THREE.MeshStandardMaterial({
      color: 0xff6a1a,
      roughness: 0.45,
      metalness: 0.05,
    });
    const shoeDark = new THREE.MeshStandardMaterial({
      color: 0xb34a12,
      roughness: 0.55,
    });
    const sole = new THREE.MeshStandardMaterial({
      color: 0xe2d9c8,
      roughness: 0.65,
    });
    const lace = new THREE.MeshStandardMaterial({
      color: 0xf2ede2,
      roughness: 0.8,
    });
    const sockMat = new THREE.MeshStandardMaterial({
      color: 0xd8cfbc,
      roughness: 0.95,
    });
    const guardMat = new THREE.MeshStandardMaterial({
      color: 0x22262e,
      roughness: 0.38,
      metalness: 0.35,
    });

    const buildLeg = (side: 1 | -1): LegRig => {
      const hip = new THREE.Group();
      hip.position.set(side * 0.1, 0, 0);

      const thigh = new THREE.Mesh(
        new THREE.CapsuleGeometry(0.058, 0.3, 6, 14),
        pants,
      );
      thigh.position.y = -0.21;
      thigh.castShadow = true;
      hip.add(thigh);
      // Cargo pocket + flap di sisi luar paha.
      const pocket = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.11, 0.095), pantsDark);
      pocket.position.set(side * 0.056, -0.24, 0.005);
      pocket.castShadow = true;
      hip.add(pocket);
      const pocketFlap = new THREE.Mesh(new THREE.BoxGeometry(0.038, 0.04, 0.1), pantsDark);
      pocketFlap.position.set(side * 0.058, -0.175, 0.005);
      pocketFlap.castShadow = true;
      hip.add(pocketFlap);

      const knee = new THREE.Group();
      knee.position.y = -0.42;
      hip.add(knee);
      const kneePad = new THREE.Mesh(new THREE.SphereGeometry(0.055, 12, 10), guardMat);
      kneePad.scale.set(1, 1.15, 0.55);
      kneePad.position.set(0, -0.03, -0.05);
      kneePad.castShadow = true;
      knee.add(kneePad);

      const shin = new THREE.Mesh(
        new THREE.CapsuleGeometry(0.047, 0.3, 6, 14),
        pants,
      );
      shin.position.y = -0.2;
      shin.castShadow = true;
      knee.add(shin);
      const shinGuard = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.24, 0.025), guardMat);
      shinGuard.position.set(0, -0.2, -0.048);
      shinGuard.castShadow = true;
      knee.add(shinGuard);

      const ankle = new THREE.Group();
      ankle.position.y = -0.4;
      knee.add(ankle);

      // Kaos kaki di atas pergelangan.
      const sock = new THREE.Mesh(
        new THREE.CylinderGeometry(0.047, 0.05, 0.09, 12),
        sockMat,
      );
      sock.position.y = 0.045;
      sock.castShadow = true;
      ankle.add(sock);

      // Sepatu rakitan: heel + mid + toe miring + toe cap + tali + sole.
      const heelMesh = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.075, 0.11), shoe);
      heelMesh.position.set(0, -0.045, 0.045);
      heelMesh.castShadow = true;
      ankle.add(heelMesh);
      const midMesh = new THREE.Mesh(new THREE.BoxGeometry(0.092, 0.07, 0.1), shoe);
      midMesh.position.set(0, -0.05, -0.03);
      midMesh.castShadow = true;
      ankle.add(midMesh);
      const toeMesh = new THREE.Mesh(new THREE.BoxGeometry(0.088, 0.055, 0.1), shoe);
      toeMesh.position.set(0, -0.058, -0.115);
      toeMesh.rotation.x = -0.12;
      toeMesh.castShadow = true;
      ankle.add(toeMesh);
      const toeCap = new THREE.Mesh(new THREE.SphereGeometry(0.045, 12, 10), shoeDark);
      toeCap.scale.set(1, 0.62, 1);
      toeCap.position.set(0, -0.055, -0.16);
      toeCap.castShadow = true;
      ankle.add(toeCap);
      for (let i = 0; i < 3; i++) {
        const laceMesh = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.012, 0.02), lace);
        laceMesh.position.set(0, -0.01, -0.02 - i * 0.035);
        laceMesh.rotation.x = 0.3;
        laceMesh.castShadow = true;
        ankle.add(laceMesh);
      }
      const heelTab = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.04, 0.015), shoeDark);
      heelTab.position.set(0, -0.02, 0.105);
      heelTab.castShadow = true;
      ankle.add(heelTab);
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
