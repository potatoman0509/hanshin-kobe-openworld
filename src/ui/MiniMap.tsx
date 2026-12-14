import { useEffect, useRef } from 'react';
import { RAILWAY_ROUTES } from '../data/routes';
import { STATIONS } from '../data/stations';
import { CORRIDOR_WORLD_BOUNDS } from '../geo/coverage';
import type { ActiveTrainState } from '../sim/TimetableEngine';

interface MiniMapProps {
  playerX: number;
  playerZ: number;
  cameraYaw: number;
  activeTrains: ActiveTrainState[];
  onWarpToWorld: (x: number, z: number) => void;
}

export function MiniMap({
  playerX,
  playerZ,
  cameraYaw,
  activeTrains,
  onWarpToWorld,
}: MiniMapProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const pad = 2500;
  const minX = CORRIDOR_WORLD_BOUNDS.minX - pad;
  const maxX = CORRIDOR_WORLD_BOUNDS.maxX + pad;
  const minZ = CORRIDOR_WORLD_BOUNDS.minZ - pad;
  const maxZ = CORRIDOR_WORLD_BOUNDS.maxZ + pad;

  const worldToCanvas = (wx: number, wz: number, w: number, h: number) => {
    const u = (wx - minX) / (maxX - minX);
    const v = (wz - minZ) / (maxZ - minZ);
    return { cx: u * w, cy: v * h };
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const cssW = canvas.clientWidth || 340;
    const cssH = canvas.clientHeight || 240;
    canvas.width = Math.round(cssW * dpr);
    canvas.height = Math.round(cssH * dpr);

    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Background
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(0, 0, cssW, cssH);

    // Subtle Osaka Bay water shading on southern edge
    ctx.fillStyle = '#e0f2fe';
    ctx.fillRect(0, cssH * 0.72, cssW, cssH * 0.28);

    // Draw 6 routes
    for (const route of RAILWAY_ROUTES) {
      ctx.beginPath();
      ctx.strokeStyle = route.colorHex;
      ctx.lineWidth = 2.4;
      route.waypoints.forEach((wp, i) => {
        const { cx, cy } = worldToCanvas(wp.world.x, wp.world.z, cssW, cssH);
        if (i === 0) ctx.moveTo(cx, cy);
        else ctx.lineTo(cx, cy);
      });
      ctx.stroke();
    }

    // Draw stations
    for (const st of STATIONS) {
      const { cx, cy } = worldToCanvas(st.world.x, st.world.z, cssW, cssH);
      ctx.beginPath();
      ctx.arc(cx, cy, st.isMajorHub ? 3.4 : 2.0, 0, Math.PI * 2);
      ctx.fillStyle = st.isMajorHub ? '#111827' : '#ffffff';
      ctx.fill();
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 1;
      ctx.stroke();
    }

    // Draw live trains
    for (const tr of activeTrains) {
      const { cx, cy } = worldToCanvas(tr.pose.x, tr.pose.z, cssW, cssH);
      ctx.beginPath();
      ctx.arc(cx, cy, 3.2, 0, Math.PI * 2);
      ctx.fillStyle = tr.trainTypeColor;
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1;
      ctx.stroke();
    }

    // Draw player position & heading cone
    const p = worldToCanvas(playerX, playerZ, cssW, cssH);
    ctx.save();
    ctx.translate(p.cx, p.cy);
    ctx.rotate(-cameraYaw);
    ctx.beginPath();
    ctx.moveTo(0, -10);
    ctx.lineTo(-5, 4);
    ctx.lineTo(5, 4);
    ctx.closePath();
    ctx.fillStyle = '#0044cc';
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.restore();
  }, [playerX, playerZ, cameraYaw, activeTrains, minX, maxX, minZ, maxZ]);

  const handleTap = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const u = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const v = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
    const wx = minX + u * (maxX - minX);
    const wz = minZ + v * (maxZ - minZ);
    onWarpToWorld(wx, wz);
  };

  return (
    <canvas
      ref={canvasRef}
      onClick={handleTap}
      aria-label="沿線広域ミニマップ（タップで移動）"
      className="h-56 w-full cursor-crosshair rounded-8 border border-solid-gray-420 bg-white sm:h-64"
    />
  );
}
