import { getRoute, type RouteId, type TravelDirection } from './routes';

export type ScheduleKind = 'weekday' | 'holiday';

export type TrainOperator =
  | 'hankyu'
  | 'hanshin'
  | 'sanyo'
  | 'shintetsu'
  | 'kobe_subway_6000'
  | 'kobe_subway_5000';

export interface TripStop {
  stationId: string;
  stationName: string;
  distanceM: number;
  arrivalSec: number;
  departureSec: number;
  dwellSec: number;
}

export interface ScheduledTrip {
  tripId: string;
  routeId: RouteId;
  direction: TravelDirection;
  trainType: string;
  trainTypeColor: string;
  destinationName: string;
  operator: TrainOperator;
  carCount: number;
  startSec: number;
  endSec: number;
  stops: TripStop[];
}

export interface StationDepartureItem {
  tripId: string;
  routeId: RouteId;
  routeShortName: string;
  trainType: string;
  trainTypeColor: string;
  destinationName: string;
  departureSec: number;
  minutesUntil: number;
  operator: TrainOperator;
}

function buildStopsFromOffsets(
  routeId: RouteId,
  stationOffsetsMin: Array<{ stationId: string; arrMin: number; depMin: number }>,
  baseDepSec: number,
): TripStop[] {
  const route = getRoute(routeId);
  const stopMap = new Map(route.stops.map((s) => [s.station.id, s]));

  return stationOffsetsMin.map((item) => {
    const rs = stopMap.get(item.stationId);
    if (!rs) {
      throw new Error(`Station ${item.stationId} missing from route ${routeId}`);
    }
    const arrivalSec = baseDepSec + Math.round(item.arrMin * 60);
    const departureSec = baseDepSec + Math.round(item.depMin * 60);
    return {
      stationId: item.stationId,
      stationName: rs.station.name,
      distanceM: rs.distanceM,
      arrivalSec,
      departureSec,
      dwellSec: Math.max(0, departureSec - arrivalSec),
    };
  });
}

function reverseStationPattern(
  pattern: Array<{ stationId: string; arrMin: number; depMin: number }>,
): Array<{ stationId: string; arrMin: number; depMin: number }> {
  const totalMin = pattern[pattern.length - 1].arrMin;
  return [...pattern].reverse().map((s, idx, arr) => {
    const revArr = Number((totalMin - s.depMin).toFixed(2));
    const revDep = idx === arr.length - 1 ? revArr : Number((totalMin - s.arrMin).toFixed(2));
    return {
      stationId: s.stationId,
      arrMin: revArr,
      depMin: Math.max(revArr, revDep),
    };
  });
}

function pushTrip(
  trips: ScheduledTrip[],
  opts: {
    tripId: string;
    routeId: RouteId;
    direction: TravelDirection;
    trainType: string;
    trainTypeColor: string;
    operator: TrainOperator;
    carCount: number;
    baseDepSec: number;
    pattern: Array<{ stationId: string; arrMin: number; depMin: number }>;
  },
): void {
  const stops = buildStopsFromOffsets(opts.routeId, opts.pattern, opts.baseDepSec);
  if (stops.length < 2) return;
  trips.push({
    tripId: opts.tripId,
    routeId: opts.routeId,
    direction: opts.direction,
    trainType: opts.trainType,
    trainTypeColor: opts.trainTypeColor,
    destinationName: stops[stops.length - 1].stationName,
    operator: opts.operator,
    carCount: opts.carCount,
    startSec: stops[0].departureSec,
    endSec: stops[stops.length - 1].arrivalSec,
    stops,
  });
}

// =============================================================================
// 1. 阪急神戸線 (2025年2月22日ダイヤ改正準拠)
// =============================================================================
const KOBE_LTD_EXP_OUT = [
  { stationId: 'osaka-umeda', arrMin: 0, depMin: 0 },
  { stationId: 'juso', arrMin: 3, depMin: 3.4 },
  { stationId: 'nishinomiya-kitaguchi', arrMin: 12.5, depMin: 13.5 },
  { stationId: 'shukugawa', arrMin: 16, depMin: 16.4 },
  { stationId: 'okamoto', arrMin: 20.5, depMin: 20.9 },
  { stationId: 'kobe-sannomiya', arrMin: 27, depMin: 28 },
  { stationId: 'hanakuma', arrMin: 30, depMin: 30.3 },
  { stationId: 'kosoku-kobe', arrMin: 32.5, depMin: 32.9 },
  { stationId: 'shinkaichi', arrMin: 35, depMin: 35 },
];

