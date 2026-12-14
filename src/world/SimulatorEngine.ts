import * as THREE from 'three';
import { WorldAudioEngine } from '../audio/WorldAudioEngine';
import { LANDMARKS, STATIONS } from '../data/stations';
import { getTimetable, type ScheduleKind } from '../data/timetable';
import { TimetableEngine, type ActiveTrainState } from '../sim/TimetableEngine';
import { CameraController, type CameraMode, type RideViewSubMode } from './CameraController';
import { EnvironmentManager } from './EnvironmentManager';
import { PlayerController, type GaitMode, type PlayerSnapshot } from './PlayerController';
import { RailwayBuilder } from './RailwayBuilder';
import { TerrainTileManager, type MapLayerType } from './TerrainTileManager';
import { WorldSceneryManager } from './WorldSceneryManager';

export type GraphicsPreset = 'auto' | 'lite' | 'high';

export interface HudSnapshot {
  simTimeSec: number;
  timeScale: number;
  scheduleKind: ScheduleKind;
  cameraMode: CameraMode;
  rideSubMode: RideViewSubMode;
  player: PlayerSnapshot;
  boardedTrain: ActiveTrainState | null;
  activeTrains: ActiveTrainState[];
  xrayMode: boolean;
  sceneryVisible: boolean;
  mapLayer: MapLayerType;
  audioEnabled: boolean;
  graphicsPreset: GraphicsPreset;
}

function getDefaultJstTimeSec(): number {
  const now = new Date();
  const utcMs = now.getTime() + now.getTimezoneOffset() * 60000;
  const jst = new Date(utcMs + 9 * 3600000);
  const sec = jst.getHours() * 3600 + jst.getMinutes() * 60 + jst.getSeconds();
  // Outside active daytime/evening rail window, default to 12:15 so plenty of trains run immediately
  if (sec < 6 * 3600 || sec > 22 * 3600 + 30 * 60) {
    return 12 * 3600 + 15 * 60;
  }
  return sec;
}

/**
 * Top-level Three.js simulator engine managing the WebGL loop, terrain streaming,
 * real-timetable train fleet, open-world avatar, and HUD telemetry callbacks.
 */
export class SimulatorEngine {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private terrain: TerrainTileManager;
  private railways: RailwayBuilder;
  private scenery: WorldSceneryManager;
  private environment: EnvironmentManager;
  private timetable: TimetableEngine;
  private player: PlayerController;
  private cameraCtrl: CameraController;
  private audio: WorldAudioEngine;

  private simTimeSec = getDefaultJstTimeSec();
  private timeScale = 1;
  private graphicsPreset: GraphicsPreset = 'auto';
  private isMobileDevice: boolean;
  private allowMovement = true;

  private rafId = 0;
  private lastTimestamp = 0;
  private hudEmitAccum = 0;
  private onHudUpdate: (snap: HudSnapshot) => void;
  private resizeObserver: ResizeObserver;

