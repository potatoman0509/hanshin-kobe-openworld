import { latLngToWorld, worldDistance2D, type WorldPoint2D } from '../geo/projection';
import { getStation, type LineGroup, type StationDef } from './stations';

export type RouteId =
  | 'hankyu_takarazuka'
  | 'hankyu_kobe'
  | 'kobe_kosoku_hanshin'
  | 'kobe_kosoku_shintetsu'
  | 'subway_seishin'
  | 'subway_kaigan';

export type TrackSegmentType = 'surface' | 'elevated' | 'bridge' | 'underground';
export type TravelDirection = 'outbound' | 'inbound';

export interface RouteWaypoint {
  world: WorldPoint2D;
  distanceM: number;
  elevationOffsetM: number;
  segmentType: TrackSegmentType;
  speedLimitKmh: number;
  stationId?: string;
}

export interface RouteStationStop {
  station: StationDef;
  distanceM: number;
}

export interface RailwayRoute {
  id: RouteId;
  name: string;
  shortName: string;
  lineGroup: LineGroup;
  colorHex: string;
  maxSpeedKmh: number;
  totalLengthM: number;
  waypoints: RouteWaypoint[];
  stops: RouteStationStop[];
}

export interface RoutePose {
  x: number;
  y: number;
  z: number;
  centerX: number;
  centerZ: number;
  forwardX: number;
  forwardZ: number;
  rightX: number;
  rightZ: number;
  segmentType: TrackSegmentType;
  isUnderground: boolean;
  speedLimitKmh: number;
  gradeRatio: number;
}

interface RawNode {
  stationId?: string;
  lat?: number;
  lng?: number;
  elevationOffsetM: number;
  segmentType: TrackSegmentType;
  speedLimitKmh: number;
}

function buildRoute(
  id: RouteId,
  name: string,
  shortName: string,
  lineGroup: LineGroup,
  colorHex: string,
  maxSpeedKmh: number,
  rawNodes: RawNode[],
): RailwayRoute {
  const waypoints: RouteWaypoint[] = [];
  const stops: RouteStationStop[] = [];
  let cumDist = 0;

  for (let i = 0; i < rawNodes.length; i++) {
    const node = rawNodes[i];
    let world: WorldPoint2D;
    let station: StationDef | undefined;

    if (node.stationId) {
      station = getStation(node.stationId);
      world = station.world;
    } else if (node.lat !== undefined && node.lng !== undefined) {
      world = latLngToWorld(node.lat, node.lng);
    } else {
      throw new Error(`Route ${id} node ${i} missing stationId and lat/lng`);
    }

    if (i > 0) {
      cumDist += worldDistance2D(waypoints[i - 1].world, world);
    }

    waypoints.push({
      world,
      distanceM: cumDist,
      elevationOffsetM: node.elevationOffsetM,
      segmentType: node.segmentType,
      speedLimitKmh: node.speedLimitKmh,
      stationId: node.stationId,
    });

    if (station) {
      stops.push({ station, distanceM: cumDist });
    }
  }

  return {
    id,
    name,
    shortName,
    lineGroup,
    colorHex,
    maxSpeedKmh,
    totalLengthM: cumDist,
    waypoints,
    stops,
  };
}