const KOBE_SEMI_LTD_OUT = [
  { stationId: 'osaka-umeda', arrMin: 0, depMin: 0 },
  { stationId: 'juso', arrMin: 3, depMin: 3.4 },
  { stationId: 'tsukaguchi', arrMin: 8, depMin: 8.4 },
  { stationId: 'nishinomiya-kitaguchi', arrMin: 13.5, depMin: 14.3 },
  { stationId: 'shukugawa', arrMin: 16.8, depMin: 17.2 },
  { stationId: 'okamoto', arrMin: 21.2, depMin: 21.6 },
  { stationId: 'rokko', arrMin: 24.5, depMin: 24.9 },
  { stationId: 'kobe-sannomiya', arrMin: 29, depMin: 30 },
  { stationId: 'hanakuma', arrMin: 32, depMin: 32.3 },
  { stationId: 'kosoku-kobe', arrMin: 34.5, depMin: 34.9 },
  { stationId: 'shinkaichi', arrMin: 37, depMin: 37 },
];

const KOBE_COMM_LTD_OUT = [
  { stationId: 'osaka-umeda', arrMin: 0, depMin: 0 },
  { stationId: 'juso', arrMin: 3, depMin: 3.4 },
  { stationId: 'tsukaguchi', arrMin: 8, depMin: 8.4 },
  { stationId: 'nishinomiya-kitaguchi', arrMin: 13.5, depMin: 14.3 },
  { stationId: 'shukugawa', arrMin: 16.8, depMin: 17.2 },
  { stationId: 'okamoto', arrMin: 21.5, depMin: 21.9 },
  { stationId: 'kobe-sannomiya', arrMin: 28, depMin: 29 },
  { stationId: 'hanakuma', arrMin: 31, depMin: 31.3 },
  { stationId: 'kosoku-kobe', arrMin: 33.5, depMin: 33.9 },
  { stationId: 'shinkaichi', arrMin: 36.5, depMin: 36.5 },
];

const KOBE_RAPID_IN = [
  { stationId: 'kobe-sannomiya', arrMin: 0, depMin: 0 },
  { stationId: 'kasuganomichi', arrMin: 2, depMin: 2.3 },
  { stationId: 'oji-koen', arrMin: 4, depMin: 4.3 },
  { stationId: 'rokko', arrMin: 6.5, depMin: 6.9 },
  { stationId: 'mikage', arrMin: 9, depMin: 9.3 },
  { stationId: 'okamoto', arrMin: 11.5, depMin: 11.9 },
  { stationId: 'ashiyagawa', arrMin: 14.5, depMin: 14.8 },
  { stationId: 'shukugawa', arrMin: 17.5, depMin: 17.9 },
  { stationId: 'nishinomiya-kitaguchi', arrMin: 20.5, depMin: 21.3 },
  { stationId: 'mukonoso', arrMin: 24.5, depMin: 24.9 },
  // 2025年2月改正: 快速は塚口通過
  { stationId: 'juso', arrMin: 33.5, depMin: 34 },
  { stationId: 'osaka-umeda', arrMin: 37.5, depMin: 37.5 },
];

const KOBE_COMM_EXP_OUT = [
  { stationId: 'osaka-umeda', arrMin: 0, depMin: 0 },
  { stationId: 'juso', arrMin: 3, depMin: 3.4 },
  { stationId: 'tsukaguchi', arrMin: 8, depMin: 8.4 },
  { stationId: 'mukonoso', arrMin: 11, depMin: 11.4 },
  { stationId: 'nishinomiya-kitaguchi', arrMin: 14.5, depMin: 15.3 },
  { stationId: 'shukugawa', arrMin: 18, depMin: 18.4 },
  { stationId: 'ashiyagawa', arrMin: 20.8, depMin: 21.1 },
  { stationId: 'okamoto', arrMin: 23.5, depMin: 23.9 },
  { stationId: 'mikage', arrMin: 26, depMin: 26.3 },
  { stationId: 'rokko', arrMin: 28.5, depMin: 28.9 },
  { stationId: 'oji-koen', arrMin: 31, depMin: 31.3 },
  { stationId: 'kasuganomichi', arrMin: 33, depMin: 33.3 },
  { stationId: 'kobe-sannomiya', arrMin: 36, depMin: 36 },
];

// 普通（大阪梅田〜神戸三宮: 西宮北口で特急接続のため約2分停車）
const KOBE_LOCAL_OUT = [
  { stationId: 'osaka-umeda', arrMin: 0, depMin: 0 },
  { stationId: 'nakatsu', arrMin: 2, depMin: 2.4 },
  { stationId: 'juso', arrMin: 4.5, depMin: 5.0 },
  { stationId: 'kanzakigawa', arrMin: 7.5, depMin: 7.9 },
  { stationId: 'sonoda', arrMin: 10.5, depMin: 11.0 },
  { stationId: 'tsukaguchi', arrMin: 14, depMin: 14.5 },
  { stationId: 'mukonoso', arrMin: 17, depMin: 17.4 },
  { stationId: 'nishinomiya-kitaguchi', arrMin: 20.5, depMin: 22.8 },
  { stationId: 'shukugawa', arrMin: 25.5, depMin: 26.0 },
  { stationId: 'ashiyagawa', arrMin: 28.5, depMin: 28.9 },
  { stationId: 'okamoto', arrMin: 31.5, depMin: 32.0 },
  { stationId: 'mikage', arrMin: 34.5, depMin: 34.9 },
  { stationId: 'rokko', arrMin: 37, depMin: 37.5 },
  { stationId: 'oji-koen', arrMin: 39.5, depMin: 39.9 },
  { stationId: 'kasuganomichi', arrMin: 41.8, depMin: 42.1 },
  { stationId: 'kobe-sannomiya', arrMin: 44.5, depMin: 44.5 },
];

