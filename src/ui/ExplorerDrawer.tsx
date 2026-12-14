import { useMemo, useState } from 'react';
import {
  Button,
  ChipLabel,
  Divider,
  Input,
  Select,
  SwitchMode,
  SwitchOnOff,
  Tab,
  TabItem,
  TabList,
  TabPanel,
  useTabAria,
} from '../components/dads';
import {
  LANDMARKS,
  LINE_GROUP_META,
  STATIONS,
  type LineGroup,
} from '../data/stations';
import {
  formatClockHHMM,
  getStationDepartures,
  type ScheduleKind,
} from '../data/timetable';
import type { MapLayerType } from '../world/TerrainTileManager';
import type { GraphicsPreset, HudSnapshot } from '../world/SimulatorEngine';
import { MiniMap } from './MiniMap';

interface ExplorerDrawerProps {
  open: boolean;
  hud: HudSnapshot;
  showTouchAlways: boolean;
  onClose: () => void;
  onWarpStationStreet: (stationId: string) => void;
  onWarpStationPlatform: (stationId: string) => void;
  onWarpLandmark: (landmarkId: string) => void;
  onWarpWorldPoint: (x: number, z: number) => void;
  onBoardTrain: (tripId: string) => void;
  onSetScheduleKind: (kind: ScheduleKind) => void;
  onSetTimeScale: (scale: number) => void;
  onSetSimTimeSec: (sec: number) => void;
  onJumpJstNow: () => void;
  onSetMapLayer: (layer: MapLayerType) => void;
  onToggleXray: (enabled: boolean) => void;
  onToggleScenery: (visible: boolean) => void;
  onToggleAudio: (enabled: boolean) => void;
  onToggleTouchAlways: (enabled: boolean) => void;
  onSetGraphicsPreset: (preset: GraphicsPreset) => void;
}

const LINE_FILTERS: Array<{ id: 'all' | LineGroup; label: string }> = [
  { id: 'all', label: '全線' },
  { id: 'takarazuka', label: '宝塚線' },
  { id: 'kobe', label: '神戸線' },
  { id: 'kobe_kosoku', label: '神戸高速' },
  { id: 'subway_seishin', label: '西神・山手' },
  { id: 'subway_kaigan', label: '海岸線' },
];

const STRUCTURE_LABEL: Record<'surface' | 'elevated' | 'underground', string> = {
  surface: '地上',
  elevated: '高架',
  underground: '地下',
};

