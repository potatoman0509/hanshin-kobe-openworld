import * as THREE from 'three';
import { getRoute, sampleRoutePose, type RouteId, type RoutePose, type TravelDirection } from '../data/routes';
import {
  getTimetable,
  type ScheduleKind,
  type ScheduledTrip,
  type TrainOperator,
} from '../data/timetable';
import {
  createTrainConsist,
  disposeTrainConsist,
  getTrainDimensions,
  type TrainConsistVisual,
} from './TrainMeshFactory';

export interface ActiveTrainState {
  tripId: string;
  routeId: RouteId;
  routeShortName: string;
  direction: TravelDirection;
  trainType: string;
  trainTypeColor: string;
  destinationName: string;
  operator: TrainOperator;
  carCount: number;
  distanceM: number;
  speedKmh: number;
  status: 'running' | 'stopped' | 'approaching';
  currentStationId: string;
  currentStationName: string;
  nextStationId: string;
  nextStationName: string;
  distanceToNextM: number;
  isUnderground: boolean;
  pose: RoutePose;
}

/**
 * Computes exact distance along the route and instantaneous speed for a scheduled trip at simTimeSec.
 */
export function evaluateTripAtTime(
  trip: ScheduledTrip,
  simTimeSec: number,
  sampleGroundY: (x: number, z: number) => number,
): ActiveTrainState | null {
  if (simTimeSec < trip.startSec - 10 || simTimeSec > trip.endSec + 10) {
    return null;
  }

  const route = getRoute(trip.routeId);
  const tClamped = Math.max(trip.startSec, Math.min(trip.endSec, simTimeSec));
  const stops = trip.stops;

  let distanceM = stops[0].distanceM;
  let speedKmh = 0;
  let status: ActiveTrainState['status'] = 'stopped';
  let currentStationId = stops[0].stationId;
  let currentStationName = stops[0].stationName;
  let nextStationId = stops[stops.length - 1].stationId;
  let nextStationName = stops[stops.length - 1].stationName;
  let distanceToNextM = 0;

  for (let i = 0; i < stops.length; i++) {
    const st = stops[i];

    if (tClamped >= st.arrivalSec && tClamped <= st.departureSec) {
      distanceM = st.distanceM;
      speedKmh = 0;
      status = 'stopped';
      currentStationId = st.stationId;
      currentStationName = st.stationName;
      const next = stops[Math.min(stops.length - 1, i + 1)];
      nextStationId = next.stationId;
      nextStationName = next.stationName;
      distanceToNextM = Math.abs(next.distanceM - st.distanceM);
      break;
    }

    if (i < stops.length - 1) {
      const next = stops[i + 1];
      if (tClamped > st.departureSec && tClamped < next.arrivalSec) {
        const dur = Math.max(1, next.arrivalSec - st.departureSec);
        const u = (tClamped - st.departureSec) / dur;

        // Smooth acceleration / cruise / deceleration curve using quintic smoothstep
        // s(u) = 10u^3 - 15u^4 + 6u^5 -> zero acceleration & velocity at both ends
        const u2 = u * u;
        const u3 = u2 * u;
        const s = 10 * u3 - 15 * u3 * u + 6 * u3 * u2;
        const dsDu = 30 * u2 - 60 * u3 + 30 * u3 * u;

        const segDist = next.distanceM - st.distanceM;
        distanceM = st.distanceM + segDist * s;
        const speedMs = Math.abs(segDist / dur) * dsDu;
        speedKmh = Math.min(route.maxSpeedKmh, speedMs * 3.6);

        currentStationId = st.stationId;
        currentStationName = st.stationName;
        nextStationId = next.stationId;
        nextStationName = next.stationName;
        distanceToNextM = Math.abs(next.distanceM - distanceM);
        status = distanceToNextM < 280 ? 'approaching' : 'running';
        break;
      }
    }
  }

  const pose = sampleRoutePose(route, distanceM, trip.direction, sampleGroundY);

  return {
    tripId: trip.tripId,
    routeId: trip.routeId,
    routeShortName: route.shortName,
    direction: trip.direction,
    trainType: trip.trainType,
    trainTypeColor: trip.trainTypeColor,
    destinationName: trip.destinationName,
    operator: trip.operator,
    carCount: trip.carCount,
    distanceM,
    speedKmh,
    status,
    currentStationId,
    currentStationName,
    nextStationId,
    nextStationName,
    distanceToNextM,
    isUnderground: pose.isUnderground,
    pose,
  };
}