// =============================================================================
// 2. 阪急宝塚線 (2025年2月22日ダイヤ改正準拠)
// =============================================================================
const TAKARAZUKA_EXP_OUT = [
  { stationId: 'osaka-umeda', arrMin: 0, depMin: 0 },
  { stationId: 'juso', arrMin: 3, depMin: 3.4 },
  { stationId: 'toyonaka', arrMin: 11.5, depMin: 12.1 },
  { stationId: 'hotarugaike', arrMin: 14, depMin: 14.4 },
  { stationId: 'ishibashi-handaimae', arrMin: 16.5, depMin: 17.0 },
  { stationId: 'ikeda', arrMin: 19.5, depMin: 19.9 },
  { stationId: 'kawanishi-noseguchi', arrMin: 22, depMin: 22.6 },
  { stationId: 'hibarigaoka-hanayashiki', arrMin: 24.5, depMin: 24.9 },
  { stationId: 'yamamoto', arrMin: 27, depMin: 27.4 },
  { stationId: 'nakayama-kannon', arrMin: 29.5, depMin: 29.9 },
  { stationId: 'mefu-jinja', arrMin: 31, depMin: 31.3 },
  { stationId: 'kiyoshikojin', arrMin: 32.5, depMin: 32.8 },
  { stationId: 'takarazuka', arrMin: 34.5, depMin: 34.5 },
];

// 2025年2月新設 通勤急行 (大阪梅田〜十三〜曽根・岡町〜宝塚)
const TAKARAZUKA_COMM_EXP_OUT = [
  { stationId: 'osaka-umeda', arrMin: 0, depMin: 0 },
  { stationId: 'juso', arrMin: 3, depMin: 3.4 },
  { stationId: 'sone', arrMin: 9.2, depMin: 9.6 },
  { stationId: 'okamachi', arrMin: 11.2, depMin: 11.6 },
  { stationId: 'toyonaka', arrMin: 13.5, depMin: 14.0 },
  { stationId: 'hotarugaike', arrMin: 16, depMin: 16.4 },
  { stationId: 'ishibashi-handaimae', arrMin: 18.5, depMin: 19.0 },
  { stationId: 'ikeda', arrMin: 21.5, depMin: 21.9 },
  { stationId: 'kawanishi-noseguchi', arrMin: 24, depMin: 24.5 },
  { stationId: 'hibarigaoka-hanayashiki', arrMin: 26.5, depMin: 26.9 },
  { stationId: 'yamamoto', arrMin: 29, depMin: 29.4 },
  { stationId: 'nakayama-kannon', arrMin: 31.5, depMin: 31.9 },
  { stationId: 'mefu-jinja', arrMin: 33, depMin: 33.3 },
  { stationId: 'kiyoshikojin', arrMin: 34.5, depMin: 34.8 },
  { stationId: 'takarazuka', arrMin: 36.5, depMin: 36.5 },
];

const TAKARAZUKA_NISSEI_EXP_OUT = [
  { stationId: 'osaka-umeda', arrMin: 0, depMin: 0 },
  { stationId: 'juso', arrMin: 3, depMin: 3.4 },
  { stationId: 'ishibashi-handaimae', arrMin: 14, depMin: 14.5 },
  { stationId: 'ikeda', arrMin: 17, depMin: 17.4 },
  { stationId: 'kawanishi-noseguchi', arrMin: 19.5, depMin: 19.5 },
];

const TAKARAZUKA_LOCAL_OUT = [
  { stationId: 'osaka-umeda', arrMin: 0, depMin: 0 },
  { stationId: 'nakatsu', arrMin: 2, depMin: 2.3 },
  { stationId: 'juso', arrMin: 4.5, depMin: 5.0 },
  { stationId: 'mikuni', arrMin: 7.5, depMin: 7.9 },
  { stationId: 'shonai', arrMin: 10, depMin: 10.4 },
  { stationId: 'hattori-tenjin', arrMin: 12.2, depMin: 12.6 },
  { stationId: 'sone', arrMin: 14.5, depMin: 14.9 },
  { stationId: 'okamachi', arrMin: 16.5, depMin: 16.9 },
  { stationId: 'toyonaka', arrMin: 18.5, depMin: 19.0 },
  { stationId: 'hotarugaike', arrMin: 21, depMin: 21.4 },
  { stationId: 'ishibashi-handaimae', arrMin: 23.5, depMin: 24.0 },
  { stationId: 'ikeda', arrMin: 26.5, depMin: 26.9 },
  { stationId: 'kawanishi-noseguchi', arrMin: 29, depMin: 29.5 },
  { stationId: 'hibarigaoka-hanayashiki', arrMin: 31.5, depMin: 31.5 },
];