export function ExplorerDrawer({
  open,
  hud,
  showTouchAlways,
  onClose,
  onWarpStationStreet,
  onWarpStationPlatform,
  onWarpLandmark,
  onWarpWorldPoint,
  onBoardTrain,
  onSetScheduleKind,
  onSetTimeScale,
  onSetSimTimeSec,
  onJumpJstNow,
  onSetMapLayer,
  onToggleXray,
  onToggleScenery,
  onToggleAudio,
  onToggleTouchAlways,
  onSetGraphicsPreset,
}: ExplorerDrawerProps) {
  const [lineFilter, setLineFilter] = useState<'all' | LineGroup>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [trainFilter, setTrainFilter] = useState<'all' | LineGroup>('all');
  const { getListProps, getTabProps, getPanelProps } = useTabAria({ defaultSelectedIndex: 0 });

  const filteredStations = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return STATIONS.filter((st) => {
      if (lineFilter !== 'all' && !st.lines.includes(lineFilter)) return false;
      if (!q) return true;
      return (
        st.name.toLowerCase().includes(q) ||
        st.kana.includes(q) ||
        st.romaji.toLowerCase().includes(q) ||
        st.code.toLowerCase().includes(q)
      );
    });
  }, [lineFilter, searchQuery]);

  const nearestDepartures = useMemo(
    () => getStationDepartures(hud.scheduleKind, hud.player.nearestStation.id, hud.simTimeSec, 6),
    [hud.scheduleKind, hud.player.nearestStation.id, hud.simTimeSec],
  );

  const filteredTrains = useMemo(() => {
    return hud.activeTrains.filter((tr) => {
      if (trainFilter === 'all') return true;
      if (trainFilter === 'takarazuka') return tr.routeId === 'hankyu_takarazuka';
      if (trainFilter === 'kobe') return tr.routeId === 'hankyu_kobe';
      if (trainFilter === 'kobe_kosoku')
        return tr.routeId === 'kobe_kosoku_hanshin' || tr.routeId === 'kobe_kosoku_shintetsu';
      if (trainFilter === 'subway_seishin') return tr.routeId === 'subway_seishin';
      if (trainFilter === 'subway_kaigan') return tr.routeId === 'subway_kaigan';
      return true;
    });
  }, [hud.activeTrains, trainFilter]);

  if (!open) return null;

  return (
    <aside
      aria-label="沿線シミュレーターメニュー"
      className="fixed inset-x-0 bottom-0 z-30 flex max-h-[78dvh] flex-col rounded-t-16 border-t border-solid-gray-420 bg-white shadow-2xl safe-bottom md:inset-x-auto md:bottom-4 md:right-4 md:top-20 md:max-h-none md:w-[410px] md:rounded-12 md:border"
    >
      {/* Drawer Header */}
      <div className="flex items-center justify-between border-b border-solid-gray-300 px-4 py-2.5">
        <div className="min-w-0">
          <h1 className="truncate text-sm font-bold text-solid-gray-900 sm:text-base">
            阪神・神戸 沿線オープンワールド
          </h1>
          <p className="truncate text-xs text-solid-gray-600">
            全{STATIONS.length}駅・6路線・実在ダイヤ運行中（{hud.activeTrains.length}本）
          </p>
        </div>
        <Button type="button" size="xs" variant="outline" onClick={onClose} className="!min-h-9 !min-w-0 !px-3">
          閉じる
        </Button>
      </div>

      {/* DADS Accessible Tabs */}
      <Tab className="flex min-h-0 flex-1 flex-col">
        <TabList {...getListProps()} className="shrink-0 bg-solid-gray-50 px-2 pt-2">
          <TabItem {...getTabProps(0)} className="flex-1 justify-center [&>span]:justify-center [&>span]:p-2.5 [&>span]:text-sm">
            駅・街
          </TabItem>
          <TabItem {...getTabProps(1)} className="flex-1 justify-center [&>span]:justify-center [&>span]:p-2.5 [&>span]:text-sm">
            ダイヤ
          </TabItem>
          <TabItem {...getTabProps(2)} className="flex-1 justify-center [&>span]:justify-center [&>span]:p-2.5 [&>span]:text-sm">
            マップ
          </TabItem>
          <TabItem {...getTabProps(3)} className="flex-1 justify-center [&>span]:justify-center [&>span]:p-2.5 [&>span]:text-sm">
            設定
          </TabItem>
        </TabList>

        <div className="min-h-0 flex-1 overflow-y-auto">
          {/* TAB 1: Stations & Landmarks */}
          <TabPanel {...getPanelProps(0)} className="space-y-4 !border-0 !p-3 sm:!p-4">
            {/* Landmarks Quick Teleport */}
            <section aria-labelledby="landmarks-heading" className="space-y-2">
              <h2 id="landmarks-heading" className="text-xs font-bold text-solid-gray-700">
                名所・ランドマークへ移動
              </h2>
              <div className="flex flex-wrap gap-1.5">
                {LANDMARKS.map((lm) => (
                  <Button
                    key={lm.id}
                    type="button"
                    size="xs"
                    variant="outline"
                    onClick={() => onWarpLandmark(lm.id)}
                    className="!min-h-8 !min-w-0 !px-2.5 !text-xs"
                  >
                    {lm.name.split('・')[0]}
                  </Button>
                ))}
              </div>
            </section>

            <Divider />

            {/* Line Filter + Station Search */}
            <section aria-labelledby="stations-heading" className="space-y-2.5">
              <div className="flex items-center justify-between">
                <h2 id="stations-heading" className="text-xs font-bold text-solid-gray-700">
                  駅一覧（{filteredStations.length}駅）
                </h2>
              </div>

              <div className="flex flex-wrap gap-1">
                {LINE_FILTERS.map((lf) => (
                  <Button
                    key={lf.id}
                    type="button"
                    size="xs"
                    variant={lineFilter === lf.id ? 'solid-fill' : 'outline'}
                    onClick={() => setLineFilter(lf.id)}
                    className="!min-h-8 !min-w-0 !px-2.5 !text-xs"
                  >
                    {lf.label}
                  </Button>
                ))}
              </div>

              <div className="space-y-1">
                <label htmlFor="station-search-input" className="block text-xs font-medium text-solid-gray-700">
                  駅名・かな・駅番号で絞り込み
                </label>
                <Input
                  id="station-search-input"
                  blockSize="sm"
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full"
                />
              </div>

              <ul className="space-y-2">
                {filteredStations.map((st) => {
                  const meta = LINE_GROUP_META[st.lines[0]];
                  return (
                    <li
                      key={st.id}
                      className="flex items-center justify-between gap-2 rounded-8 border border-solid-gray-300 bg-solid-gray-50 p-2.5"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span
                            className="inline-block rounded-4 px-1.5 py-0.5 text-[11px] font-bold text-white"
                            style={{ backgroundColor: meta.colorHex }}
                          >
                            {st.code}
                          </span>
                          <span className="truncate text-sm font-bold text-solid-gray-900">
                            {st.name}
                          </span>
                          <ChipLabel variant="outlined" color="gray" className="!min-h-5 !px-1.5 !py-0 !text-[10px]">
                            {STRUCTURE_LABEL[st.structure]}
                          </ChipLabel>
                        </div>
                        <div className="mt-0.5 truncate text-[11px] text-solid-gray-600">
                          {st.lines.map((l) => LINE_GROUP_META[l].shortLabel).join(' / ')}
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-1.5">
                        <Button
                          type="button"
                          size="xs"
                          variant="outline"
                          onClick={() => onWarpStationStreet(st.id)}
                          className="!min-h-8 !min-w-0 !px-2 !text-xs"
                        >
                          地上
                        </Button>
                        <Button
                          type="button"
                          size="xs"
                          variant="solid-fill"
                          onClick={() => onWarpStationPlatform(st.id)}
                          className="!min-h-8 !min-w-0 !px-2 !text-xs"
                        >
                          ホーム
                        </Button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </section>
          </TabPanel>

          {/* TAB 2: Real Timetable & Live Trains */}
          <TabPanel {...getPanelProps(1)} className="space-y-4 !border-0 !p-3 sm:!p-4">
            <section className="space-y-3 rounded-8 border border-solid-gray-300 bg-solid-gray-50 p-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-solid-gray-800">ダイヤ種別</span>
                <SwitchMode
                  leftLabel="平日"
                  rightLabel="土休日"
                  value={hud.scheduleKind === 'weekday' ? '平日' : '土休日'}
                  onChange={(v) => onSetScheduleKind(v === '平日' ? 'weekday' : 'holiday')}
                />
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs text-solid-gray-700">
                  <span className="font-bold">時刻変更（{formatClockHHMM(hud.simTimeSec)}）</span>
                  <Button type="button" size="xs" variant="text" onClick={onJumpJstNow} className="!min-h-7 !min-w-0 !text-xs">
                    JST現在時刻
                  </Button>
                </div>
                <input
                  type="range"
                  aria-label="シミュレーション時刻スライダー"
                  min={5 * 3600}
                  max={23 * 3600 + 50 * 60}
                  step={60}
                  value={Math.max(5 * 3600, Math.min(23 * 3600 + 50 * 60, Math.floor(hud.simTimeSec)))}
                  onChange={(e) => onSetSimTimeSec(Number(e.target.value))}
                  className="w-full accent-key-900"
                />
                <div className="flex flex-wrap gap-1.5">
                  {[
                    { label: '朝 08:00', sec: 8 * 3600 },
                    { label: '昼 12:15', sec: 12 * 3600 + 15 * 60 },
                    { label: '夕 18:10', sec: 18 * 3600 + 10 * 60 },
                    { label: '夜 20:30', sec: 20 * 3600 + 30 * 60 },
                  ].map((p) => (
                    <Button
                      key={p.label}
                      type="button"
                      size="xs"
                      variant="outline"
                      onClick={() => onSetSimTimeSec(p.sec)}
                      className="!min-h-8 !min-w-0 !px-2 !text-xs"
                    >
                      {p.label}
                    </Button>
                  ))}
                </div>
              </div>

              <div className="space-y-1">
                <span className="text-xs font-bold text-solid-gray-700">進行速度</span>
                <div className="flex flex-wrap gap-1.5">
                  {[
                    { label: '停止', val: 0 },
                    { label: '1x', val: 1 },
                    { label: '5x', val: 5 },
                    { label: '15x', val: 15 },
                    { label: '60x', val: 60 },
                  ].map((sp) => (
                    <Button
                      key={sp.val}
                      type="button"
                      size="xs"
                      variant={hud.timeScale === sp.val ? 'solid-fill' : 'outline'}
                      onClick={() => onSetTimeScale(sp.val)}
                      className="!min-h-8 !min-w-0 !px-2.5 !text-xs"
                    >
                      {sp.label}
                    </Button>
                  ))}
                </div>
              </div>
            </section>

            {/* Nearest Station Live Departure Board */}
            <section className="space-y-2">
              <h2 className="text-xs font-bold text-solid-gray-800">
                最寄り駅の発車標：{hud.player.nearestStation.name}
              </h2>
              {nearestDepartures.length === 0 ? (
                <p className="text-xs text-solid-gray-600">現在時間帯の発車予定はありません。</p>
              ) : (
                <ul className="space-y-1.5">
                  {nearestDepartures.map((dep) => {
                    const isActive = hud.activeTrains.some((t) => t.tripId === dep.tripId);
                    return (
                      <li
                        key={`${dep.tripId}-${dep.departureSec}`}
                        className="flex items-center justify-between gap-2 rounded-8 border border-solid-gray-300 bg-white px-2.5 py-2 text-xs"
                      >
                        <div className="flex min-w-0 items-center gap-1.5">
                          <span className="font-mono font-bold text-solid-gray-900">
                            {formatClockHHMM(dep.departureSec)}
                          </span>
                          <span
                            className="rounded-4 px-1.5 py-0.5 text-[10px] font-bold text-white"
                            style={{ backgroundColor: dep.trainTypeColor }}
                          >
                            {dep.trainType}
                          </span>
                          <span className="truncate font-medium text-solid-gray-800">
                            {dep.destinationName}行
                          </span>
                        </div>
                        {isActive ? (
                          <Button
                            type="button"
                            size="xs"
                            variant="solid-fill"
                            onClick={() => onBoardTrain(dep.tripId)}
                            className="!min-h-7 !min-w-0 shrink-0 !px-2 !text-xs"
                          >
                            乗車
                          </Button>
                        ) : (
                          <span className="shrink-0 text-[11px] text-solid-gray-536">
                            あと{dep.minutesUntil}分
                          </span>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>

            <Divider />

            {/* Live Active Trains */}
            <section className="space-y-2">
              <h2 className="text-xs font-bold text-solid-gray-800">
                運行中の電車一覧（{filteredTrains.length}本）
              </h2>
              <div className="flex flex-wrap gap-1">
                {LINE_FILTERS.map((lf) => (
                  <Button
                    key={lf.id}
                    type="button"
                    size="xs"
                    variant={trainFilter === lf.id ? 'solid-fill' : 'outline'}
                    onClick={() => setTrainFilter(lf.id)}
                    className="!min-h-8 !min-w-0 !px-2 !text-xs"
                  >
                    {lf.label}
                  </Button>
                ))}
              </div>
              <ul className="space-y-1.5">
                {filteredTrains.slice(0, 40).map((tr) => (
                  <li
                    key={tr.tripId}
                    className="flex items-center justify-between gap-2 rounded-8 border border-solid-gray-300 bg-solid-gray-50 px-2.5 py-2 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span
                          className="rounded-4 px-1.5 py-0.5 text-[10px] font-bold text-white"
                          style={{ backgroundColor: tr.trainTypeColor }}
                        >
                          {tr.trainType}
                        </span>
                        <span className="truncate font-bold text-solid-gray-900">
                          {tr.routeShortName} {tr.destinationName}行
                        </span>
                      </div>
                      <div className="mt-0.5 text-[11px] text-solid-gray-600">
                        {tr.status === 'stopped'
                          ? `${tr.currentStationName} 停車中`
                          : `次: ${tr.nextStationName} (${Math.round(tr.speedKmh)} km/h)`}
                      </div>
                    </div>
                    <Button
                      type="button"
                      size="xs"
                      variant="solid-fill"
                      onClick={() => onBoardTrain(tr.tripId)}
                      className="!min-h-8 !min-w-0 shrink-0 !px-2.5 !text-xs"
                    >
                      乗車
                    </Button>
                  </li>
                ))}
              </ul>
            </section>
          </TabPanel>

          {/* TAB 3: Interactive MiniMap */}
          <TabPanel {...getPanelProps(2)} className="space-y-3 !border-0 !p-3 sm:!p-4">
            <p className="text-xs text-solid-gray-700">
              マップ上をタップ／クリックすると、その地点の地上へ直接移動できます。
            </p>
            <MiniMap
              playerX={hud.player.x}
              playerZ={hud.player.z}
              cameraYaw={hud.player.yaw}
              activeTrains={hud.activeTrains}
              onWarpToWorld={onWarpWorldPoint}
            />
            <div className="grid grid-cols-2 gap-1.5 text-xs">
              {(Object.keys(LINE_GROUP_META) as LineGroup[]).map((lg) => (
                <div key={lg} className="flex items-center gap-1.5">
                  <span
                    className="inline-block size-3 shrink-0 rounded-full"
                    style={{ backgroundColor: LINE_GROUP_META[lg].colorHex }}
                  />
                  <span className="truncate text-solid-gray-800">{LINE_GROUP_META[lg].shortLabel}</span>
                </div>
              ))}
            </div>
          </TabPanel>

          {/* TAB 4: Settings & Controls Guide */}
          <TabPanel {...getPanelProps(3)} className="space-y-4 !border-0 !p-3 sm:!p-4">
            <div className="space-y-1.5">
              <label htmlFor="map-layer-select" className="block text-xs font-bold text-solid-gray-800">
                国土地理院 地図レイヤー
              </label>
              <Select
                id="map-layer-select"
                blockSize="sm"
                value={hud.mapLayer}
                onChange={(e) => onSetMapLayer(e.target.value as MapLayerType)}
                className="w-full"
              >
                <option value="seamlessphoto">航空写真（全国最新写真）</option>
                <option value="pale">淡色地図（街並み見やすい）</option>
                <option value="std">標準地図</option>
              </Select>
            </div>

            <div className="space-y-3">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <div className="text-sm font-bold text-solid-gray-900">地下透過（X-Ray）</div>
                  <div className="text-xs text-solid-gray-600">
                    神戸高速線・地下鉄の地下線路を透視表示
                  </div>
                </div>
                <SwitchOnOff
                  aria-label="地下透過モード"
                  aria-checked={hud.xrayMode}
                  onClick={() => onToggleXray(!hud.xrayMode)}
                />
              </div>

              <div className="flex items-center justify-between gap-3">
                <div>
                  <div className="text-sm font-bold text-solid-gray-900">3D建物・ランドマーク</div>
                  <div className="text-xs text-solid-gray-600">沿線市街地・タワー・スタジアムを表示</div>
                </div>
                <SwitchOnOff
                  aria-label="3D建物とランドマークを表示"
                  aria-checked={hud.sceneryVisible}
                  onClick={() => onToggleScenery(!hud.sceneryVisible)}
                />
              </div>

              <div className="flex items-center justify-between gap-3">
                <div>
                  <div className="text-sm font-bold text-solid-gray-900">効果音（足音・VVVF音）</div>
                  <div className="text-xs text-solid-gray-600">歩行音と電車インバータ音を再生</div>
                </div>
                <SwitchOnOff
                  aria-label="サウンド有効化"
                  aria-checked={hud.audioEnabled}
                  onClick={() => onToggleAudio(!hud.audioEnabled)}
                />
              </div>

              <div className="flex items-center justify-between gap-3">
                <div>
                  <div className="text-sm font-bold text-solid-gray-900">仮想スティック常時表示</div>
                  <div className="text-xs text-solid-gray-600">PCでも画面操作パッドを表示</div>
                </div>
                <SwitchOnOff
                  aria-label="仮想スティック常時表示"
                  aria-checked={showTouchAlways}
                  onClick={() => onToggleTouchAlways(!showTouchAlways)}
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="graphics-select" className="block text-xs font-bold text-solid-gray-800">
                描画品質（スマホ軽量化対応）
              </label>
              <Select
                id="graphics-select"
                blockSize="sm"
                value={hud.graphicsPreset}
                onChange={(e) => onSetGraphicsPreset(e.target.value as GraphicsPreset)}
                className="w-full"
              >
                <option value="auto">自動（端末に合わせて最適化）</option>
                <option value="lite">軽量（バッテリー・スマホ優先）</option>
                <option value="high">高品質（高解像度）</option>
              </Select>
            </div>

            <Divider />

            <section className="space-y-1.5 text-xs text-solid-gray-700">
              <h3 className="font-bold text-solid-gray-900">操作ガイド</h3>
              <p>・スマホ縦画面：左下の仮想スティックで歩き/走り、画面ドラッグで視点回転、2本指ピンチでズーム。</p>
              <p>・PC：`WASD` / 矢印キーで移動、`Shift`で走る、`Space`でジャンプ、`V`で視点切替、`X`で地下透過。</p>
              <p>・駅や停車中の電車の近くに出る「ホームへ」「乗車する」ボタンで実在ダイヤの列車にそのまま乗車できます。</p>
            </section>
          </TabPanel>
        </div>
      </Tab>
    </aside>
  );
}
