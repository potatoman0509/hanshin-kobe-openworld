import { Button, ChipLabel } from '../components/dads';
import { formatClockHHMMSS } from '../data/timetable';
import type { HudSnapshot } from '../world/SimulatorEngine';

interface TopBarProps {
  hud: HudSnapshot;
  drawerOpen: boolean;
  onCycleCamera: () => void;
  onToggleXray: () => void;
  onToggleDrawer: () => void;
}

const CAMERA_LABEL: Record<HudSnapshot['cameraMode'], string> = {
  walk: '三人称',
  fpv: '一人称',
  ride: '車窓切替',
  aerial: '俯瞰',
};

export function TopBar({
  hud,
  drawerOpen,
  onCycleCamera,
  onToggleXray,
  onToggleDrawer,
}: TopBarProps) {
  const clock = formatClockHHMMSS(hud.simTimeSec);
  const scheduleTag = hud.scheduleKind === 'weekday' ? '平日' : '土休';

  const locationText = hud.boardedTrain
    ? `${hud.boardedTrain.trainType} ${hud.boardedTrain.destinationName}行`
    : `${hud.player.nearestStation.name} (${Math.round(hud.player.nearestStationDistM)}m)`;

  return (
    <header className="pointer-events-none fixed inset-x-0 top-0 z-20 px-2 sm:px-4 safe-top">
      <div className="pointer-events-auto mx-auto flex max-w-7xl items-center justify-between gap-2 rounded-12 border border-solid-gray-420 bg-white/95 px-2.5 py-2 shadow-md backdrop-blur-sm sm:px-4">
        {/* Left: Clock + Location */}
        <div className="flex min-w-0 items-center gap-1.5 sm:gap-2.5">
          <div className="flex shrink-0 items-center gap-1">
            <time
              dateTime={clock}
              className="font-mono text-sm font-bold tracking-tight text-solid-gray-900 sm:text-base"
            >
              {clock}
            </time>
            <ChipLabel
              variant="filled-1"
              color={hud.scheduleKind === 'weekday' ? 'blue' : 'orange'}
              className="!min-h-6 !px-1.5 !py-0 !text-xs"
            >
              {scheduleTag}
            </ChipLabel>
            {hud.timeScale !== 1 && (
              <ChipLabel
                variant="filled-2"
                color="gray"
                className="!min-h-6 !px-1.5 !py-0 !text-xs"
              >
                {hud.timeScale === 0 ? '停止' : `${hud.timeScale}x`}
              </ChipLabel>
            )}
          </div>

          <div className="min-w-0 truncate text-xs font-medium text-solid-gray-800 sm:text-sm">
            {hud.boardedTrain ? '🚃 ' : '📍 '}
            {locationText}
          </div>
        </div>

        {/* Right: Quick DADS Actions */}
        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          <Button
            type="button"
            variant="outline"
            size="xs"
            onClick={onCycleCamera}
            aria-label="視点を切り替え"
            className="!min-h-9 !min-w-0 !px-2.5 !text-xs sm:!text-sm"
          >
            {CAMERA_LABEL[hud.cameraMode]}
          </Button>

          <Button
            type="button"
            variant={hud.xrayMode ? 'solid-fill' : 'outline'}
            size="xs"
            onClick={onToggleXray}
            aria-pressed={hud.xrayMode}
            className="hidden sm:flex !min-h-9 !min-w-0 !px-2.5 !text-sm"
          >
            地下透過
          </Button>

          <Button
            type="button"
            variant={drawerOpen ? 'outline' : 'solid-fill'}
            size="xs"
            onClick={onToggleDrawer}
            aria-expanded={drawerOpen}
            className="!min-h-9 !min-w-0 !px-3 !text-xs sm:!text-sm"
          >
            {drawerOpen ? '閉じる' : 'メニュー'}
          </Button>
        </div>
      </div>
    </header>
  );
}