// =============================================================================
// 3. 神戸高速線 阪神・山陽 & 神鉄
// =============================================================================
const HANSHIN_DIRECT_LTD_OUT = [
  { stationId: 'motomachi', arrMin: 0, depMin: 0 },
  { stationId: 'kosoku-kobe', arrMin: 2.5, depMin: 3.0 },
  { stationId: 'shinkaichi', arrMin: 4.5, depMin: 5.0 },
  { stationId: 'kosoku-nagata', arrMin: 7.5, depMin: 8.0 },
  { stationId: 'nishidai', arrMin: 9.5, depMin: 9.5 },
];

const HANSHIN_ALL_STOP_OUT = [
  { stationId: 'motomachi', arrMin: 0, depMin: 0 },
  { stationId: 'nishimotomachi', arrMin: 1.8, depMin: 2.2 },
  { stationId: 'kosoku-kobe', arrMin: 3.8, depMin: 4.3 },
  { stationId: 'shinkaichi', arrMin: 5.8, depMin: 6.3 },
  { stationId: 'daikai', arrMin: 8.0, depMin: 8.4 },
  { stationId: 'kosoku-nagata', arrMin: 10.2, depMin: 10.6 },
  { stationId: 'nishidai', arrMin: 12.2, depMin: 12.2 },
];

const SHINTETSU_OUT = [
  { stationId: 'shinkaichi', arrMin: 0, depMin: 0 },
  { stationId: 'minatogawa', arrMin: 2.0, depMin: 2.0 },
];

// =============================================================================
// 4. 神戸市営地下鉄 西神・山手線・北神線 (2025年3月15日改正 公式所要時分43分)
// =============================================================================
const SEISHIN_FULL_OUT = [
  { stationId: 'tanigami', arrMin: 0, depMin: 0 },
  { stationId: 'shin-kobe', arrMin: 8, depMin: 8.5 },
  { stationId: 'subway-sannomiya', arrMin: 10, depMin: 10.6 },
  { stationId: 'kenchomae', arrMin: 12, depMin: 12.4 },
  { stationId: 'okurayama', arrMin: 14, depMin: 14.4 },
  { stationId: 'minatogawa-koen', arrMin: 16, depMin: 16.4 },
  { stationId: 'kamisawa', arrMin: 18, depMin: 18.4 },
  { stationId: 'nagata-subway', arrMin: 20, depMin: 20.4 },
  { stationId: 'shin-nagata', arrMin: 23, depMin: 23.5 },
  { stationId: 'itayado', arrMin: 25, depMin: 25.5 },
  { stationId: 'myohoji', arrMin: 28, depMin: 28.4 },
  { stationId: 'myodani', arrMin: 31, depMin: 31.6 },
  { stationId: 'sogo-undokoen', arrMin: 34, depMin: 34.4 },
  { stationId: 'gakuentoshi', arrMin: 36, depMin: 36.4 },
  { stationId: 'ikawadani', arrMin: 38, depMin: 38.4 },
  { stationId: 'seishin-minami', arrMin: 40, depMin: 40.4 },
  { stationId: 'seishin-chuo', arrMin: 43, depMin: 43 },
];

const SEISHIN_MYODANI_SHORT_OUT = SEISHIN_FULL_OUT.slice(1, 12).map((s) => ({
  stationId: s.stationId,
  arrMin: s.arrMin - 8,
  depMin: s.stationId === 'myodani' ? s.arrMin - 8 : s.depMin - 8,
}));

// =============================================================================
// 5. 神戸市営地下鉄 海岸線 (2026年3月14日改正 公式所要時分: 往17分/復16分, 日中15分間隔)
// =============================================================================
const KAIGAN_OUT = [
  { stationId: 'sannomiya-hanadokeimae', arrMin: 0, depMin: 0 },
  { stationId: 'kyukyoryuchi-daimarumae', arrMin: 1, depMin: 1.4 },
  { stationId: 'minato-motomachi', arrMin: 3, depMin: 3.4 },
  { stationId: 'harborland', arrMin: 5, depMin: 5.4 },
  { stationId: 'chuo-ichibamae', arrMin: 7, depMin: 7.4 },
  { stationId: 'wadamisaki', arrMin: 9, depMin: 9.5 },
  { stationId: 'misaki-koen', arrMin: 11, depMin: 11.4 },
  { stationId: 'karumo', arrMin: 13, depMin: 13.4 },
  { stationId: 'komagabayashi', arrMin: 15, depMin: 15.4 },
  { stationId: 'shin-nagata', arrMin: 17, depMin: 17 },
];