  constructor(container: HTMLElement, onHudUpdate: (snap: HudSnapshot) => void) {
    this.container = container;
    this.onHudUpdate = onHudUpdate;
    this.isMobileDevice =
      window.innerWidth < 768 || window.matchMedia('(pointer: coarse)').matches;

    this.scene = new THREE.Scene();

    const width = Math.max(1, container.clientWidth);
    const height = Math.max(1, container.clientHeight);

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isMobileDevice,
      powerPreference: 'high-performance',
    });
    this.applyGraphicsPixelRatio();
    this.renderer.setSize(width, height);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    container.appendChild(this.renderer.domElement);
    this.renderer.domElement.classList.add('block', 'w-full', 'h-full', 'touch-none-canvas');

    this.environment = new EnvironmentManager(this.scene);
    this.terrain = new TerrainTileManager(this.isMobileDevice);
    this.scene.add(this.terrain.group);

    const sampleElev = (x: number, z: number) => this.terrain.sampleElevationAt(x, z);

    this.railways = new RailwayBuilder(sampleElev);
    this.scene.add(this.railways.group);

    this.scenery = new WorldSceneryManager(sampleElev, this.isMobileDevice);
    this.scene.add(this.scenery.group);

    this.timetable = new TimetableEngine(sampleElev);
    this.scene.add(this.timetable.group);

    this.audio = new WorldAudioEngine();
    this.player = new PlayerController(sampleElev, 'kobe-sannomiya', (running) => {
      this.audio.playFootstep(running);
    });
    this.scene.add(this.player.group);

    this.cameraCtrl = new CameraController(
      this.renderer.domElement,
      width / height,
      sampleElev,
    );

    // Pre-warm timetable cache
    getTimetable('weekday');

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(container);

    this.lastTimestamp = performance.now();
    this.loop(this.lastTimestamp);
  }

  private applyGraphicsPixelRatio(): void {
    const dpr = window.devicePixelRatio || 1;
    let cap = this.isMobileDevice ? 1.5 : 2.0;
    if (this.graphicsPreset === 'lite') cap = 1.0;
    if (this.graphicsPreset === 'high') cap = 2.0;
    this.renderer.setPixelRatio(Math.min(dpr, cap));
  }

  private handleResize(): void {
    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    this.cameraCtrl.camera.aspect = w / h;
    this.cameraCtrl.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }

  private loop = (now: number): void => {
    this.rafId = requestAnimationFrame(this.loop);

    const rawDt = (now - this.lastTimestamp) / 1000;
    this.lastTimestamp = now;
    const dt = Math.min(0.05, Math.max(0.001, rawDt));

    if (this.timeScale > 0) {
      this.simTimeSec = (this.simTimeSec + dt * this.timeScale) % 86400;
    }

    this.environment.update(this.simTimeSec);
    const nightFactor = this.environment.getNightFactor();
    this.scenery.update(dt, nightFactor);

    this.timetable.update(this.simTimeSec, 0.12 + nightFactor * 0.65);
    const activeTrains = this.timetable.getActiveTrains();

    const playerSnap = this.player.update(
      dt,
      this.cameraCtrl.getYaw(),
      activeTrains,
      this.allowMovement && this.cameraCtrl.getMode() !== 'aerial',
    );

    const boardedTrain = playerSnap.boardedTripId
      ? this.timetable.getTrainById(playerSnap.boardedTripId) ?? null
      : null;

    if (this.cameraCtrl.getMode() === 'ride' && !boardedTrain) {
      // Train ended its run -> returned safely to station platform in walk mode
      this.cameraCtrl.setMode('walk');
      this.player.setVisible(true);
    }

    this.cameraCtrl.update(dt, playerSnap, boardedTrain ?? undefined);
    this.audio.updateTrainRide(
      boardedTrain?.speedKmh ?? 0,
      boardedTrain?.distanceM ?? 0,
      Boolean(boardedTrain),
    );

    // Stream GSI tiles around active focus
    const focusX = boardedTrain
      ? boardedTrain.pose.x
      : this.cameraCtrl.getMode() === 'aerial'
        ? this.cameraCtrl.aerialControls.target.x
        : playerSnap.x;
    const focusZ = boardedTrain
      ? boardedTrain.pose.z
      : this.cameraCtrl.getMode() === 'aerial'
        ? this.cameraCtrl.aerialControls.target.z
        : playerSnap.z;
    const altM =
      this.cameraCtrl.getMode() === 'aerial' ? this.cameraCtrl.camera.position.y : 200;
    this.terrain.updateAround(focusX, focusZ, altM);

    this.renderer.render(this.scene, this.cameraCtrl.camera);

    this.hudEmitAccum += dt;
    if (this.hudEmitAccum >= 0.1) {
      this.hudEmitAccum = 0;
      this.emitHud(playerSnap, boardedTrain, activeTrains);
    }
  };

  private emitHud(
    player: PlayerSnapshot,
    boardedTrain: ActiveTrainState | null,
    activeTrains: ActiveTrainState[],
  ): void {
    this.onHudUpdate({
      simTimeSec: this.simTimeSec,
      timeScale: this.timeScale,
      scheduleKind: this.timetable.getScheduleKind(),
      cameraMode: this.cameraCtrl.getMode(),
      rideSubMode: this.cameraCtrl.getRideSubMode(),
      player,
      boardedTrain,
      activeTrains,
      xrayMode: this.terrain.getXrayMode(),
      sceneryVisible: this.scenery.getVisible(),
      mapLayer: this.terrain.getMapLayer(),
      audioEnabled: this.audio.isEnabled(),
      graphicsPreset: this.graphicsPreset,
    });
  }

  // ---- Public UI Control APIs ----

  setAllowMovement(allow: boolean): void {
    this.allowMovement = allow;
  }

  setVirtualJoystick(jx: number, jy: number): void {
    this.player.setVirtualJoystick(jx, jy);
  }

  triggerJump(): void {
    this.player.triggerJump();
  }

  setGait(gait: GaitMode): void {
    this.player.setGait(gait);
  }

  cycleGait(): GaitMode {
    return this.player.cycleGait();
  }

  setCameraMode(mode: CameraMode): void {
    const pos = this.player.getPosition();
    if (mode !== 'ride' && this.player.getBoardedTripId()) {
      this.alightTrain();
    }
    this.player.setVisible(mode === 'walk' || mode === 'aerial');
    this.cameraCtrl.setMode(mode, pos);
  }

  cycleExploreCameraMode(): CameraMode {
    const cur = this.cameraCtrl.getMode();
    if (cur === 'ride') {
      const subs: RideViewSubMode[] = ['cab', 'window', 'chase'];
      const next = subs[(subs.indexOf(this.cameraCtrl.getRideSubMode()) + 1) % subs.length];
      this.setRideSubMode(next);
      return 'ride';
    }
    const next: CameraMode = cur === 'walk' ? 'fpv' : cur === 'fpv' ? 'aerial' : 'walk';
    this.setCameraMode(next);
    return next;
  }

  setRideSubMode(sub: RideViewSubMode): void {
    const tripId = this.player.getBoardedTripId();
    const tr = tripId ? this.timetable.getTrainById(tripId) : undefined;
    this.cameraCtrl.setRideSubMode(sub, tr);
  }

  warpToStationStreet(stationId: string): void {
    this.player.warpToStationStreet(stationId);
    this.player.setVisible(true);
    if (this.cameraCtrl.getMode() === 'ride') {
      this.cameraCtrl.setMode('walk');
    } else if (this.cameraCtrl.getMode() === 'aerial') {
      const pos = this.player.getPosition();
      this.cameraCtrl.flyAerialTo(pos.x, pos.y, pos.z);
    }
  }

  warpToStationPlatform(stationId: string): void {
    this.player.warpToStationPlatform(stationId);
    this.player.setVisible(true);
    const st = STATIONS.find((s) => s.id === stationId);
    if (st?.structure === 'underground' && this.cameraCtrl.getMode() === 'aerial') {
      this.terrain.setXrayMode(true);
      this.railways.setXrayMode(true);
    }
    if (this.cameraCtrl.getMode() === 'ride' || this.cameraCtrl.getMode() === 'aerial') {
      this.cameraCtrl.setMode('walk');
    }
  }

  warpToWorldPoint(x: number, z: number): void {
    this.player.warpToWorldStreet(x, z);
    this.player.setVisible(true);
    if (this.cameraCtrl.getMode() === 'ride') {
      this.cameraCtrl.setMode('walk');
    } else if (this.cameraCtrl.getMode() === 'aerial') {
      const pos = this.player.getPosition();
      this.cameraCtrl.flyAerialTo(pos.x, pos.y, pos.z, 450, 320, 380);
    }
  }

  warpToLandmark(landmarkId: string): void {
    const lm = LANDMARKS.find((l) => l.id === landmarkId);
    if (!lm) return;
    this.player.warpToWorldStreet(lm.world.x, lm.world.z);
    this.player.setVisible(true);
    if (this.cameraCtrl.getMode() === 'ride') {
      this.cameraCtrl.setMode('walk');
    } else if (this.cameraCtrl.getMode() === 'aerial') {
      const y = this.terrain.sampleElevationAt(lm.world.x, lm.world.z);
      this.cameraCtrl.flyAerialTo(
        lm.world.x,
        y,
        lm.world.z,
        lm.cameraHeightM,
        lm.cameraOffsetX,
        lm.cameraOffsetZ,
      );
    }
  }

  boardTrain(tripId: string): void {
    const tr = this.timetable.getTrainById(tripId);
    if (!tr) return;
    this.player.boardTrain(tripId);
    this.player.setVisible(false);
    this.cameraCtrl.setMode('ride');
    this.cameraCtrl.setRideSubMode(this.cameraCtrl.getRideSubMode(), tr);
    this.audio.playBellChime();
  }

  alightTrain(): void {
    const tripId = this.player.getBoardedTripId();
    const tr = tripId ? this.timetable.getTrainById(tripId) : undefined;
    this.player.alightFromTrain(tr);
    this.player.setVisible(true);
    this.cameraCtrl.setMode('walk');
  }

  setSimTimeSec(sec: number): void {
    this.simTimeSec = ((sec % 86400) + 86400) % 86400;
  }

  setTimeToJstNow(): void {
    this.simTimeSec = getDefaultJstTimeSec();
  }

  setTimeScale(scale: number): void {
    this.timeScale = scale;
  }

  setScheduleKind(kind: ScheduleKind): void {
    this.timetable.setScheduleKind(kind);
  }

  setXrayMode(enabled: boolean): void {
    this.terrain.setXrayMode(enabled);
    this.railways.setXrayMode(enabled);
  }

  setSceneryVisible(visible: boolean): void {
    this.scenery.setVisible(visible);
  }

  setMapLayer(layer: MapLayerType): void {
    this.terrain.setMapLayer(layer);
  }

  setAudioEnabled(enabled: boolean): void {
    this.audio.setEnabled(enabled);
  }

  setGraphicsPreset(preset: GraphicsPreset): void {
    this.graphicsPreset = preset;
    this.applyGraphicsPixelRatio();
  }

  dispose(): void {
    cancelAnimationFrame(this.rafId);
    this.resizeObserver.disconnect();
    this.player.dispose();
    this.cameraCtrl.dispose();
    this.timetable.dispose();
    this.railways.dispose();
    this.scenery.dispose();
    this.terrain.dispose();
    this.audio.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