/**
 * Manages real-timetable active train interpolation and pooled Three.js train consists.
 */
export class TimetableEngine {
  readonly group = new THREE.Group();
  private visuals = new Map<string, TrainConsistVisual>();
  private activeStates: ActiveTrainState[] = [];
  private activeById = new Map<string, ActiveTrainState>();
  private sampleGroundY: (x: number, z: number) => number;
  private scheduleKind: ScheduleKind = 'weekday';

  constructor(sampleGroundY: (x: number, z: number) => number) {
    this.sampleGroundY = sampleGroundY;
    this.group.name = 'TimetableTrains';
  }

  setScheduleKind(kind: ScheduleKind): void {
    if (this.scheduleKind !== kind) {
      this.scheduleKind = kind;
      this.clearVisuals();
    }
  }

  getScheduleKind(): ScheduleKind {
    return this.scheduleKind;
  }

  getActiveTrains(): ActiveTrainState[] {
    return this.activeStates;
  }

  getTrainById(tripId: string): ActiveTrainState | undefined {
    return this.activeById.get(tripId);
  }

  update(simTimeSec: number, windowEmissive = 0.2): void {
    const schedule = getTimetable(this.scheduleKind);
    const nextActive: ActiveTrainState[] = [];
    const nextMap = new Map<string, ActiveTrainState>();
    const activeIds = new Set<string>();

    for (const trip of schedule) {
      if (simTimeSec < trip.startSec - 10) break; // sorted by startSec
      if (simTimeSec > trip.endSec + 10) continue;

      const state = evaluateTripAtTime(trip, simTimeSec, this.sampleGroundY);
      if (!state) continue;

      nextActive.push(state);
      nextMap.set(state.tripId, state);
      activeIds.add(state.tripId);

      let visual = this.visuals.get(state.tripId);
      if (!visual) {
        visual = createTrainConsist(
          state.operator,
          state.carCount,
          state.trainType,
          state.destinationName,
          state.trainTypeColor,
        );
        this.visuals.set(state.tripId, visual);
        this.group.add(visual.group);
      }

      this.positionConsist(visual, state, windowEmissive);
    }

    // Remove finished trains
    for (const [tripId, visual] of this.visuals.entries()) {
      if (!activeIds.has(tripId)) {
        this.group.remove(visual.group);
        disposeTrainConsist(visual);
        this.visuals.delete(tripId);
      }
    }

    this.activeStates = nextActive;
    this.activeById = nextMap;
  }

  private positionConsist(
    visual: TrainConsistVisual,
    state: ActiveTrainState,
    windowEmissive: number,
  ): void {
    const route = getRoute(state.routeId);
    const dims = getTrainDimensions(state.operator);
    const pitch = dims.carLengthM + dims.carGapM;
    const sign = state.direction === 'outbound' ? -1 : 1;

    for (const wm of visual.windowMaterials) {
      wm.emissiveIntensity = state.isUnderground ? Math.max(0.45, windowEmissive) : windowEmissive;
    }

    for (let i = 0; i < visual.cars.length; i++) {
      const car = visual.cars[i];
      const carDist = Math.max(0, Math.min(route.totalLengthM, state.distanceM + sign * i * pitch));
      const carPose = sampleRoutePose(route, carDist, state.direction, this.sampleGroundY);

      car.position.set(carPose.x, carPose.y + 0.12, carPose.z);
      car.lookAt(
        carPose.x + carPose.forwardX * 10,
        carPose.y + 0.12 + carPose.gradeRatio * 10,
        carPose.z + carPose.forwardZ * 10,
      );
    }
  }

  private clearVisuals(): void {
    for (const visual of this.visuals.values()) {
      this.group.remove(visual.group);
      disposeTrainConsist(visual);
    }
    this.visuals.clear();
  }

  dispose(): void {
    this.clearVisuals();
  }
}