const KAIGAN_IN = [
  { stationId: 'shin-nagata', arrMin: 0, depMin: 0 },
  { stationId: 'komagabayashi', arrMin: 1, depMin: 1.4 },
  { stationId: 'karumo', arrMin: 3, depMin: 3.4 },
  { stationId: 'misaki-koen', arrMin: 5, depMin: 5.4 },
  { stationId: 'wadamisaki', arrMin: 7, depMin: 7.5 },
  { stationId: 'chuo-ichibamae', arrMin: 9, depMin: 9.4 },
  { stationId: 'harborland', arrMin: 11, depMin: 11.4 },
  { stationId: 'minato-motomachi', arrMin: 13, depMin: 13.4 },
  { stationId: 'kyukyoryuchi-daimarumae', arrMin: 15, depMin: 15.3 },
  { stationId: 'sannomiya-hanadokeimae', arrMin: 16, depMin: 16 },
];

export function generateTimetable(kind: ScheduleKind): ScheduledTrip[] {
  const trips: ScheduledTrip[] = [];
  let seq = 1;
  const nextId = (prefix: string) => `${prefix}-${kind}-${seq++}`;

  const START_MIN = 5 * 60; // 05:00
  const END_MIN = 23 * 60 + 45; // 23:45

  // -------------------------------------------------------------------------
  // A. 阪急神戸線・神戸高速線 (05:00〜23:45)
  // -------------------------------------------------------------------------
  for (let m = START_MIN; m <= END_MIN; ) {
    const isMorningPeak = kind === 'weekday' && m >= 7 * 60 && m < 9 * 60 + 15;
    const isEveningPeak = kind === 'weekday' && m >= 17 * 60 && m < 20 * 60 + 30;
    const isNight = m >= 21 * 60 + 30 || m < 6 * 60;

    const headway = isMorningPeak ? 8 : isNight ? 15 : 10;

    if (isMorningPeak) {
      pushTrip(trips, {
        tripId: nextId('hk-kobe-out'),
        routeId: 'hankyu_kobe',
        direction: 'outbound',
        trainType: '通勤特急',
        trainTypeColor: '#B91C1C',
        operator: 'hankyu',
        carCount: 8,
        baseDepSec: m * 60,
        pattern: KOBE_COMM_LTD_OUT,
      });
      pushTrip(trips, {
        tripId: nextId('hk-kobe-in'),
        routeId: 'hankyu_kobe',
        direction: 'inbound',
        trainType: m % 16 === 0 ? '快速' : '通勤特急',
        trainTypeColor: m % 16 === 0 ? '#0369A1' : '#B91C1C',
        operator: 'hankyu',
        carCount: 8,
        baseDepSec: (m + 2) * 60,
        pattern: m % 16 === 0 ? KOBE_RAPID_IN : reverseStationPattern(KOBE_COMM_LTD_OUT),
      });
    } else if (isEveningPeak) {
      pushTrip(trips, {
        tripId: nextId('hk-kobe-out'),
        routeId: 'hankyu_kobe',
        direction: 'outbound',
        trainType: '準特急',
        trainTypeColor: '#D97706',
        operator: 'hankyu',
        carCount: 8,
        baseDepSec: m * 60,
        pattern: KOBE_SEMI_LTD_OUT,
      });
      pushTrip(trips, {
        tripId: nextId('hk-kobe-exp'),
        routeId: 'hankyu_kobe',
        direction: 'outbound',
        trainType: '通勤急行',
        trainTypeColor: '#EA580C',
        operator: 'hankyu',
        carCount: 8,
        baseDepSec: (m + 5) * 60,
        pattern: KOBE_COMM_EXP_OUT,
      });
      pushTrip(trips, {
        tripId: nextId('hk-kobe-in'),
        routeId: 'hankyu_kobe',
        direction: 'inbound',
        trainType: '準特急',
        trainTypeColor: '#D97706',
        operator: 'hankyu',
        carCount: 8,
        baseDepSec: (m + 3) * 60,
        pattern: reverseStationPattern(KOBE_SEMI_LTD_OUT),
      });
    } else {
      // 昼間・土休日: 特急 毎時6本 (10分間隔)
      pushTrip(trips, {
        tripId: nextId('hk-kobe-out'),
        routeId: 'hankyu_kobe',
        direction: 'outbound',
        trainType: '特急',
        trainTypeColor: '#DC2626',
        operator: 'hankyu',
        carCount: 8,
        baseDepSec: m * 60,
        pattern: KOBE_LTD_EXP_OUT,
      });
      pushTrip(trips, {
        tripId: nextId('hk-kobe-in'),
        routeId: 'hankyu_kobe',
        direction: 'inbound',
        trainType: '特急',
        trainTypeColor: '#DC2626',
        operator: 'hankyu',
        carCount: 8,
        baseDepSec: (m + 4) * 60,
        pattern: reverseStationPattern(KOBE_LTD_EXP_OUT),
      });
    }

    // 普通 (特急の直後 +1分発で西宮北口へ先行)
    pushTrip(trips, {
      tripId: nextId('hk-kobe-loc-out'),
      routeId: 'hankyu_kobe',
      direction: 'outbound',
      trainType: '普通',
      trainTypeColor: '#1E3A8A',
      operator: 'hankyu',
      carCount: 8,
      baseDepSec: (m + 1) * 60,
      pattern: KOBE_LOCAL_OUT,
    });
    pushTrip(trips, {
      tripId: nextId('hk-kobe-loc-in'),
      routeId: 'hankyu_kobe',
      direction: 'inbound',
      trainType: '普通',
      trainTypeColor: '#1E3A8A',
      operator: 'hankyu',
      carCount: 8,
      baseDepSec: (m + 2) * 60,
      pattern: reverseStationPattern(KOBE_LOCAL_OUT),
    });

    m += headway;
  }

  // -------------------------------------------------------------------------
  // B. 阪急宝塚本線 (05:00〜23:45)
  // -------------------------------------------------------------------------
  for (let m = START_MIN; m <= END_MIN; ) {
    const isMorningPeak = kind === 'weekday' && m >= 7 * 60 && m < 9 * 60 + 15;
    const isEveningPeak = kind === 'weekday' && m >= 17 * 60 && m < 20 * 60 + 30;
    const isNight = m >= 21 * 60 + 30 || m < 6 * 60;
    const headway = isMorningPeak ? 8 : isNight ? 15 : 10;

    if (isEveningPeak) {
      pushTrip(trips, {
        tripId: nextId('hk-tak-cexp-out'),
        routeId: 'hankyu_takarazuka',
        direction: 'outbound',
        trainType: '通勤急行',
        trainTypeColor: '#EA580C',
        operator: 'hankyu',
        carCount: 8,
        baseDepSec: m * 60,
        pattern: TAKARAZUKA_COMM_EXP_OUT,
      });
      pushTrip(trips, {
        tripId: nextId('hk-tak-exp-in'),
        routeId: 'hankyu_takarazuka',
        direction: 'inbound',
        trainType: '急行',
        trainTypeColor: '#EA580C',
        operator: 'hankyu',
        carCount: 8,
        baseDepSec: (m + 3) * 60,
        pattern: reverseStationPattern(TAKARAZUKA_EXP_OUT),
      });
      if (m % 20 === 0) {
        pushTrip(trips, {
          tripId: nextId('hk-tak-nissei'),
          routeId: 'hankyu_takarazuka',
          direction: 'outbound',
          trainType: '特急日生EXP',
          trainTypeColor: '#DC2626',
          operator: 'hankyu',
          carCount: 8,
          baseDepSec: (m + 5) * 60,
          pattern: TAKARAZUKA_NISSEI_EXP_OUT,
        });
      }
    } else {
      pushTrip(trips, {
        tripId: nextId('hk-tak-exp-out'),
        routeId: 'hankyu_takarazuka',
        direction: 'outbound',
        trainType: '急行',
        trainTypeColor: '#EA580C',
        operator: 'hankyu',
        carCount: 8,
        baseDepSec: m * 60,
        pattern: TAKARAZUKA_EXP_OUT,
      });
      pushTrip(trips, {
        tripId: nextId('hk-tak-exp-in'),
        routeId: 'hankyu_takarazuka',
        direction: 'inbound',
        trainType: '急行',
        trainTypeColor: '#EA580C',
        operator: 'hankyu',
        carCount: 8,
        baseDepSec: (m + 2) * 60,
        pattern: reverseStationPattern(TAKARAZUKA_EXP_OUT),
      });
      if (isMorningPeak && m % 16 === 0) {
        pushTrip(trips, {
          tripId: nextId('hk-tak-nissei-in'),
          routeId: 'hankyu_takarazuka',
          direction: 'inbound',
          trainType: '特急日生EXP',
          trainTypeColor: '#DC2626',
          operator: 'hankyu',
          carCount: 8,
          baseDepSec: (m + 4) * 60,
          pattern: reverseStationPattern(TAKARAZUKA_NISSEI_EXP_OUT),
        });
      }
    }

    pushTrip(trips, {
      tripId: nextId('hk-tak-loc-out'),
      routeId: 'hankyu_takarazuka',
      direction: 'outbound',
      trainType: '普通',
      trainTypeColor: '#1E3A8A',
      operator: 'hankyu',
      carCount: 8,
      baseDepSec: (m + 2) * 60,
      pattern: TAKARAZUKA_LOCAL_OUT,
    });
    pushTrip(trips, {
      tripId: nextId('hk-tak-loc-in'),
      routeId: 'hankyu_takarazuka',
      direction: 'inbound',
      trainType: '普通',
      trainTypeColor: '#1E3A8A',
      operator: 'hankyu',
      carCount: 8,
      baseDepSec: (m + 5) * 60,
      pattern: reverseStationPattern(TAKARAZUKA_LOCAL_OUT),
    });

    m += headway;
  }

  // -------------------------------------------------------------------------
  // C. 神戸高速線 東西線 阪神・山陽系統 (05:15〜23:45)
  // -------------------------------------------------------------------------
  let hsToggle = 0;
  for (let m = START_MIN + 15; m <= END_MIN; m += 15) {
    const op: TrainOperator = hsToggle % 2 === 0 ? 'hanshin' : 'sanyo';
    hsToggle++;

    pushTrip(trips, {
      tripId: nextId('hs-dir-out'),
      routeId: 'kobe_kosoku_hanshin',
      direction: 'outbound',
      trainType: '直通特急',
      trainTypeColor: '#DC2626',
      operator: op,
      carCount: 6,
      baseDepSec: m * 60,
      pattern: HANSHIN_DIRECT_LTD_OUT,
    });
    pushTrip(trips, {
      tripId: nextId('hs-dir-in'),
      routeId: 'kobe_kosoku_hanshin',
      direction: 'inbound',
      trainType: '直通特急',
      trainTypeColor: '#DC2626',
      operator: op,
      carCount: 6,
      baseDepSec: (m + 3) * 60,
      pattern: reverseStationPattern(HANSHIN_DIRECT_LTD_OUT),
    });
    pushTrip(trips, {
      tripId: nextId('hs-exp-out'),
      routeId: 'kobe_kosoku_hanshin',
      direction: 'outbound',
      trainType: '阪神特急',
      trainTypeColor: '#EA580C',
      operator: 'hanshin',
      carCount: 6,
      baseDepSec: (m + 7) * 60,
      pattern: HANSHIN_ALL_STOP_OUT,
    });
    pushTrip(trips, {
      tripId: nextId('hs-loc-in'),
      routeId: 'kobe_kosoku_hanshin',
      direction: 'inbound',
      trainType: '普通',
      trainTypeColor: '#0284C7',
      operator: 'sanyo',
      carCount: 4,
      baseDepSec: (m + 10) * 60,
      pattern: reverseStationPattern(HANSHIN_ALL_STOP_OUT),
    });
  }

  // -------------------------------------------------------------------------
  // D. 神戸高速線 南北線 神鉄系統 (新開地〜湊川)
  // -------------------------------------------------------------------------
  for (let m = START_MIN + 10; m <= END_MIN; ) {
    const isPeak = kind === 'weekday' && ((m >= 7 * 60 && m < 9 * 60) || (m >= 17 * 60 && m < 20 * 60));
    const headway = isPeak ? 5 : m >= 21 * 60 + 30 ? 12 : 7.5;

    pushTrip(trips, {
      tripId: nextId('kb-out'),
      routeId: 'kobe_kosoku_shintetsu',
      direction: 'outbound',
      trainType: m % 15 === 0 ? '準急' : '普通',
      trainTypeColor: m % 15 === 0 ? '#007A33' : '#1E3A8A',
      operator: 'shintetsu',
      carCount: 4,
      baseDepSec: Math.round(m * 60),
      pattern: SHINTETSU_OUT,
    });
    pushTrip(trips, {
      tripId: nextId('kb-in'),
      routeId: 'kobe_kosoku_shintetsu',
      direction: 'inbound',
      trainType: '普通',
      trainTypeColor: '#1E3A8A',
      operator: 'shintetsu',
      carCount: 4,
      baseDepSec: Math.round((m + 2.5) * 60),
      pattern: reverseStationPattern(SHINTETSU_OUT),
    });

    m += headway;
  }

  // -------------------------------------------------------------------------
  // E. 神戸市営地下鉄 西神・山手線・北神線 (2025年3月15日改正)
  // -------------------------------------------------------------------------
  for (let m = START_MIN + 20; m <= END_MIN - 20; ) {
    const isMorningPeak = kind === 'weekday' && m >= 7 * 60 && m < 9 * 60;
    const isEveningPeak = kind === 'weekday' && m >= 17 * 60 + 30 && m < 20 * 60;
    const isNight = m >= 21 * 60 + 30 || m < 6 * 60;
    const headway = isMorningPeak ? 4 : isEveningPeak ? 5 : isNight ? 11 : 7.5;

    const isShortTurn = isMorningPeak && seq % 3 === 0;
    const patOut = isShortTurn ? SEISHIN_MYODANI_SHORT_OUT : SEISHIN_FULL_OUT;

    pushTrip(trips, {
      tripId: nextId('sub-s-out'),
      routeId: 'subway_seishin',
      direction: 'outbound',
      trainType: '普通',
      trainTypeColor: '#009944',
      operator: 'kobe_subway_6000',
      carCount: 6,
      baseDepSec: Math.round(m * 60),
      pattern: patOut,
    });

    pushTrip(trips, {
      tripId: nextId('sub-s-in'),
      routeId: 'subway_seishin',
      direction: 'inbound',
      trainType: '普通',
      trainTypeColor: '#009944',
      operator: 'kobe_subway_6000',
      carCount: 6,
      baseDepSec: Math.round((m + 2) * 60),
      pattern: reverseStationPattern(patOut),
    });

    m += headway;
  }

  // -------------------------------------------------------------------------
  // F. 神戸市営地下鉄 海岸線 (2026年3月14日改正: 日中・土休日は15分間隔！)
  // -------------------------------------------------------------------------
  for (let m = START_MIN + 35; m <= END_MIN; ) {
    const isMorningPeak = kind === 'weekday' && m >= 7 * 60 + 8 && m <= 8 * 60 + 50;
    const isEveningPeak = kind === 'weekday' && m >= 17 * 60 && m < 19 * 60;
    const isEveningShoulder = kind === 'weekday' && ((m >= 16 * 60 && m < 17 * 60) || (m >= 19 * 60 && m < 21 * 60 + 30));

    // 2026年3月14日改正: 朝6分間隔 / 夕7.5分間隔 / 昼・土休日15分間隔
    const headway = isMorningPeak ? 6 : isEveningPeak ? 7.5 : isEveningShoulder ? 10 : 15;

    pushTrip(trips, {
      tripId: nextId('sub-k-out'),
      routeId: 'subway_kaigan',
      direction: 'outbound',
      trainType: '普通',
      trainTypeColor: '#0077C8',
      operator: 'kobe_subway_5000',
      carCount: 4,
      baseDepSec: Math.round(m * 60),
      pattern: KAIGAN_OUT,
    });
    pushTrip(trips, {
      tripId: nextId('sub-k-in'),
      routeId: 'subway_kaigan',
      direction: 'inbound',
      trainType: '普通',
      trainTypeColor: '#0077C8',
      operator: 'kobe_subway_5000',
      carCount: 4,
      baseDepSec: Math.round((m + 2) * 60),
      pattern: KAIGAN_IN,
    });

    m += headway;
  }

  return trips.sort((a, b) => a.startSec - b.startSec);
}

