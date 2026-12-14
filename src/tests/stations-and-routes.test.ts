import { describe, expect, it } from 'vitest';
import { RAILWAY_ROUTES, getRoute, sampleRoutePose } from '../data/routes';
import { LANDMARKS, STATIONS, type LineGroup } from '../data/stations';
import { sampleAnalyticalElevation } from '../world/TerrainTileManager';

describe('stations and 6 railway routes', () => {
  it('contains 67 unique stations covering all 5 line groups and 12 landmarks', () => {
    expect(STATIONS.length).toBe(67);
    expect(LANDMARKS.length).toBe(12);

    const ids = new Set(STATIONS.map((s) => s.id));
    expect(ids.size).toBe(67);

    const groups: LineGroup[] = [
      'takarazuka',
      'kobe',
      'kobe_kosoku',
      'subway_seishin',
      'subway_kaigan',
    ];
    for (const g of groups) {
      const count = STATIONS.filter((s) => s.lines.includes(g)).length;
      expect(count).toBeGreaterThanOrEqual(10);
    }
  });

  it('builds 6 valid routes with positive total lengths', () => {
    expect(RAILWAY_ROUTES.length).toBe(6);
    for (const r of RAILWAY_ROUTES) {
      expect(r.totalLengthM).toBeGreaterThan(300);
      expect(r.stops.length).toBeGreaterThanOrEqual(2);
    }
  });

  it('interpolates underground tunnel elevation linearly under Mt. Rokko (Hokushin Tunnel)', () => {
    const seishin = getRoute('subway_seishin');
    const tanigamiStop = seishin.stops.find((s) => s.station.id === 'tanigami')!;
    const shinKobeStop = seishin.stops.find((s) => s.station.id === 'shin-kobe')!;

    const midDist = (tanigamiStop.distanceM + shinKobeStop.distanceM) * 0.5;
    const midPose = sampleRoutePose(seishin, midDist, 'outbound', sampleAnalyticalElevation);
    const surfaceElev = sampleAnalyticalElevation(midPose.centerX, midPose.centerZ);

    // Midpoint under Mt. Rokko must stay well below surface mountain elevation!
    expect(midPose.isUnderground).toBe(true);
    expect(midPose.y).toBeLessThan(surfaceElev - 150);
    expect(midPose.y).toBeGreaterThan(-30);
    expect(midPose.y).toBeLessThan(260);
  });
});