export const RAILWAY_ROUTES: RailwayRoute[] = [
  // 1. 阪急宝塚本線 (大阪梅田 -> 宝塚)
  buildRoute(
    'hankyu_takarazuka',
    '阪急宝塚本線（大阪梅田〜宝塚）',
    '宝塚線',
    'takarazuka',
    '#E86A17',
    95,
    [
      { stationId: 'osaka-umeda', elevationOffsetM: 9.5, segmentType: 'elevated', speedLimitKmh: 55 },
      { stationId: 'nakatsu', elevationOffsetM: 7.5, segmentType: 'elevated', speedLimitKmh: 75 },
      { lat: 34.7148, lng: 135.4867, elevationOffsetM: 9.0, segmentType: 'bridge', speedLimitKmh: 85 },
      { stationId: 'juso', elevationOffsetM: 1.2, segmentType: 'surface', speedLimitKmh: 65 },
      { stationId: 'mikuni', elevationOffsetM: 7.0, segmentType: 'elevated', speedLimitKmh: 90 },
      { lat: 34.7422, lng: 135.4778, elevationOffsetM: 5.0, segmentType: 'bridge', speedLimitKmh: 90 },
      { stationId: 'shonai', elevationOffsetM: 1.0, segmentType: 'surface', speedLimitKmh: 95 },
      { stationId: 'hattori-tenjin', elevationOffsetM: 1.0, segmentType: 'surface', speedLimitKmh: 95 },
      { stationId: 'sone', elevationOffsetM: 7.5, segmentType: 'elevated', speedLimitKmh: 95 },
      { stationId: 'okamachi', elevationOffsetM: 7.5, segmentType: 'elevated', speedLimitKmh: 95 },
      { stationId: 'toyonaka', elevationOffsetM: 8.0, segmentType: 'elevated', speedLimitKmh: 90 },
      { stationId: 'hotarugaike', elevationOffsetM: 1.2, segmentType: 'surface', speedLimitKmh: 90 },
      { stationId: 'ishibashi-handaimae', elevationOffsetM: 1.2, segmentType: 'surface', speedLimitKmh: 80 },
      { stationId: 'ikeda', elevationOffsetM: 7.5, segmentType: 'elevated', speedLimitKmh: 90 },
      { lat: 34.8250, lng: 135.4208, elevationOffsetM: 8.5, segmentType: 'bridge', speedLimitKmh: 90 },
      { stationId: 'kawanishi-noseguchi', elevationOffsetM: 8.0, segmentType: 'elevated', speedLimitKmh: 85 },
      { stationId: 'hibarigaoka-hanayashiki', elevationOffsetM: 1.2, segmentType: 'surface', speedLimitKmh: 85 },
      { stationId: 'yamamoto', elevationOffsetM: 1.2, segmentType: 'surface', speedLimitKmh: 90 },
      { stationId: 'nakayama-kannon', elevationOffsetM: 1.2, segmentType: 'surface', speedLimitKmh: 90 },
      { stationId: 'mefu-jinja', elevationOffsetM: 1.2, segmentType: 'surface', speedLimitKmh: 90 },
      { stationId: 'kiyoshikojin', elevationOffsetM: 1.2, segmentType: 'surface', speedLimitKmh: 85 },
      { stationId: 'takarazuka', elevationOffsetM: 6.5, segmentType: 'elevated', speedLimitKmh: 50 },
    ],
  ),

  // 2. 阪急神戸本線＋阪急神戸高速線 (大阪梅田 -> 神戸三宮 -> 花隈 -> 高速神戸 -> 新開地)
  buildRoute(
    'hankyu_kobe',
    '阪急神戸線・神戸高速線（大阪梅田〜新開地）',
    '神戸線',
    'kobe',
    '#0068B7',
    110,
    [
      { stationId: 'osaka-umeda', elevationOffsetM: 9.5, segmentType: 'elevated', speedLimitKmh: 55 },
      { stationId: 'nakatsu', elevationOffsetM: 7.5, segmentType: 'elevated', speedLimitKmh: 75 },
      { lat: 34.7148, lng: 135.4867, elevationOffsetM: 9.0, segmentType: 'bridge', speedLimitKmh: 85 },
      { stationId: 'juso', elevationOffsetM: 1.2, segmentType: 'surface', speedLimitKmh: 70 },
      { stationId: 'kanzakigawa', elevationOffsetM: 1.2, segmentType: 'surface', speedLimitKmh: 105 },
      { lat: 34.7422, lng: 135.4565, elevationOffsetM: 5.5, segmentType: 'bridge', speedLimitKmh: 110 },
      { stationId: 'sonoda', elevationOffsetM: 7.5, segmentType: 'elevated', speedLimitKmh: 110 },
      { stationId: 'tsukaguchi', elevationOffsetM: 1.2, segmentType: 'surface', speedLimitKmh: 110 },
      { stationId: 'mukonoso', elevationOffsetM: 1.2, segmentType: 'surface', speedLimitKmh: 110 },
      { lat: 34.7485, lng: 135.3745, elevationOffsetM: 6.0, segmentType: 'bridge', speedLimitKmh: 110 },
      { stationId: 'nishinomiya-kitaguchi', elevationOffsetM: 1.5, segmentType: 'surface', speedLimitKmh: 80 },
      { stationId: 'shukugawa', elevationOffsetM: 5.0, segmentType: 'elevated', speedLimitKmh: 105 },
      { stationId: 'ashiyagawa', elevationOffsetM: 6.0, segmentType: 'elevated', speedLimitKmh: 110 },
      { stationId: 'okamoto', elevationOffsetM: 1.2, segmentType: 'surface', speedLimitKmh: 110 },
      { stationId: 'mikage', elevationOffsetM: 1.2, segmentType: 'surface', speedLimitKmh: 110 },
      { stationId: 'rokko', elevationOffsetM: 1.2, segmentType: 'surface', speedLimitKmh: 110 },
      { stationId: 'oji-koen', elevationOffsetM: 6.5, segmentType: 'elevated', speedLimitKmh: 105 },
      { stationId: 'kasuganomichi', elevationOffsetM: 7.0, segmentType: 'elevated', speedLimitKmh: 95 },
      { stationId: 'kobe-sannomiya', elevationOffsetM: 8.5, segmentType: 'elevated', speedLimitKmh: 60 },
      { lat: 34.6897, lng: 135.1882, elevationOffsetM: -3.5, segmentType: 'underground', speedLimitKmh: 65 },
      { stationId: 'hanakuma', elevationOffsetM: -13.0, segmentType: 'underground', speedLimitKmh: 65 },
      { stationId: 'kosoku-kobe', elevationOffsetM: -14.5, segmentType: 'underground', speedLimitKmh: 60 },
      { stationId: 'shinkaichi', elevationOffsetM: -15.0, segmentType: 'underground', speedLimitKmh: 45 },
    ],
  ),

  // 3. 神戸高速線 東西線 阪神・山陽系統 (元町 -> 高速神戸 -> 新開地 -> 西代)
  buildRoute(
    'kobe_kosoku_hanshin',
    '神戸高速東西線 阪神・山陽系統（元町〜西代）',
    '高速東西(阪神・山陽)',
    'kobe_kosoku',
    '#F26522',
    65,
    [
      { stationId: 'motomachi', elevationOffsetM: -13.5, segmentType: 'underground', speedLimitKmh: 55 },
      { stationId: 'nishimotomachi', elevationOffsetM: -14.0, segmentType: 'underground', speedLimitKmh: 65 },
      { stationId: 'kosoku-kobe', elevationOffsetM: -14.5, segmentType: 'underground', speedLimitKmh: 60 },
      { stationId: 'shinkaichi', elevationOffsetM: -15.0, segmentType: 'underground', speedLimitKmh: 60 },
      { stationId: 'daikai', elevationOffsetM: -14.0, segmentType: 'underground', speedLimitKmh: 65 },
      { stationId: 'kosoku-nagata', elevationOffsetM: -14.0, segmentType: 'underground', speedLimitKmh: 65 },
      { stationId: 'nishidai', elevationOffsetM: -12.0, segmentType: 'underground', speedLimitKmh: 50 },
    ],
  ),

  // 4. 神戸高速線 南北線 神戸電鉄系統 (新開地 -> 湊川)
  buildRoute(
    'kobe_kosoku_shintetsu',
    '神戸高速南北線 神戸電鉄系統（新開地〜湊川）',
    '高速南北(神鉄)',
    'kobe_kosoku',
    '#C8102E',
    55,
    [
      { stationId: 'shinkaichi', elevationOffsetM: -15.0, segmentType: 'underground', speedLimitKmh: 45 },
      { lat: 34.6776, lng: 135.1683, elevationOffsetM: -15.3, segmentType: 'underground', speedLimitKmh: 55 },
      { stationId: 'minatogawa', elevationOffsetM: -15.5, segmentType: 'underground', speedLimitKmh: 45 },
    ],
  ),

  // 5. 神戸市営地下鉄 西神・山手線・北神線 (谷上 -> 新神戸 -> 三宮 -> 名谷 -> 西神中央)
  buildRoute(
    'subway_seishin',
    '神戸市営地下鉄 西神・山手線・北神線（谷上〜西神中央）',
    '西神・山手線',
    'subway_seishin',
    '#009944',
    75,
    [
      { stationId: 'tanigami', elevationOffsetM: 7.5, segmentType: 'elevated', speedLimitKmh: 65 },
      // 北神トンネル入口付近（標高235m付近から地中へ潜行）
      { lat: 34.7568, lng: 135.1742, elevationOffsetM: -6.0, segmentType: 'underground', speedLimitKmh: 75 },
      // 六甲山地下を貫く全長約7.3kmの北神トンネル
      { stationId: 'shin-kobe', elevationOffsetM: -18.0, segmentType: 'underground', speedLimitKmh: 70 },
      { stationId: 'subway-sannomiya', elevationOffsetM: -17.5, segmentType: 'underground', speedLimitKmh: 65 },
      { stationId: 'kenchomae', elevationOffsetM: -16.5, segmentType: 'underground', speedLimitKmh: 65 },
      { stationId: 'okurayama', elevationOffsetM: -16.0, segmentType: 'underground', speedLimitKmh: 65 },
      { stationId: 'minatogawa-koen', elevationOffsetM: -17.5, segmentType: 'underground', speedLimitKmh: 65 },
      { stationId: 'kamisawa', elevationOffsetM: -16.0, segmentType: 'underground', speedLimitKmh: 70 },
      { stationId: 'nagata-subway', elevationOffsetM: -17.0, segmentType: 'underground', speedLimitKmh: 65 },
      { lat: 34.6630, lng: 135.1476, elevationOffsetM: -16.5, segmentType: 'underground', speedLimitKmh: 65 },
      { stationId: 'shin-nagata', elevationOffsetM: -15.5, segmentType: 'underground', speedLimitKmh: 65 },
      { stationId: 'itayado', elevationOffsetM: -18.5, segmentType: 'underground', speedLimitKmh: 70 },
      // 高取山南麓トンネル坑口 → 妙法寺の掘割へ地上出現
      { lat: 34.6712, lng: 135.1165, elevationOffsetM: -3.5, segmentType: 'surface', speedLimitKmh: 75 },
      { stationId: 'myohoji', elevationOffsetM: 0.8, segmentType: 'surface', speedLimitKmh: 75 },
      { stationId: 'myodani', elevationOffsetM: 0.8, segmentType: 'surface', speedLimitKmh: 75 },
      { stationId: 'sogo-undokoen', elevationOffsetM: 0.8, segmentType: 'surface', speedLimitKmh: 75 },
      { stationId: 'gakuentoshi', elevationOffsetM: 1.0, segmentType: 'surface', speedLimitKmh: 75 },
      { stationId: 'ikawadani', elevationOffsetM: 7.0, segmentType: 'elevated', speedLimitKmh: 75 },
      { stationId: 'seishin-minami', elevationOffsetM: 0.8, segmentType: 'surface', speedLimitKmh: 75 },
      { stationId: 'seishin-chuo', elevationOffsetM: 0.8, segmentType: 'surface', speedLimitKmh: 55 },
    ],
  ),

  // 6. 神戸市営地下鉄 海岸線 (三宮・花時計前 -> ハーバーランド -> 和田岬 -> 新長田)
  buildRoute(
    'subway_kaigan',
    '神戸市営地下鉄 海岸線（三宮・花時計前〜新長田）',
    '海岸線',
    'subway_kaigan',
    '#0077C8',
    65,
    [
      { stationId: 'sannomiya-hanadokeimae', elevationOffsetM: -15.5, segmentType: 'underground', speedLimitKmh: 55 },
      { stationId: 'kyukyoryuchi-daimarumae', elevationOffsetM: -16.0, segmentType: 'underground', speedLimitKmh: 60 },
      { stationId: 'minato-motomachi', elevationOffsetM: -15.5, segmentType: 'underground', speedLimitKmh: 65 },
      { stationId: 'harborland', elevationOffsetM: -15.0, segmentType: 'underground', speedLimitKmh: 65 },
      { lat: 34.6724, lng: 135.1772, elevationOffsetM: -15.2, segmentType: 'underground', speedLimitKmh: 65 },
      { stationId: 'chuo-ichibamae', elevationOffsetM: -15.0, segmentType: 'underground', speedLimitKmh: 65 },
      { stationId: 'wadamisaki', elevationOffsetM: -15.5, segmentType: 'underground', speedLimitKmh: 65 },
      { stationId: 'misaki-koen', elevationOffsetM: -15.5, segmentType: 'underground', speedLimitKmh: 65 },
      { stationId: 'karumo', elevationOffsetM: -15.0, segmentType: 'underground', speedLimitKmh: 65 },
      { stationId: 'komagabayashi', elevationOffsetM: -15.0, segmentType: 'underground', speedLimitKmh: 60 },
      { stationId: 'shin-nagata', elevationOffsetM: -19.5, segmentType: 'underground', speedLimitKmh: 45 },
    ],
  ),
];