const CACHE: Partial<Record<ScheduleKind, ScheduledTrip[]>> = {};

export function getTimetable(kind: ScheduleKind): ScheduledTrip[] {
  if (!CACHE[kind]) {
    CACHE[kind] = generateTimetable(kind);
  }
  return CACHE[kind]!;
}

/** Query upcoming departures at a given station for the live station departure board (発車標). */
export function getStationDepartures(
  kind: ScheduleKind,
  stationId: string,
  simTimeSec: number,
  limit = 6,
): StationDepartureItem[] {
  const schedule = getTimetable(kind);
  const items: StationDepartureItem[] = [];

  for (const trip of schedule) {
    // Skip final terminal where train terminates
    for (let i = 0; i < trip.stops.length - 1; i++) {
      const stop = trip.stops[i];
      if (stop.stationId !== stationId) continue;
      if (stop.departureSec >= simTimeSec - 15 && stop.departureSec <= simTimeSec + 3600) {
        const route = getRoute(trip.routeId);
        items.push({
          tripId: trip.tripId,
          routeId: trip.routeId,
          routeShortName: route.shortName,
          trainType: trip.trainType,
          trainTypeColor: trip.trainTypeColor,
          destinationName: trip.destinationName,
          departureSec: stop.departureSec,
          minutesUntil: Math.max(0, Math.round((stop.departureSec - simTimeSec) / 60)),
          operator: trip.operator,
        });
      }
    }
  }

  items.sort((a, b) => a.departureSec - b.departureSec);
  return items.slice(0, limit);
}

export function formatClockHHMM(sec: number): string {
  const norm = ((Math.floor(sec) % 86400) + 86400) % 86400;
  const h = Math.floor(norm / 3600);
  const m = Math.floor((norm % 3600) / 60);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function formatClockHHMMSS(sec: number): string {
  const norm = ((Math.floor(sec) % 86400) + 86400) % 86400;
  const h = Math.floor(norm / 3600);
  const m = Math.floor((norm % 3600) / 60);
  const s = norm % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}
