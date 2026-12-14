import * as THREE from 'three';
import { getStation, type StationDef } from '../data/stations';
import { getNearestStation } from '../geo/coverage';
import type { ActiveTrainState } from '../sim/TimetableEngine';
import { RailwayBuilder } from './RailwayBuilder';

export type GaitMode = 'walk' | 'run' | 'dash';
export type PlayerLayer = 'street' | 'platform';

export const GAIT_SPEED_MS: Record<GaitMode, number> = {
  walk: 1.8,
  run: 5.5,
  dash: 15.0,
};

export interface PlayerSnapshot {
  x: number;
  y: number;
  z: number;
  yaw: number;
  speedMs: number;
  speedKmh: number;
  gait: GaitMode;
  layer: PlayerLayer;
  isGrounded: boolean;
  platformStationId: string | null;
  nearestStation: StationDef;
  nearestStationDistM: number;
  nearbyTrain: ActiveTrainState | null;
  boardedTripId: string | null;
}

export interface PlayerInputState {
  moveForward: number; // +1 forward, -1 backward
  moveRight: number; // +1 right, -1 left
  cameraYaw: number;
  jumpPressed: boolean;
  shiftHeld: boolean;
  gait: GaitMode;
}

/**
 * Pure physics step for avatar position, velocity, jump, and ground clamping.
 * Separated for deterministic Vitest unit testing.
 */
export function computeNextAvatarMotion(
  pos: { x: number; y: number; z: number; vy: number; yaw: number; isGrounded: boolean },
  input: PlayerInputState,
  groundY: number,
  dt: number,
): {
  x: number;
  y: number;
  z: number;
  vy: number;
  yaw: number;
  isGrounded: boolean;
  speedMs: number;
  effectiveGait: GaitMode;
} {
  const clampedDt = Math.min(0.05, Math.max(0.001, dt));
  const rawMag = Math.hypot(input.moveForward, input.moveRight);
  const effectiveGait: GaitMode =
    input.shiftHeld && input.gait === 'walk' ? 'run' : input.gait;
  const maxSpeed = GAIT_SPEED_MS[effectiveGait];

  let vx = 0;
  let vz = 0;
  let yaw = pos.yaw;
  let speedMs = 0;

  if (rawMag > 0.12) {
    const normMag = Math.min(1, rawMag);
    const nf = input.moveForward / rawMag;
    const nr = input.moveRight / rawMag;

    // Camera yaw = 0 looks toward -Z (North), +X is East
    const camFwdX = -Math.sin(input.cameraYaw);
    const camFwdZ = -Math.cos(input.cameraYaw);
    const camRightX = Math.cos(input.cameraYaw);
    const camRightZ = -Math.sin(input.cameraYaw);

    const dirX = camFwdX * nf + camRightX * nr;
    const dirZ = camFwdZ * nf + camRightZ * nr;
    const dirNorm = Math.hypot(dirX, dirZ) || 1;

    speedMs = maxSpeed * normMag;
    vx = (dirX / dirNorm) * speedMs;
    vz = (dirZ / dirNorm) * speedMs;
    yaw = Math.atan2(vx, vz);
  }

  let nextX = pos.x + vx * clampedDt;
  let nextZ = pos.z + vz * clampedDt;

  // Keep player within navigable corridor bounds (-32km..+32km, -18km..+18km)
  nextX = Math.max(-32000, Math.min(32000, nextX));
  nextZ = Math.max(-18000, Math.min(18000, nextZ));

  let nextVy = pos.vy;
  let nextY = pos.y;
  let isGrounded = pos.isGrounded;

  if (input.jumpPressed && isGrounded) {
    nextVy = 7.4;
    isGrounded = false;
  }

  nextVy -= 19.6 * clampedDt;
  nextY += nextVy * clampedDt;

  const minFloorY = Math.max(0.35, groundY);
  if (nextY <= minFloorY) {
    nextY = minFloorY;
    nextVy = 0;
    isGrounded = true;
  } else if (nextY - minFloorY < 0.08 && nextVy <= 0) {
    nextY = minFloorY;
    nextVy = 0;
    isGrounded = true;
  }

  return {
    x: nextX,
    y: nextY,
    z: nextZ,
    vy: nextVy,
    yaw,
    isGrounded,
    speedMs,
    effectiveGait,
  };
}

/**
 * Manages the 3D open-world explorer avatar (walking, running, dashing, jumping,
 * stepping onto elevated/underground station platforms, and boarding/alighting trains).
 */
