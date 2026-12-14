import { describe, expect, it } from 'vitest';
import { getStationDepartures, getTimetable } from '../data/timetable';
import { evaluateTripAtTime } from '../sim/TimetableEngine';
import { sampleAnalyticalElevation } from '../world/TerrainTileManager';

describe('real 2025/2026 railway timetables', () => {
  it('generates weekday and holiday schedules across all 6 routes', () => {
    const weekday = getTimetable('weekday');
    const holiday = getTimetable('holiday');

    expect(weekday.length).toBeGreaterThan(1000);
    expect(holiday.length).toBeGreaterThan(900);

    const routesWeekday = new Set(weekday.map((t) => t.routeId));
    expect(routesWeekday.size).toBe(6);
  });

  it('reflects Kobe Subway 43-min Seishin-Yamate and 17/16-min Kaigan Line travel times', () => {
    const weekday = getTimetable('weekday');
    const seishin = weekday.find(
      (t) =>
        t.routeId === 'subway_seishin' &&
        t.direction === 'outbound' &&
        t.stops[0].stationId === 'tanigami',
    )!;
    expect(Math.round((seishin.endSec - seishin.startSec) / 60)).toBe(43);

    const kaiganOut = weekday.find(
      (t) => t.routeId === 'subway_kaigan' && t.direction === 'outbound',
    )!;
    const kaiganIn = weekday.find(
      (t) => t.routeId === 'subway_kaigan' && t.direction === 'inbound',
    )!;
    expect(Math.round((kaiganOut.endSec - kaiganOut.startSec) / 60)).toBe(17);
    expect(Math.round((kaiganIn.endSec - kaiganIn.startSec) / 60)).toBe(16);
  });

  it('reflects Kaigan Line March 2026 15-min daytime headway and Hankyu 10-min daytime cycle', () => {
    const weekday = getTimetable('weekday');
    const kaiganNoon = weekday.filter(
      (t) =>
        t.routeId === 'subway_kaigan' &&
        t.direction === 'outbound' &&
        t.startSec >= 11 * 3600 &&
        t.startSec < 12 * 3600,
    );
    expect(kaiganNoon.length).toBe(4); // 15-minute intervals = 4 trains/hour

    const hankyuLtdNoon = weekday.filter(
      (t) =>
        t.routeId === 'hankyu_kobe' &&
        t.direction === 'outbound' &&
        t.trainType === '特急' &&
        t.startSec >= 11 * 3600 &&
        t.startSec < 12 * 3600,
    );
    expect(hankyuLtdNoon.length).toBe(6); // 10-minute cycle = 6 trains/hour
  });

  it('interpolates active trains smoothly without NaN at 08:00, 12:15, 18:10, and 20:30', () => {
    const weekday = getTimetable('weekday');
    for (const sec of [8 * 3600, 12 * 3600 + 15 * 60, 18 * 3600 + 10 * 60, 20 * 3600 + 30 * 60]) {
      let activeCount = 0;
      for (const trip of weekday) {
        const st = evaluateTripAtTime(trip, sec, sampleAnalyticalElevation);
        if (!st) continue;
        activeCount++;
        expect(Number.isFinite(st.pose.x)).toBe(true);
        expect(Number.isFinite(st.pose.y)).toBe(true);
        expect(Number.isFinite(st.pose.z)).toBe(true);
        expect(st.speedKmh).toBeGreaterThanOrEqual(0);
      }
      expect(activeCount).toBeGreaterThan(40);
    }
  });

  it('returns sorted upcoming departures at Kobe-Sannomiya and Subway Sannomiya', () => {
    const deps = getStationDepartures('weekday', 'kobe-sannomiya', 12 * 3600, 6);
    expect(deps.length).toBe(6);
    for (let i = 1; i < deps.length; i++) {
      expect(deps[i].departureSec).toBeGreaterThanOrEqual(deps[i - 1].departureSec);
    }

    const subDeps = getStationDepartures('weekday', 'subway-sannomiya', 12 * 3600, 6);
    expect(subDeps.length).toBe(6);
  });
});
