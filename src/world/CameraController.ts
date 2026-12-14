import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { ActiveTrainState } from '../sim/TimetableEngine';

export type CameraMode = 'walk' | 'fpv' | 'ride' | 'aerial';
export type RideViewSubMode = 'cab' | 'window' | 'chase';

/**
 * Unified 4-mode camera controller:
 * - 'walk': Smooth 3rd-person follow camera around explorer avatar with touch/mouse drag & pinch zoom
 * - 'fpv': 1st-person street-level view from avatar's eyes
 * - 'ride': Attached to a real-timetable train (前面展望 / 車窓 / 追尾外観)
 * - 'aerial': Wide-area OrbitControls surveying the entire Hanshin & Kobe network
 */
export class CameraController {
  readonly camera: THREE.PerspectiveCamera;
  readonly aerialControls: OrbitControls;
  private canvas: HTMLCanvasElement;

  private mode: CameraMode = 'walk';
  private rideSubMode: RideViewSubMode = 'cab';

  private yaw = 0.35; // radians; 0 = looking North (-Z)
  private pitch = 0.24; // radians; positive = looking down from behind
  private followDistance = 9.5;
  private headBobPhase = 0;

  private chasePos = new THREE.Vector3();
  private chaseLook = new THREE.Vector3();

  private activeLookPointerId: number | null = null;
  private lastPointerX = 0;
  private lastPointerY = 0;
  private pinchPointers = new Map<number, { x: number; y: number }>();
  private lastPinchDist = 0;
  private sampleGroundY: (x: number, z: number) => number;

  private onPointerDown: (e: PointerEvent) => void;
  private onPointerMove: (e: PointerEvent) => void;
  private onPointerUp: (e: PointerEvent) => void;
  private onWheel: (e: WheelEvent) => void;

  constructor(
    canvas: HTMLCanvasElement,
    aspect: number,
    sampleGroundY: (x: number, z: number) => number,
  ) {
    this.canvas = canvas;
    this.sampleGroundY = sampleGroundY;
    this.camera = new THREE.PerspectiveCamera(56, aspect, 0.35, 95000);

    this.aerialControls = new OrbitControls(this.camera, canvas);
    this.aerialControls.enableDamping = true;
    this.aerialControls.dampingFactor = 0.08;
    this.aerialControls.maxPolarAngle = Math.PI * 0.485;
    this.aerialControls.minDistance = 40;
    this.aerialControls.maxDistance = 48000;
    this.aerialControls.screenSpacePanning = false;
    this.aerialControls.enabled = false;

    this.onPointerDown = (e) => {
      if (this.mode === 'aerial') return;
      this.pinchPointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

      if (this.pinchPointers.size === 2) {
        const pts = Array.from(this.pinchPointers.values());
        this.lastPinchDist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
        this.activeLookPointerId = null;
        return;
      }

      if (this.activeLookPointerId === null) {
        this.activeLookPointerId = e.pointerId;
        this.lastPointerX = e.clientX;
        this.lastPointerY = e.clientY;
      }
    };

    this.onPointerMove = (e) => {
      if (this.mode === 'aerial') return;
      if (this.pinchPointers.has(e.pointerId)) {
        this.pinchPointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      }

      if (this.pinchPointers.size === 2 && this.mode === 'walk') {
        const pts = Array.from(this.pinchPointers.values());
        const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
        if (this.lastPinchDist > 0) {
          const delta = this.lastPinchDist - dist;
          this.followDistance = Math.max(4.0, Math.min(40.0, this.followDistance + delta * 0.05));
        }
        this.lastPinchDist = dist;
        return;
      }

      if (e.pointerId === this.activeLookPointerId) {
        const dx = e.clientX - this.lastPointerX;
        const dy = e.clientY - this.lastPointerY;
        this.lastPointerX = e.clientX;
        this.lastPointerY = e.clientY;

        this.yaw -= dx * 0.0055;
        const minPitch = this.mode === 'fpv' ? -0.65 : -0.15;
        const maxPitch = this.mode === 'fpv' ? 0.65 : 1.15;
        this.pitch = Math.max(minPitch, Math.min(maxPitch, this.pitch + dy * 0.0045));
      }
    };

    this.onPointerUp = (e) => {
      this.pinchPointers.delete(e.pointerId);
      if (this.pinchPointers.size < 2) {
        this.lastPinchDist = 0;
      }
      if (e.pointerId === this.activeLookPointerId) {
        this.activeLookPointerId = null;
      }
    };

    this.onWheel = (e) => {
      if (this.mode === 'walk') {
        this.followDistance = Math.max(4.0, Math.min(42.0, this.followDistance + e.deltaY * 0.012));
      }
    };

    canvas.addEventListener('pointerdown', this.onPointerDown);
    window.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerup', this.onPointerUp);
    window.addEventListener('pointercancel', this.onPointerUp);
    canvas.addEventListener('wheel', this.onWheel, { passive: true });
  }

  getMode(): CameraMode {
    return this.mode;
  }

  getRideSubMode(): RideViewSubMode {
    return this.rideSubMode;
  }

  getYaw(): number {
    return this.yaw;
  }