export class PlayerController {
  readonly group = new THREE.Group();
  private bodyPivot = new THREE.Group();
  private leftArm: THREE.Mesh;
  private rightArm: THREE.Mesh;
  private leftLeg: THREE.Mesh;
  private rightLeg: THREE.Mesh;

  private x = 0;
  private y = 5;
  private z = 0;
  private vy = 0;
  private yaw = 0;
  private isGrounded = true;
  private speedMs = 0;
  private stridePhase = 0;

  private gait: GaitMode = 'run';
  private layer: PlayerLayer = 'street';
  private platformStationId: string | null = null;
  private platformY = 0;
  private boardedTripId: string | null = null;

  private keys = new Set<string>();
  private jumpQueued = false;
  private joystickX = 0; // -1..1
  private joystickY = 0; // -1..1 (up is negative in screen coords -> forward)
  private sampleGroundY: (x: number, z: number) => number;
  private onStepAudio?: (running: boolean) => void;

  private keyDownHandler: (e: KeyboardEvent) => void;
  private keyUpHandler: (e: KeyboardEvent) => void;

  constructor(
    sampleGroundY: (x: number, z: number) => number,
    initialStationId = 'kobe-sannomiya',
    onStepAudio?: (running: boolean) => void,
  ) {
    this.sampleGroundY = sampleGroundY;
    this.onStepAudio = onStepAudio;
    this.group.name = 'ExplorerAvatar';

    const { leftArm, rightArm, leftLeg, rightLeg } = this.buildAvatarMeshes();
    this.leftArm = leftArm;
    this.rightArm = rightArm;
    this.leftLeg = leftLeg;
    this.rightLeg = rightLeg;

    this.warpToStationStreet(initialStationId);

    this.keyDownHandler = (e) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
      this.keys.add(e.code);
      if (e.code === 'Space') {
        this.jumpQueued = true;
      }
    };
    this.keyUpHandler = (e) => {
      this.keys.delete(e.code);
    };
    window.addEventListener('keydown', this.keyDownHandler);
    window.addEventListener('keyup', this.keyUpHandler);
  }

  private buildAvatarMeshes() {
    const skinMat = new THREE.MeshStandardMaterial({ color: 0xf1c27d, roughness: 0.65 });
    const jacketMat = new THREE.MeshStandardMaterial({ color: 0x0044cc, roughness: 0.5 });
    const packMat = new THREE.MeshStandardMaterial({ color: 0x6b1d2f, roughness: 0.6 }); // Hankyu maroon backpack!
    const pantsMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.7 });
    const shoeMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.5 });

    // Ground shadow disc
    const shadow = new THREE.Mesh(
      new THREE.CircleGeometry(0.42, 16),
      new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.28 }),
    );
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = 0.04;
    this.group.add(shadow);

    // Legs
    const legGeo = new THREE.BoxGeometry(0.18, 0.72, 0.2);
    legGeo.translate(0, -0.36, 0);
    const leftLeg = new THREE.Mesh(legGeo, pantsMat);
    leftLeg.position.set(-0.13, 0.76, 0);
    const rightLeg = new THREE.Mesh(legGeo, pantsMat);
    rightLeg.position.set(0.13, 0.76, 0);

    const shoeGeo = new THREE.BoxGeometry(0.19, 0.12, 0.28);
    const lShoe = new THREE.Mesh(shoeGeo, shoeMat);
    lShoe.position.set(0, -0.7, 0.04);
    leftLeg.add(lShoe);
    const rShoe = new THREE.Mesh(shoeGeo, shoeMat);
    rShoe.position.set(0, -0.7, 0.04);
    rightLeg.add(rShoe);

    // Torso & Backpack
    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.64, 0.26), jacketMat);
    torso.position.y = 1.08;
    const pack = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.46, 0.16), packMat);
    pack.position.set(0, 1.08, -0.19);

    // Head
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.19, 14, 14), skinMat);
    head.position.y = 1.62;
    const cap = new THREE.Mesh(
      new THREE.CylinderGeometry(0.2, 0.2, 0.12, 14),
      new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.6 }),
    );
    cap.position.y = 1.74;

    // Arms
    const armGeo = new THREE.BoxGeometry(0.15, 0.56, 0.16);
    armGeo.translate(0, -0.26, 0);
    const leftArm = new THREE.Mesh(armGeo, jacketMat);
    leftArm.position.set(-0.33, 1.36, 0);
    const rightArm = new THREE.Mesh(armGeo, jacketMat);
    rightArm.position.set(0.33, 1.36, 0);

    this.bodyPivot.add(leftLeg, rightLeg, torso, pack, head, cap, leftArm, rightArm);
    this.group.add(this.bodyPivot);

    return { leftArm, rightArm, leftLeg, rightLeg };
  }

  setGait(gait: GaitMode): void {
    this.gait = gait;
  }

  getGait(): GaitMode {
    return this.gait;
  }

  cycleGait(): GaitMode {
    const order: GaitMode[] = ['walk', 'run', 'dash'];
    this.gait = order[(order.indexOf(this.gait) + 1) % order.length];
    return this.gait;
  }

  setVirtualJoystick(jx: number, jy: number): void {
    this.joystickX = Math.max(-1, Math.min(1, jx));
    this.joystickY = Math.max(-1, Math.min(1, jy));
  }

  triggerJump(): void {
    this.jumpQueued = true;
  }

  setVisible(v: boolean): void {
    this.group.visible = v;
  }

  warpToWorldStreet(x: number, z: number): void {
    this.boardedTripId = null;
    this.layer = 'street';
    this.platformStationId = null;
    this.x = x;
    this.z = z;
    this.vy = 0;
    this.isGrounded = true;
    this.y = Math.max(0.5, this.sampleGroundY(x, z));
    this.syncMesh();
  }

  warpToStationStreet(stationId: string): void {
    const st = getStation(stationId);
    // Offset 24m south-east from station axis onto street plaza
    this.warpToWorldStreet(st.world.x + 18, st.world.z + 24);
    this.yaw = Math.atan2(st.world.x - this.x, st.world.z - this.z);
    this.syncMesh();
  }

  warpToStationPlatform(stationId: string): void {
    const st = getStation(stationId);
    const pose = RailwayBuilder.getStationPlatformPose(st, this.sampleGroundY);
    this.boardedTripId = null;
    this.layer = 'platform';
    this.platformStationId = stationId;
    this.platformY = pose.y;
    this.x = pose.x;
    this.y = pose.y;
    this.z = pose.z;
    this.yaw = pose.yaw;
    this.vy = 0;
    this.isGrounded = true;
    this.syncMesh();
  }

  boardTrain(tripId: string): void {
    this.boardedTripId = tripId;
  }

  alightFromTrain(activeTrain?: ActiveTrainState): void {
    this.boardedTripId = null;
    if (activeTrain) {
      if (activeTrain.status === 'stopped') {
        this.warpToStationPlatform(activeTrain.currentStationId);
      } else {
        this.warpToWorldStreet(activeTrain.pose.centerX + 20, activeTrain.pose.centerZ + 20);
      }
    } else {
      const nearest = getNearestStation(this.x, this.z);
      this.warpToStationStreet(nearest.station.id);
    }
  }

  getBoardedTripId(): string | null {
    return this.boardedTripId;
  }

  getPosition(): THREE.Vector3 {
    return new THREE.Vector3(this.x, this.y, this.z);
  }

  update(
    dt: number,
    cameraYaw: number,
    activeTrains: ActiveTrainState[],
    allowMovement: boolean,
  ): PlayerSnapshot {
    if (this.boardedTripId) {
      const train = activeTrains.find((t) => t.tripId === this.boardedTripId);
      if (train) {
        this.x = train.pose.x;
        this.y = train.pose.y + 1.2;
        this.z = train.pose.z;
        this.yaw = Math.atan2(train.pose.forwardX, train.pose.forwardZ);
        this.speedMs = train.speedKmh / 3.6;
        this.syncMesh();
        return this.buildSnapshot(activeTrains);
      }
      // Trip finished at terminal -> auto-alight safely at final station platform!
      const nearest = getNearestStation(this.x, this.z);
      this.warpToStationPlatform(nearest.station.id);
    }

    let moveForward = 0;
    let moveRight = 0;

    if (allowMovement) {
      if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) moveForward += 1;
      if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) moveForward -= 1;
      if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) moveRight += 1;
      if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) moveRight -= 1;

      if (Math.hypot(this.joystickX, this.joystickY) > 0.12) {
        moveRight += this.joystickX;
        moveForward += -this.joystickY;
      }
    }

    const shiftHeld = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');

    // Determine effective ground level (street terrain vs active station platform)
    let groundY = this.sampleGroundY(this.x, this.z);
    if (this.layer === 'platform' && this.platformStationId) {
      const st = getStation(this.platformStationId);
      const distFromStation = Math.hypot(this.x - st.world.x, this.z - st.world.z);
      if (distFromStation > 105) {
        // Walked off platform boundary -> return to street layer
        this.layer = 'street';
        this.platformStationId = null;
      } else {
        groundY = this.platformY;
      }
    }

    const next = computeNextAvatarMotion(
      {
        x: this.x,
        y: this.y,
        z: this.z,
        vy: this.vy,
        yaw: this.yaw,
        isGrounded: this.isGrounded,
      },
      {
        moveForward,
        moveRight,
        cameraYaw,
        jumpPressed: this.jumpQueued && allowMovement,
        shiftHeld,
        gait: this.gait,
      },
      groundY,
      dt,
    );
    this.jumpQueued = false;

    this.x = next.x;
    this.y = next.y;
    this.z = next.z;
    this.vy = next.vy;
    this.yaw = next.yaw;
    this.isGrounded = next.isGrounded;
    this.speedMs = next.speedMs;

    this.animateLimbs(dt, next.speedMs, next.effectiveGait);
    this.syncMesh();

    return this.buildSnapshot(activeTrains);
  }

  private animateLimbs(dt: number, speedMs: number, gait: GaitMode): void {
    if (speedMs > 0.25 && this.isGrounded) {
      const prevSin = Math.sin(this.stridePhase);
      const freq = gait === 'walk' ? 6.5 : gait === 'run' ? 11.5 : 15.0;
      this.stridePhase += dt * freq;
      const curSin = Math.sin(this.stridePhase);

      if ((prevSin < 0 && curSin >= 0) || (prevSin > 0 && curSin <= 0)) {
        this.onStepAudio?.(gait !== 'walk');
      }

      const swing = gait === 'walk' ? 0.52 : 0.88;
      this.leftLeg.rotation.x = curSin * swing;
      this.rightLeg.rotation.x = -curSin * swing;
      this.leftArm.rotation.x = -curSin * swing * 0.85;
      this.rightArm.rotation.x = curSin * swing * 0.85;
      this.bodyPivot.position.y = Math.abs(Math.cos(this.stridePhase)) * (gait === 'walk' ? 0.04 : 0.09);
    } else {
      this.leftLeg.rotation.x *= 0.82;
      this.rightLeg.rotation.x *= 0.82;
      this.leftArm.rotation.x *= 0.82;
      this.rightArm.rotation.x *= 0.82;
      this.bodyPivot.position.y *= 0.82;
    }
  }

  private syncMesh(): void {
    this.group.position.set(this.x, this.y, this.z);
    this.bodyPivot.rotation.y = this.yaw;
  }

  private buildSnapshot(activeTrains: ActiveTrainState[]): PlayerSnapshot {
    const nearest = getNearestStation(this.x, this.z);
    let nearbyTrain: ActiveTrainState | null = null;
    let bestTrainScore = Infinity;

    for (const tr of activeTrains) {
      const planarDist = Math.hypot(tr.pose.x - this.x, tr.pose.z - this.z);
      const vertDist = Math.abs(tr.pose.y - this.y);
      const atSameStation =
        tr.status === 'stopped' && tr.currentStationId === nearest.station.id && nearest.distanceM < 130;

      if (atSameStation || (planarDist < 85 && vertDist < 24)) {
        const score = atSameStation ? 0 : planarDist;
        if (score < bestTrainScore) {
          bestTrainScore = score;
          nearbyTrain = tr;
        }
      }
    }

    return {
      x: this.x,
      y: this.y,
      z: this.z,
      yaw: this.yaw,
      speedMs: this.speedMs,
      speedKmh: this.speedMs * 3.6,
      gait: this.gait,
      layer: this.layer,
      isGrounded: this.isGrounded,
      platformStationId: this.platformStationId,
      nearestStation: nearest.station,
      nearestStationDistM: nearest.distanceM,
      nearbyTrain,
      boardedTripId: this.boardedTripId,
    };
  }

  dispose(): void {
    window.removeEventListener('keydown', this.keyDownHandler);
    window.removeEventListener('keyup', this.keyUpHandler);
    this.group.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.geometry.dispose();
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        mats.forEach((m) => m.dispose());
      }
    });
  }
}
