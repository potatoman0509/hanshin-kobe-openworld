import * as THREE from 'three';
import { CORRIDOR_WORLD_BOUNDS, isTileIntersectingCorridor } from '../geo/coverage';
import {
  latLngToTile,
  latLngToWorld,
  tileToWorldBounds,
  worldToLatLng,
} from '../geo/projection';

export type MapLayerType = 'seamlessphoto' | 'pale' | 'std';

interface TileEntry {
  key: string;
  z: number;
  x: number;
  y: number;
  mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshStandardMaterial>;
  demGrid: Float32Array | null;
  gridSize: number;
  lastUsedFrame: number;
  textureLayer: MapLayerType;
  disposed: boolean;
}

const GSI_DEM_URL = (z: number, x: number, y: number) =>
  `https://cyberjapandata.gsi.go.jp/xyz/dem_png/${z}/${x}/${y}.png`;

const GSI_TEX_URL = (layer: MapLayerType, z: number, x: number, y: number) => {
  const ext = layer === 'seamlessphoto' ? 'jpg' : 'png';
  return `https://cyberjapandata.gsi.go.jp/xyz/${layer}/${z}/${x}/${y}.${ext}`;
};

const ROKKO_MAIN = latLngToWorld(34.7777, 135.2637); // 931m
const MAYA_PEAK = latLngToWorld(34.7395, 135.2070); // 702m
const KABUTO_PEAK = latLngToWorld(34.7764, 135.3304); // 309m
const NAKAYAMA_PEAK = latLngToWorld(34.8420, 135.3650); // 478m
const TAKATORI_PEAK = latLngToWorld(34.6790, 135.1360); // 328m
const TANIGAMI_VALLEY = latLngToWorld(34.7630, 135.1700); // ~244m plateau north of Rokko
const SEISHIN_HILLS = latLngToWorld(34.6920, 135.0500); // ~95m Seishin / Gakuentoshi terrace
const BAY_CENTER = latLngToWorld(34.640, 135.300);

/**
 * Analytical fallback elevation (meters) across Osaka Plain, Mt. Rokko, Kita-ku (Tanigami),
 * Suma/Nishi-ku (Seishin-Yamate plateau), and Osaka Bay.
 */
export function sampleAnalyticalElevation(x: number, z: number): number {
  const gauss = (cx: number, cz: number, amp: number, sx: number, sz: number) => {
    const dx = (x - cx) / sx;
    const dz = (z - cz) / sz;
    return amp * Math.exp(-0.5 * (dx * dx + dz * dz));
  };

  let h = 3.5;
  h += gauss(ROKKO_MAIN.x, ROKKO_MAIN.z, 915, 3100, 1450);
  h += gauss(MAYA_PEAK.x, MAYA_PEAK.z, 680, 1850, 1200);
  h += gauss(KABUTO_PEAK.x, KABUTO_PEAK.z, 265, 1500, 1300);
  h += gauss(NAKAYAMA_PEAK.x, NAKAYAMA_PEAK.z, 420, 4200, 2100);
  h += gauss(TAKATORI_PEAK.x, TAKATORI_PEAK.z, 275, 1400, 1000);
  // North of Rokko (Tanigami basin ~244m)
  h += gauss(TANIGAMI_VALLEY.x, TANIGAMI_VALLEY.z, 200, 1750, 1450);
  // Western hills (Myodani ~ Sogo-Undokoen ~ Gakuentoshi ~ Seishin-Chuo 65..115m)
  h += gauss(SEISHIN_HILLS.x, SEISHIN_HILLS.z, 92, 5800, 3800);

  const latLng = worldToLatLng(x, z);
  const coastLat = 34.652 + Math.max(0, latLng.lng - 135.14) * 0.16;
  if (latLng.lat < coastLat - 0.008) {
    return 0;
  }
  const distFromBay = Math.hypot((x - BAY_CENTER.x) / 15000, (z - BAY_CENTER.z) / 5500);
  if (distFromBay < 0.85 && latLng.lat < coastLat) {
    return 0;
  }

  return Math.max(0.5, h);
}

