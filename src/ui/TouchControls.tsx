import { useRef, useState } from 'react';
import { Button, ChipLabel } from '../components/dads';
import { formatClockHHMM, getStationDepartures } from '../data/timetable';
import type { GaitMode } from '../world/PlayerController';
import type { RideViewSubMode } from '../world/CameraController';
import type { HudSnapshot } from '../world/SimulatorEngine';

interface TouchControlsProps {
  hud: HudSnapshot;
  showTouchPad: boolean;
  drawerOpen: boolean;
  onJoystickChange: (jx: number, jy: number) => void;
  onCycleGait: () => void;
  onJump: () => void;
  onTogglePlatformLayer: () => void;
  onBoardTrain: (tripId: string) => void;
  onAlightTrain: () => void;
  onSetRideSubMode: (sub: RideViewSubMode) => void;
}

const GAIT_LABELS: Record<GaitMode, string> = {
  walk: '歩き',
  run: '走り',
  dash: '快走',
};

export function TouchControls({
  hud,
  showTouchPad,
  drawerOpen,
  onJoystickChange,
  onCycleGait,
  onJump,
  onTogglePlatformLayer,
  onBoardTrain,
  onAlightTrain,
  onSetRideSubMode,
}: TouchControlsProps) {
  const padRef = useRef<HTMLDivElement | null>(null);
  const pointerIdRef = useRef<number | null>(null);
  const [knobOffset, setKnobOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });

  const updateStick = (clientX: number, clientY: number) => {
    const el = padRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width * 0.5;
    const cy = rect.top + rect.height * 0.5;
    const maxR = rect.width * 0.38;
    const dx = clientX - cx;
    const dy = clientY - cy;
    const dist = Math.hypot(dx, dy);
    const scale = dist > maxR ? maxR / dist : 1;
    const clampedX = dx * scale;
    const clampedY = dy * scale;
    setKnobOffset({ x: clampedX, y: clampedY });
    onJoystickChange(clampedX / maxR, clampedY / maxR);
  };

  const resetStick = () => {
    pointerIdRef.current = null;
    setKnobOffset({ x: 0, y: 0 });
    onJoystickChange(0, 0);
  };

  // Riding Mode Bottom HUD Card
  if (hud.boardedTrain) {
    const tr = hud.boardedTrain;
    return (
      <div className="pointer-events-none fixed inset-x-0 bottom-0 z-20 px-2.5 safe-bottom sm:px-4">
        <div className="pointer-events-auto mx-auto flex max-w-xl flex-col gap-2 rounded-12 border border-solid-gray-420 bg-white/95 p-3 shadow-lg backdrop-blur-sm">
          <div className="flex items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2">
              <span
                className="inline-flex shrink-0 items-center rounded-6 px-2 py-0.5 text-xs font-bold text-white"
                style={{ backgroundColor: tr.trainTypeColor }}
              >
                {tr.trainType}
              </span>
              <div className="min-w-0">
                <div className="truncate text-sm font-bold text-solid-gray-900">
                  {tr.routeShortName} ・ {tr.destinationName}行
                </div>
                <div className="text-xs text-solid-gray-600">
                  {tr.status === 'stopped'
                    ? `停車中（${tr.currentStationName}）`
                    : `次駅: ${tr.nextStationName} まで約 ${Math.round(tr.distanceToNextM)}m`}
                </div>
              </div>
            </div>

            <div className="shrink-0 text-right">
              <div className="font-mono text-lg font-bold text-key-900">
                {Math.round(tr.speedKmh)} <span className="text-xs font-normal">km/h</span>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              {(
                [
                  { id: 'cab', label: '前面展望' },
                  { id: 'window', label: '車窓' },
                  { id: 'chase', label: '外観追尾' },
                ] as const
              ).map((sub) => (
                <Button
                  key={sub.id}
                  type="button"
                  size="xs"
                  variant={hud.rideSubMode === sub.id ? 'solid-fill' : 'outline'}
                  onClick={() => onSetRideSubMode(sub.id)}
                  className="!min-h-9 !min-w-0 !px-2.5 !text-xs"
                >
                  {sub.label}
                </Button>
              ))}
            </div>

            <Button
              type="button"
              size="sm"
              variant="solid-fill"
              onClick={onAlightTrain}
              className="!min-h-10 !min-w-0 !px-3.5 !text-xs sm:!text-sm"
            >
              下車して歩く
            </Button>
          </div>
        </div>
      </div>
    );
  }

  if (drawerOpen) return null;

  const isExplore = hud.cameraMode === 'walk' || hud.cameraMode === 'fpv';
  const nearTrain = hud.player.nearbyTrain;
  const nearSt = hud.player.nearestStation;
  const isNearStation = hud.player.nearestStationDistM < 130;
  const nextDeps = isNearStation
    ? getStationDepartures(hud.scheduleKind, nearSt.id, hud.simTimeSec, 1)
    : [];
  const nextDep = nextDeps[0];

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-0 z-20 px-3 safe-bottom sm:px-5">
      {/* Contextual Station / Train Action Banner */}
      {(nearTrain || isNearStation) && (
        <div className="pointer-events-auto mx-auto mb-2.5 flex max-w-md items-center justify-between gap-2 rounded-12 border border-solid-gray-420 bg-white/95 px-3 py-2 shadow-md backdrop-blur-sm">
          {nearTrain ? (
            <>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span
                    className="rounded-4 px-1.5 py-0.5 text-[11px] font-bold text-white"
                    style={{ backgroundColor: nearTrain.trainTypeColor }}
                  >
                    {nearTrain.trainType}
                  </span>
                  <span className="truncate text-xs font-bold text-solid-gray-900">
                    {nearTrain.destinationName}行
                  </span>
                </div>
                <div className="text-[11px] text-solid-gray-600">
                  {nearTrain.status === 'stopped' ? 'ホーム停車中・乗車可能' : '走行中（押して乗車）'}
                </div>
              </div>
              <Button
                type="button"
                size="sm"
                variant="solid-fill"
                onClick={() => onBoardTrain(nearTrain.tripId)}
                className="!min-h-10 !min-w-0 shrink-0 !px-3 !text-xs"
              >
                乗車する
              </Button>
            </>
          ) : (
            <>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <ChipLabel variant="outlined" color="blue" className="!min-h-6 !px-1.5 !py-0 !text-[11px]">
                    {hud.player.layer === 'platform' ? 'ホーム階' : '地上'}
                  </ChipLabel>
                  <span className="truncate text-xs font-bold text-solid-gray-900">
                    {nearSt.name}駅
                  </span>
                </div>
                <div className="truncate text-[11px] text-solid-gray-600">
                  {nextDep
                    ? `先発 ${formatClockHHMM(nextDep.departureSec)} ${nextDep.trainType} ${nextDep.destinationName}行`
                    : '沿線散策エリア'}
                </div>
              </div>
              <Button
                type="button"
                size="xs"
                variant="outline"
                onClick={onTogglePlatformLayer}
                className="!min-h-10 !min-w-0 shrink-0 !px-2.5 !text-xs"
              >
                {hud.player.layer === 'platform' ? '地上へ' : 'ホームへ'}
              </Button>
            </>
          )}
        </div>
      )}

      {/* Virtual Joystick + Action Stack for Walk/FPV */}
      {isExplore && (showTouchPad ? (
        <div className="flex items-end justify-between gap-4">
          {/* Bottom-Left: Virtual Analog Joystick */}
          <div
            ref={padRef}
            role="application"
            aria-label="移動スティック"
            onPointerDown={(e) => {
              e.stopPropagation();
              if (pointerIdRef.current !== null) return;
              pointerIdRef.current = e.pointerId;
              e.currentTarget.setPointerCapture(e.pointerId);
              updateStick(e.clientX, e.clientY);
            }}
            onPointerMove={(e) => {
              if (pointerIdRef.current !== e.pointerId) return;
              e.stopPropagation();
              updateStick(e.clientX, e.clientY);
            }}
            onPointerUp={(e) => {
              if (pointerIdRef.current !== e.pointerId) return;
              e.stopPropagation();
              resetStick();
            }}
            onPointerCancel={(e) => {
              if (pointerIdRef.current !== e.pointerId) return;
              e.stopPropagation();
              resetStick();
            }}
            className="pointer-events-auto relative flex size-28 touch-none select-none items-center justify-center rounded-full border-2 border-solid-gray-536 bg-white/75 shadow-lg backdrop-blur-sm"
          >
            <div className="pointer-events-none absolute inset-3 rounded-full border border-dashed border-solid-gray-420" />
            <span className="pointer-events-none absolute top-1.5 text-[10px] font-bold text-solid-gray-600">
              移動
            </span>
            <div
              className="pointer-events-none size-11 rounded-full border-2 border-white bg-key-900 shadow-md"
              style={{
                transform: `translate(${knobOffset.x}px, ${knobOffset.y}px)`,
              }}
            />
          </div>

          {/* Bottom-Right: Gait & Jump Controls */}
          <div className="pointer-events-auto flex flex-col items-end gap-2">
            <div className="rounded-8 bg-white/85 px-2 py-0.5 text-[11px] font-mono font-bold text-solid-gray-800 shadow-sm backdrop-blur-sm">
              {hud.player.speedKmh.toFixed(1)} km/h
            </div>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                size="sm"
                variant={hud.player.gait === 'walk' ? 'outline' : 'solid-fill'}
                onClick={onCycleGait}
                className="!min-h-12 !min-w-[4.5rem] !rounded-full shadow-md"
              >
                {GAIT_LABELS[hud.player.gait]}
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={onJump}
                className="!min-h-12 !min-w-[4.5rem] !rounded-full bg-white/95 shadow-md"
              >
                跳ぶ
              </Button>
            </div>
          </div>
        </div>
      ) : (
        /* Desktop subtle speed & key hint pill */
        <div className="pointer-events-auto mx-auto hidden w-fit items-center gap-3 rounded-full border border-solid-gray-420 bg-white/90 px-4 py-1.5 text-xs text-solid-gray-700 shadow-sm backdrop-blur-sm md:flex">
          <span className="font-bold text-key-900">{GAIT_LABELS[hud.player.gait]}</span>
          <span className="font-mono font-bold">{hud.player.speedKmh.toFixed(1)} km/h</span>
          <span className="text-solid-gray-536">WASD: 移動 / Shift: 走る / Space: ジャンプ / ドラッグ: 視点</span>
        </div>
      ))}
    </div>
  );
}
