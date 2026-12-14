import { useEffect, useRef, useState } from 'react';
import { STATIONS } from './data/stations';
import { ExplorerDrawer } from './ui/ExplorerDrawer';
import { TopBar } from './ui/TopBar';
import { TouchControls } from './ui/TouchControls';
import { SimulatorEngine, type HudSnapshot } from './world/SimulatorEngine';

const INITIAL_HUD: HudSnapshot = {
  simTimeSec: 12 * 3600 + 15 * 60,
  timeScale: 1,
  scheduleKind: 'weekday',
  cameraMode: 'walk',
  rideSubMode: 'cab',
  player: {
    x: 0,
    y: 5,
    z: 0,
    yaw: 0,
    speedMs: 0,
    speedKmh: 0,
    gait: 'run',
    layer: 'street',
    isGrounded: true,
    platformStationId: null,
    nearestStation: STATIONS[0],
    nearestStationDistM: 0,
    nearbyTrain: null,
    boardedTripId: null,
  },
  boardedTrain: null,
  activeTrains: [],
  xrayMode: false,
  sceneryVisible: true,
  mapLayer: 'seamlessphoto',
  audioEnabled: false,
  graphicsPreset: 'auto',
};

export function App() {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<SimulatorEngine | null>(null);

  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [showTouchAlways, setShowTouchAlways] = useState(false);
  const [isTouchViewport, setIsTouchViewport] = useState(
    () => typeof window !== 'undefined' && (window.innerWidth < 768 || window.matchMedia('(pointer: coarse)').matches),
  );

  useEffect(() => {
    const updateTouch = () => {
      setIsTouchViewport(
        window.innerWidth < 768 || window.matchMedia('(pointer: coarse)').matches,
      );
    };
    window.addEventListener('resize', updateTouch);
    return () => window.removeEventListener('resize', updateTouch);
  }, []);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const engine = new SimulatorEngine(el, (snap) => {
      setHud(snap);
    });
    engineRef.current = engine;

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  useEffect(() => {
    engineRef.current?.setAllowMovement(!drawerOpen);
  }, [drawerOpen]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
      const eng = engineRef.current;
      if (!eng) return;

      if (e.code === 'KeyV') {
        eng.cycleExploreCameraMode();
      } else if (e.code === 'KeyX') {
        eng.setXrayMode(!hud.xrayMode);
      } else if (e.code === 'KeyM') {
        setDrawerOpen((o) => !o);
      } else if (e.code === 'KeyE') {
        if (hud.boardedTrain) {
          eng.alightTrain();
        } else if (hud.player.nearbyTrain) {
          eng.boardTrain(hud.player.nearbyTrain.tripId);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [hud.xrayMode, hud.boardedTrain, hud.player.nearbyTrain]);

  const showTouchPad = isTouchViewport || showTouchAlways;

  return (
    <main className="relative h-[100dvh] w-full overflow-hidden bg-solid-gray-900">
      <div
        ref={containerRef}
        className="h-full w-full"
        aria-label="阪神・神戸 沿線3Dオープンワールドビューポート"
      />

      <TopBar
        hud={hud}
        drawerOpen={drawerOpen}
        onCycleCamera={() => engineRef.current?.cycleExploreCameraMode()}
        onToggleXray={() => engineRef.current?.setXrayMode(!hud.xrayMode)}
        onToggleDrawer={() => setDrawerOpen((o) => !o)}
      />

      <TouchControls
        hud={hud}
        showTouchPad={showTouchPad}
        drawerOpen={drawerOpen}
        onJoystickChange={(jx, jy) => engineRef.current?.setVirtualJoystick(jx, jy)}
        onCycleGait={() => engineRef.current?.cycleGait()}
        onJump={() => engineRef.current?.triggerJump()}
        onTogglePlatformLayer={() => {
          const eng = engineRef.current;
          if (!eng) return;
          if (hud.player.layer === 'platform') {
            eng.warpToStationStreet(hud.player.nearestStation.id);
          } else {
            eng.warpToStationPlatform(hud.player.nearestStation.id);
          }
        }}
        onBoardTrain={(id) => engineRef.current?.boardTrain(id)}
        onAlightTrain={() => engineRef.current?.alightTrain()}
        onSetRideSubMode={(sub) => engineRef.current?.setRideSubMode(sub)}
      />

      <ExplorerDrawer
        open={drawerOpen}
        hud={hud}
        showTouchAlways={showTouchAlways}
        onClose={() => setDrawerOpen(false)}
        onWarpStationStreet={(id) => {
          engineRef.current?.warpToStationStreet(id);
          if (isTouchViewport) setDrawerOpen(false);
        }}
        onWarpStationPlatform={(id) => {
          engineRef.current?.warpToStationPlatform(id);
          if (isTouchViewport) setDrawerOpen(false);
        }}
        onWarpLandmark={(id) => {
          engineRef.current?.warpToLandmark(id);
          if (isTouchViewport) setDrawerOpen(false);
        }}
        onWarpWorldPoint={(x, z) => {
          engineRef.current?.warpToWorldPoint(x, z);
          if (isTouchViewport) setDrawerOpen(false);
        }}
        onBoardTrain={(tripId) => {
          engineRef.current?.boardTrain(tripId);
          setDrawerOpen(false);
        }}
        onSetScheduleKind={(kind) => engineRef.current?.setScheduleKind(kind)}
        onSetTimeScale={(scale) => engineRef.current?.setTimeScale(scale)}
        onSetSimTimeSec={(sec) => engineRef.current?.setSimTimeSec(sec)}
        onJumpJstNow={() => engineRef.current?.setTimeToJstNow()}
        onSetMapLayer={(layer) => engineRef.current?.setMapLayer(layer)}
        onToggleXray={(v) => engineRef.current?.setXrayMode(v)}
        onToggleScenery={(v) => engineRef.current?.setSceneryVisible(v)}
        onToggleAudio={(v) => engineRef.current?.setAudioEnabled(v)}
        onToggleTouchAlways={setShowTouchAlways}
        onSetGraphicsPreset={(p) => engineRef.current?.setGraphicsPreset(p)}
      />
    </main>
  );
}

export default App;