  setMode(mode: CameraMode, focus?: { x: number; y: number; z: number }): void {
    this.mode = mode;
    this.aerialControls.enabled = mode === 'aerial';
    if (mode === 'aerial' && focus) {
      this.aerialControls.target.set(focus.x, focus.y, focus.z);
      this.camera.position.set(focus.x + 360, focus.y + 420, focus.z + 480);
      this.aerialControls.update();
    }
    if (mode === 'fpv') {
      this.pitch = 0.02;
    } else if (mode === 'walk' && this.pitch < 0.05) {
      this.pitch = 0.24;
    }
  }

  setRideSubMode(sub: RideViewSubMode, train?: ActiveTrainState): void {
    this.rideSubMode = sub;
    if (sub === 'chase' && train) {
      this.chaseLook.set(train.pose.x, train.pose.y + 2, train.pose.z);
      this.chasePos.set(
        train.pose.x - train.pose.forwardX * 32 + train.pose.rightX * 16,
        train.pose.y + 14,
        train.pose.z - train.pose.forwardZ * 32 + train.pose.rightZ * 16,
      );
    }
  }

  flyAerialTo(
    x: number,
    y: number,
    z: number,
    heightM = 360,
    offsetX = 280,
    offsetZ = 340,
  ): void {
    this.mode = 'aerial';
    this.aerialControls.enabled = true;
    this.aerialControls.target.set(x, y, z);
    this.camera.position.set(x + offsetX, y + heightM, z + offsetZ);
    this.aerialControls.update();
  }

  update(
    dt: number,
    playerPos: { x: number; y: number; z: number; speedMs: number; isGrounded: boolean },
    boardedTrain?: ActiveTrainState,
  ): void {
    if (this.mode === 'aerial') {
      this.aerialControls.update();
      return;
    }

    if (this.mode === 'ride' && boardedTrain) {
      const p = boardedTrain.pose;
      if (this.rideSubMode === 'cab') {
        const eyeX = p.x + p.forwardX * 9.8;
        const eyeY = p.y + 3.0;
        const eyeZ = p.z + p.forwardZ * 9.8;
        this.camera.position.set(eyeX, eyeY, eyeZ);
        this.camera.lookAt(
          eyeX + p.forwardX * 180,
          eyeY + p.gradeRatio * 180 - 3.5,
          eyeZ + p.forwardZ * 180,
        );
      } else if (this.rideSubMode === 'window') {
        // Side passenger window view looking out over the scenery!
        const eyeX = p.x + p.rightX * 1.55 - p.forwardX * 4.0;
        const eyeY = p.y + 2.5;
        const eyeZ = p.z + p.rightZ * 1.55 - p.forwardZ * 4.0;
        this.camera.position.set(eyeX, eyeY, eyeZ);
        this.camera.lookAt(
          eyeX + (p.rightX * 0.85 + p.forwardX * 0.35) * 140,
          eyeY - 3.0,
          eyeZ + (p.rightZ * 0.85 + p.forwardZ * 0.35) * 140,
        );
      } else {
        const desiredPos = new THREE.Vector3(
          p.x - p.forwardX * 36 + p.rightX * 18,
          p.y + 14,
          p.z - p.forwardZ * 36 + p.rightZ * 18,
        );
        const desiredLook = new THREE.Vector3(
          p.x + p.forwardX * 12,
          p.y + 2.5,
          p.z + p.forwardZ * 12,
        );
        const lerpAlpha = Math.min(1, dt * 6);
        this.chasePos.lerp(desiredPos, lerpAlpha);
        this.chaseLook.lerp(desiredLook, lerpAlpha);
        this.camera.position.copy(this.chasePos);
        this.camera.lookAt(this.chaseLook);
      }
      return;
    }

    if (this.mode === 'fpv') {
      if (playerPos.speedMs > 0.3 && playerPos.isGrounded) {
        this.headBobPhase += dt * (playerPos.speedMs > 3.5 ? 11.5 : 7.0);
      }
      const bob = playerPos.speedMs > 0.3 ? Math.sin(this.headBobPhase * 2) * 0.045 : 0;
      const eyeY = playerPos.y + 1.65 + bob;
      this.camera.position.set(playerPos.x, eyeY, playerPos.z);
      const lookDist = 40;
      const lx = playerPos.x - Math.sin(this.yaw) * Math.cos(this.pitch) * lookDist;
      const ly = eyeY - Math.sin(this.pitch) * lookDist;
      const lz = playerPos.z - Math.cos(this.yaw) * Math.cos(this.pitch) * lookDist;
      this.camera.lookAt(lx, ly, lz);
      return;
    }

    // Default 'walk' 3rd-person follow camera
    const targetY = playerPos.y + 1.5;
    const horiz = Math.cos(this.pitch) * this.followDistance;
    const vert = Math.sin(this.pitch) * this.followDistance;

    const camX = playerPos.x + Math.sin(this.yaw) * horiz;
    const camZ = playerPos.z + Math.cos(this.yaw) * horiz;
    let camY = targetY + vert;

    // Prevent camera from sinking below terrain when walking on surface
    const groundAtCam = this.sampleGroundY(camX, camZ);
    if (playerPos.y >= groundAtCam - 1.5) {
      camY = Math.max(camY, groundAtCam + 1.1);
    }

    this.camera.position.set(camX, camY, camZ);
    this.camera.lookAt(playerPos.x, targetY, playerPos.z);
  }

  dispose(): void {
    this.canvas.removeEventListener('pointerdown', this.onPointerDown);
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerup', this.onPointerUp);
    window.removeEventListener('pointercancel', this.onPointerUp);
    this.canvas.removeEventListener('wheel', this.onWheel);
    this.aerialControls.dispose();
  }
}
