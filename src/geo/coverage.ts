import { STATIONS, type StationDef } from '../data/stations';
import { worldDistance2D, type WorldBounds } from './projection';

export const COVERAGE_RADIUS_M = 5000;

function computeCorridorBounds(): WorldBounds {
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;

  for (const s of STATIONS) {
    if (s.world.x < minX) minX = s.world.x;
    if (s.world.x > maxX) maxX = s.world.x;
    if (s.world.z < minZ) minZ = s.world.z;
    if (s.world.z > maxZ) maxZ = s.world.z;
  }

  return {
    minX: minX - COVERAGE_RADIUS_M,
    maxX: maxX + COVERAGE_RADIUS_M,
    minZ: minZ - COVERAGE_RADIUS_M,
    maxZ: maxZ + COVERAGE_RADIUS_M,
  };
}

export const CORRIDOR_WORLD_BOUNDS: WorldBounds = computeCorridorBounds();

export function getNearestStation(x: number, z: number): {
  station: StationDef;
  distanceM: number;
} {
  let best = STATIONS[0];
  let bestDist = Infinity;

  for (const s of STATIONS) {
    const d = Math.hypot(x - s.world.x, z - s.world.z);
    if (d < bestDist) {
      bestDist = d;
      best = s;
    }
  }

  return { station: best, distanceM: bestDist };
}

export function isPointInCorridor(x: number, z: number, radiusM = COVERAGE_RADIUS_M): boolean {
  for (const s of STATIONS) {
    if (worldDistance2D({ x, z }, s.world) <= radiusM) {
      return true;
    }
  }
  return false;
}

export function isTileIntersectingCorridor(tile: WorldBounds): boolean {
  if (
    tile.maxX < CORRIDOR_WORLD_BOUNDS.minX ||
    tile.minX > CORRIDOR_WORLD_BOUNDS.maxX ||
    tile.maxZ < CORRIDOR_WORLD_BOUNDS.minZ ||
    tile.minZ > CORRIDOR_WORLD_BOUNDS.maxZ
  ) {
    return false;
  }

  const cx = (tile.minX + tile.maxX) * 0.5;
  const cz = (tile.minZ + tile.maxZ) * 0.5;
  const halfDiag = Math.hypot(tile.maxX - tile.minX, tile.maxZ - tile.minZ) * 0.5;
  return isPointInCorridor(cx, cz, COVERAGE_RADIUS_M + halfDiag);
}
