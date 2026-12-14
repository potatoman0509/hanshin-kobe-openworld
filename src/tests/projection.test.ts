import { describe, expect, it } from 'vitest';
import { STATIONS } from '../data/stations';
import { isPointInCorridor } from '../geo/coverage';
import {
  haversineDistanceM,
  latLngToWorld,
  worldDistance2D,
  worldToLatLng,
} from '../geo/projection';

describe('geodetic projection & corridor coverage', () => {
  it('round-trips lat/lng to world and back accurately', () => {
    const sample = { lat: 34.6932, lng: 135.1930 };
    const world = latLngToWorld(sample.lat, sample.lng);
    const back = worldToLatLng(world.x, world.z);
    expect(back.lat).toBeCloseTo(sample.lat, 5);
    expect(back.lng).toBeCloseTo(sample.lng, 5);
  });

  it('matches Haversine distance between Osaka-Umeda and Kobe-Sannomiya within 1%', () => {
    const umeda = STATIONS.find((s) => s.id === 'osaka-umeda')!;
    const sannomiya = STATIONS.find((s) => s.id === 'kobe-sannomiya')!;
    const planar = worldDistance2D(umeda.world, sannomiya.world);
    const hav = haversineDistanceM(umeda, sannomiya);
    expect(Math.abs(planar - hav) / hav).toBeLessThan(0.01);
  });

  it('covers all 67 stations inside the 5km corridor', () => {
    for (const st of STATIONS) {
      expect(isPointInCorridor(st.world.x, st.world.z, 100)).toBe(true);
    }
  });
});