export const ROUTE_BY_ID: ReadonlyMap<RouteId, RailwayRoute> = new Map(
  RAILWAY_ROUTES.map((r) => [r.id, r]),
);

export function getRoute(id: RouteId): RailwayRoute {
  const r = ROUTE_BY_ID.get(id);
  if (!r) throw new Error(`Unknown route id: ${id}`);
  return r;
}

export const TRACK_CENTERLINE_HALF_GAP_M = 2.05;

/**
 * Sample deterministic 3D position, tangent, lateral track offset, and elevation
 * along any route at distanceM (0..totalLengthM) and direction.
 *
 * Underground segments linearly interpolate absolute Y between the endpoint ground+offset
 * altitudes so deep mountain tunnels (e.g. 7.3km Hokushin Tunnel under Mt. Rokko) stay
 * smoothly below the mountain mass instead of hugging the 931m surface peak.
 */
export function sampleRoutePose(
  route: RailwayRoute,
  distanceM: number,
  direction: TravelDirection,
  sampleGroundY: (x: number, z: number) => number,
): RoutePose {
  const wps = route.waypoints;
  const clamped = Math.max(0, Math.min(route.totalLengthM, distanceM));

  let segIdx = 0;
  for (let i = 0; i < wps.length - 1; i++) {
    if (clamped >= wps[i].distanceM && clamped <= wps[i + 1].distanceM) {
      segIdx = i;
      break;
    }
    if (i === wps.length - 2) segIdx = i;
  }

  const a = wps[segIdx];
  const b = wps[segIdx + 1];
  const segLen = Math.max(0.01, b.distanceM - a.distanceM);
  const t = Math.max(0, Math.min(1, (clamped - a.distanceM) / segLen));

  const centerX = a.world.x + (b.world.x - a.world.x) * t;
  const centerZ = a.world.z + (b.world.z - a.world.z) * t;

  let dx = b.world.x - a.world.x;
  let dz = b.world.z - a.world.z;
  const norm = Math.hypot(dx, dz) || 1;
  dx /= norm;
  dz /= norm;

  const forwardX = direction === 'outbound' ? dx : -dx;
  const forwardZ = direction === 'outbound' ? dz : -dz;

  // Right-hand vector in XZ plane (for (fx, fz), right = (-fz, fx))
  const rightX = -forwardZ;
  const rightZ = forwardX;

  // Japanese railways keep left! Offset by -TRACK_CENTERLINE_HALF_GAP_M along travel right vector
  const x = centerX - rightX * TRACK_CENTERLINE_HALF_GAP_M;
  const z = centerZ - rightZ * TRACK_CENTERLINE_HALF_GAP_M;

  const isUnderground = a.segmentType === 'underground' && b.segmentType === 'underground'
    || (a.segmentType === 'underground' && t < 0.85)
    || (b.segmentType === 'underground' && t > 0.15);

  let y: number;
  let gradeRatio = 0;

  if (a.segmentType === 'underground' || b.segmentType === 'underground') {
    const yA = sampleGroundY(a.world.x, a.world.z) + a.elevationOffsetM;
    const yB = sampleGroundY(b.world.x, b.world.z) + b.elevationOffsetM;
    y = yA + (yB - yA) * t;
    gradeRatio = direction === 'outbound' ? (yB - yA) / segLen : (yA - yB) / segLen;
  } else {
    const groundY = sampleGroundY(centerX, centerZ);
    const offset = a.elevationOffsetM + (b.elevationOffsetM - a.elevationOffsetM) * t;
    y = groundY + offset;

    const yA = sampleGroundY(a.world.x, a.world.z) + a.elevationOffsetM;
    const yB = sampleGroundY(b.world.x, b.world.z) + b.elevationOffsetM;
    gradeRatio = direction === 'outbound' ? (yB - yA) / segLen : (yA - yB) / segLen;
  }

  const segmentType: TrackSegmentType =
    a.segmentType === 'underground' || b.segmentType === 'underground'
      ? isUnderground
        ? 'underground'
        : 'surface'
      : t < 0.5
        ? a.segmentType
        : b.segmentType;

  return {
    x,
    y,
    z,
    centerX,
    centerZ,
    forwardX,
    forwardZ,
    rightX,
    rightZ,
    segmentType,
    isUnderground,
    speedLimitKmh: Math.min(a.speedLimitKmh, b.speedLimitKmh),
    gradeRatio,
  };
}