/**
 * Dynamic GSI (Geospatial Information Authority of Japan) Terrain & Map Tile Manager
 * with an always-present analytical base mesh so the ground never renders blank.
 */
export class TerrainTileManager {
  readonly group = new THREE.Group();
  private tiles = new Map<string, TileEntry>();
  private loadingKeys = new Set<string>();
  private frameCounter = 0;
  private currentLayer: MapLayerType = 'seamlessphoto';
  private xrayMode = false;
  private maxConcurrentLoads: number;
  private maxCachedTiles: number;
  private tileZoom = 13;

  private baseMesh: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshStandardMaterial>;
  private baseMat: THREE.MeshStandardMaterial;

  constructor(isMobile = false) {
    this.group.name = 'TerrainTiles';
    this.maxConcurrentLoads = isMobile ? 6 : 10;
    this.maxCachedTiles = isMobile ? 28 : 54;
    this.baseMesh = this.createBaseFallbackTerrain();
    this.baseMat = this.baseMesh.material;
    this.group.add(this.baseMesh);
  }

  private createBaseFallbackTerrain(): THREE.Mesh<THREE.PlaneGeometry, THREE.MeshStandardMaterial> {
    const pad = 6000;
    const minX = CORRIDOR_WORLD_BOUNDS.minX - pad;
    const maxX = CORRIDOR_WORLD_BOUNDS.maxX + pad;
    const minZ = CORRIDOR_WORLD_BOUNDS.minZ - pad;
    const maxZ = CORRIDOR_WORLD_BOUNDS.maxZ + pad;

    const width = maxX - minX;
    const depth = maxZ - minZ;
    const cx = (minX + maxX) * 0.5;
    const cz = (minZ + maxZ) * 0.5;

    const segsX = 140;
    const segsZ = 100;
    const geo = new THREE.PlaneGeometry(width, depth, segsX, segsZ);
    geo.rotateX(-Math.PI / 2);

    const pos = geo.attributes.position as THREE.BufferAttribute;
    const colors = new Float32Array(pos.count * 3);

    for (let i = 0; i < pos.count; i++) {
      const wx = pos.getX(i) + cx;
      const wz = pos.getZ(i) + cz;
      const elev = sampleAnalyticalElevation(wx, wz);
      pos.setY(i, elev - 1.2); // slightly below GSI streamed tiles

      const c = new THREE.Color();
      if (elev < 1.0) {
        c.setRGB(0.14, 0.34, 0.52); // sea floor
      } else if (elev < 35) {
        c.setRGB(0.76, 0.77, 0.73); // urban coastal plain
      } else if (elev < 150) {
        c.setRGB(0.55, 0.66, 0.48); // foothills / western plateau
      } else {
        c.setRGB(0.28, 0.45, 0.27); // Rokko mountains
      }
      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;
    }

    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();

    const mat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.94,
      metalness: 0.02,
      transparent: this.xrayMode,
      opacity: this.xrayMode ? 0.34 : 1.0,
      depthWrite: !this.xrayMode,
    });

    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(cx, 0, cz);
    mesh.receiveShadow = true;
    mesh.name = 'BaseAnalyticalTerrain';
    return mesh;
  }

  setMapLayer(layer: MapLayerType): void {
    if (this.currentLayer === layer) return;
    this.currentLayer = layer;
    for (const entry of this.tiles.values()) {
      entry.textureLayer = layer;
      this.loadTileTexture(entry);
    }
  }

  getMapLayer(): MapLayerType {
    return this.currentLayer;
  }

  setXrayMode(enabled: boolean): void {
    this.xrayMode = enabled;
    const apply = (mat: THREE.MeshStandardMaterial) => {
      mat.transparent = enabled;
      mat.opacity = enabled ? 0.34 : 1.0;
      mat.depthWrite = !enabled;
      mat.needsUpdate = true;
    };
    apply(this.baseMat);
    for (const entry of this.tiles.values()) {
      apply(entry.mesh.material);
    }
  }

  getXrayMode(): boolean {
    return this.xrayMode;
  }

  /** Sample terrain elevation (m) at world (x, z), preferring loaded GSI DEM grids. */
  sampleElevationAt(x: number, z: number): number {
    for (const entry of this.tiles.values()) {
      if (!entry.demGrid) continue;
      const b = tileToWorldBounds(entry.z, entry.x, entry.y);
      if (x >= b.minX && x <= b.maxX && z >= b.minZ && z <= b.maxZ) {
        const u = Math.max(0, Math.min(1, (x - b.minX) / (b.maxX - b.minX)));
        const v = Math.max(0, Math.min(1, (z - b.minZ) / (b.maxZ - b.minZ)));
        const gs = entry.gridSize;
        const gx = u * (gs - 1);
        const gz = v * (gs - 1);
        const x0 = Math.floor(gx);
        const z0 = Math.floor(gz);
        const x1 = Math.min(gs - 1, x0 + 1);
        const z1 = Math.min(gs - 1, z0 + 1);
        const fx = gx - x0;
        const fz = gz - z0;

        const h00 = entry.demGrid[z0 * gs + x0];
        const h10 = entry.demGrid[z0 * gs + x1];
        const h01 = entry.demGrid[z1 * gs + x0];
        const h11 = entry.demGrid[z1 * gs + x1];

        const h0 = h00 + (h10 - h00) * fx;
        const h1 = h01 + (h11 - h01) * fx;
        return h0 + (h1 - h0) * fz;
      }
    }
    return sampleAnalyticalElevation(x, z);
  }

  updateAround(focusX: number, focusZ: number, cameraAltitudeM: number): void {
    this.frameCounter++;
    const latLng = worldToLatLng(focusX, focusZ);
    const centerTile = latLngToTile(latLng.lat, latLng.lng, this.tileZoom);

    const ring = cameraAltitudeM > 8000 ? 4 : cameraAltitudeM > 2000 ? 3 : 2;

    for (let dx = -ring; dx <= ring; dx++) {
      for (let dy = -ring; dy <= ring; dy++) {
        const tx = centerTile.x + dx;
        const ty = centerTile.y + dy;
        const key = `${this.tileZoom}/${tx}/${ty}`;

        const existing = this.tiles.get(key);
        if (existing) {
          existing.lastUsedFrame = this.frameCounter;
          continue;
        }
        if (this.loadingKeys.has(key)) continue;

        const bounds = tileToWorldBounds(this.tileZoom, tx, ty);
        if (!isTileIntersectingCorridor(bounds)) continue;
        if (this.loadingKeys.size >= this.maxConcurrentLoads) continue;

        this.spawnTile(this.tileZoom, tx, ty, key, bounds);
      }
    }

    // Evict oldest tiles if cache exceeds budget
    if (this.tiles.size > this.maxCachedTiles) {
      const sorted = Array.from(this.tiles.values()).sort(
        (a, b) => a.lastUsedFrame - b.lastUsedFrame,
      );
      const excess = this.tiles.size - this.maxCachedTiles;
      for (let i = 0; i < excess; i++) {
        const entry = sorted[i];
        entry.disposed = true;
        this.group.remove(entry.mesh);
        entry.mesh.geometry.dispose();
        entry.mesh.material.map?.dispose();
        entry.mesh.material.dispose();
        this.tiles.delete(entry.key);
      }
    }
  }

  private spawnTile(
    z: number,
    x: number,
    y: number,
    key: string,
    bounds: ReturnType<typeof tileToWorldBounds>,
  ): void {
    const gridSize = 33;
    const width = bounds.maxX - bounds.minX;
    const depth = bounds.maxZ - bounds.minZ;
    const cx = (bounds.minX + bounds.maxX) * 0.5;
    const cz = (bounds.minZ + bounds.maxZ) * 0.5;

    const geo = new THREE.PlaneGeometry(width, depth, gridSize - 1, gridSize - 1);
    geo.rotateX(-Math.PI / 2);

    const pos = geo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const wx = pos.getX(i) + cx;
      const wz = pos.getZ(i) + cz;
      pos.setY(i, sampleAnalyticalElevation(wx, wz));
    }
    geo.computeVertexNormals();

    const mat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.9,
      metalness: 0.02,
      transparent: this.xrayMode,
      opacity: this.xrayMode ? 0.34 : 1.0,
      depthWrite: !this.xrayMode,
    });

    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(cx, 0, cz);
    mesh.receiveShadow = true;

    const entry: TileEntry = {
      key,
      z,
      x,
      y,
      mesh,
      demGrid: null,
      gridSize,
      lastUsedFrame: this.frameCounter,
      textureLayer: this.currentLayer,
      disposed: false,
    };

    this.tiles.set(key, entry);
    this.group.add(mesh);

    this.loadingKeys.add(key);
    this.loadTileTexture(entry);
    this.loadDemElevation(entry).finally(() => {
      this.loadingKeys.delete(key);
    });
  }

  private loadTileTexture(entry: TileEntry): void {
    const url = GSI_TEX_URL(entry.textureLayer, entry.z, entry.x, entry.y);
    const loader = new THREE.TextureLoader();
    loader.setCrossOrigin('anonymous');
    loader.load(
      url,
      (tex) => {
        if (entry.disposed) {
          tex.dispose();
          return;
        }
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.anisotropy = 4;
        entry.mesh.material.map?.dispose();
        entry.mesh.material.map = tex;
        entry.mesh.material.color.setHex(0xffffff);
        entry.mesh.material.needsUpdate = true;
      },
      undefined,
      () => {
        // Offline or network blocked fallback: paint clean shaded tone
        if (!entry.disposed && !entry.mesh.material.map) {
          entry.mesh.material.color.setHex(0xcbd5c0);
          entry.mesh.material.needsUpdate = true;
        }
      },
    );
  }

  private async loadDemElevation(entry: TileEntry): Promise<void> {
    try {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = () => reject(new Error('DEM load error'));
        img.src = GSI_DEM_URL(entry.z, entry.x, entry.y);
      });

      if (entry.disposed) return;

      const canvas = document.createElement('canvas');
      canvas.width = 256;
      canvas.height = 256;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      ctx.drawImage(img, 0, 0);
      const data = ctx.getImageData(0, 0, 256, 256).data;
      const gs = entry.gridSize;
      const demGrid = new Float32Array(gs * gs);
      const pos = entry.mesh.geometry.attributes.position as THREE.BufferAttribute;

      for (let gz = 0; gz < gs; gz++) {
        const py = Math.min(255, Math.round((gz / (gs - 1)) * 255));
        for (let gx = 0; gx < gs; gx++) {
          const px = Math.min(255, Math.round((gx / (gs - 1)) * 255));
          const idx = (py * 256 + px) * 4;
          const r = data[idx];
          const g = data[idx + 1];
          const b = data[idx + 2];

          let h: number;
          if (r === 128 && g === 0 && b === 0) {
            h = 0; // GSI no-data sea pixel
          } else {
            const xVal = r * 65536 + g * 256 + b;
            h = xVal < 8388608 ? xVal * 0.01 : (xVal - 16777216) * 0.01;
          }

          demGrid[gz * gs + gx] = h;
          const vIdx = gz * gs + gx;
          if (vIdx < pos.count) {
            pos.setY(vIdx, h);
          }
        }
      }

      entry.demGrid = demGrid;
      pos.needsUpdate = true;
      entry.mesh.geometry.computeVertexNormals();
    } catch {
      // Keep analytical fallback elevation silently
    }
  }

  dispose(): void {
    for (const entry of this.tiles.values()) {
      entry.disposed = true;
      entry.mesh.geometry.dispose();
      entry.mesh.material.map?.dispose();
      entry.mesh.material.dispose();
    }
    this.tiles.clear();
    this.baseMesh.geometry.dispose();
    this.baseMat.dispose();
  }
}
