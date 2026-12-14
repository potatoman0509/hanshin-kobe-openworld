import * as THREE from 'three';
import {
  RAILWAY_ROUTES,
  sampleRoutePose,
  type RailwayRoute,
  type RoutePose,
} from '../data/routes';
import { LINE_GROUP_META, STATIONS, type StationDef } from '../data/stations';

function createStationSignTexture(station: StationDef): THREE.CanvasTexture {
  const meta = LINE_GROUP_META[station.lines[0]];
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 192;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, 512, 192);
    ctx.fillStyle = meta.colorHex;
    ctx.fillRect(0, 0, 512, 34);
    ctx.fillRect(0, 166, 512, 26);

    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 20px "Noto Sans JP", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`${station.code}  ${meta.label}`, 256, 17);

    ctx.fillStyle = '#111827';
    ctx.font = 'bold 54px "Noto Sans JP", sans-serif';
    ctx.fillText(station.name.slice(0, 8), 256, 86);

    ctx.fillStyle = '#4b5563';
    ctx.font = '24px "Noto Sans JP", sans-serif';
    ctx.fillText(station.romaji, 256, 138);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildRibbonGeometry(
  points: Array<{ x: number; y: number; z: number; rx: number; rz: number }>,
  halfWidth: number,
  yOffset: number,
): THREE.BufferGeometry {
  const count = points.length;
  const positions = new Float32Array(count * 2 * 3);
  const uvs = new Float32Array(count * 2 * 2);
  const indices: number[] = [];

  for (let i = 0; i < count; i++) {
    const p = points[i];
    const lx = p.x - p.rx * halfWidth;
    const lz = p.z - p.rz * halfWidth;
    const rx = p.x + p.rx * halfWidth;
    const rz = p.z + p.rz * halfWidth;

    const base = i * 6;
    positions[base] = lx;
    positions[base + 1] = p.y + yOffset;
    positions[base + 2] = lz;
    positions[base + 3] = rx;
    positions[base + 4] = p.y + yOffset;
    positions[base + 5] = rz;

    const uvBase = i * 4;
    uvs[uvBase] = 0;
    uvs[uvBase + 1] = i / Math.max(1, count - 1);
    uvs[uvBase + 2] = 1;
    uvs[uvBase + 3] = i / Math.max(1, count - 1);

    if (i < count - 1) {
      const a = i * 2;
      const b = i * 2 + 1;
      const c = (i + 1) * 2;
      const d = (i + 1) * 2 + 1;
      indices.push(a, c, b, b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds 3D double-track corridors, viaducts, river bridges, glowing underground tunnels,
 * 67 station platforms with canopies & authentic station nameplates, and street-level
 * subway entrance kiosks.
 */
export class RailwayBuilder {
  readonly group = new THREE.Group();
  private sampleGroundY: (x: number, z: number) => number;
  private tunnelMaterials: THREE.MeshStandardMaterial[] = [];

  constructor(sampleGroundY: (x: number, z: number) => number) {
    this.sampleGroundY = sampleGroundY;
    this.group.name = 'RailwayNetwork';
    this.buildAllRoutes();
    this.buildAllStations();
  }

  private buildAllRoutes(): void {
    const ballastMat = new THREE.MeshStandardMaterial({
      color: 0x5c5b57,
      roughness: 0.95,
    });
    const viaductMat = new THREE.MeshStandardMaterial({
      color: 0xc2c5cc,
      roughness: 0.85,
    });
    const bridgeMat = new THREE.MeshStandardMaterial({
      color: 0x456b5e,
      roughness: 0.55,
      metalness: 0.35,
    });
    const railMat = new THREE.MeshStandardMaterial({
      color: 0xd1d5db,
      roughness: 0.35,
      metalness: 0.85,
    });

    const pierTransforms: THREE.Matrix4[] = [];
    const tunnelRingTransforms: THREE.Matrix4[] = [];

    for (const route of RAILWAY_ROUTES) {
      this.buildRouteGeometry(
        route,
        ballastMat,
        viaductMat,
        bridgeMat,
        railMat,
        pierTransforms,
        tunnelRingTransforms,
      );
    }

    if (pierTransforms.length > 0) {
      const pierGeo = new THREE.BoxGeometry(2.8, 1, 1.8);
      pierGeo.translate(0, 0.5, 0);
      const piers = new THREE.InstancedMesh(pierGeo, viaductMat, pierTransforms.length);
      pierTransforms.forEach((m, i) => piers.setMatrixAt(i, m));
      piers.instanceMatrix.needsUpdate = true;
      this.group.add(piers);
    }

    if (tunnelRingTransforms.length > 0) {
      const ringGeo = new THREE.TorusGeometry(4.8, 0.14, 6, 16, Math.PI);
      const ringMat = new THREE.MeshBasicMaterial({ color: 0xfde68a });
      const rings = new THREE.InstancedMesh(ringGeo, ringMat, tunnelRingTransforms.length);
      tunnelRingTransforms.forEach((m, i) => rings.setMatrixAt(i, m));
      rings.instanceMatrix.needsUpdate = true;
      this.group.add(rings);
    }
  }

  private buildRouteGeometry(
    route: RailwayRoute,
    ballastMat: THREE.MeshStandardMaterial,
    viaductMat: THREE.MeshStandardMaterial,
    bridgeMat: THREE.MeshStandardMaterial,
    railMat: THREE.MeshStandardMaterial,
    pierTransforms: THREE.Matrix4[],
    tunnelRingTransforms: THREE.Matrix4[],
  ): void {
    const stepM = 35;
    const samples: Array<{
      pose: RoutePose;
      centerY: number;
      groundY: number;
    }> = [];

    for (let d = 0; d <= route.totalLengthM; d += stepM) {
      const pose = sampleRoutePose(route, d, 'outbound', this.sampleGroundY);
      const groundY = this.sampleGroundY(pose.centerX, pose.centerZ);
      samples.push({ pose, centerY: pose.y, groundY });
    }
    const endPose = sampleRoutePose(route, route.totalLengthM, 'outbound', this.sampleGroundY);
    samples.push({
      pose: endPose,
      centerY: endPose.y,
      groundY: this.sampleGroundY(endPose.centerX, endPose.centerZ),
    });

    const centerPts = samples.map((s) => ({
      x: s.pose.centerX,
      y: s.centerY,
      z: s.pose.centerZ,
      rx: s.pose.rightX,
      rz: s.pose.rightZ,
    }));

    // Track bed across entire route
    const bedGeo = buildRibbonGeometry(centerPts, 4.4, -0.08);
    const bedMesh = new THREE.Mesh(bedGeo, ballastMat);
    this.group.add(bedMesh);

    // Line-colored subtle guide strip down center so lines read clearly from aerial/X-Ray
    const guideMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(route.colorHex),
    });
    const guideGeo = buildRibbonGeometry(centerPts, 0.24, 0.04);
    this.group.add(new THREE.Mesh(guideGeo, guideMat));

    // Twin track rails (left and right tracks at +-2.05m, each with 2 rails +-0.72m)
    for (const trackOffset of [-2.05, 2.05]) {
      for (const railSide of [-0.72, 0.72]) {
        const railPts = samples.map((s) => ({
          x: s.pose.centerX + s.pose.rightX * (trackOffset + railSide),
          y: s.centerY,
          z: s.pose.centerZ + s.pose.rightZ * (trackOffset + railSide),
          rx: s.pose.rightX,
          rz: s.pose.rightZ,
        }));
        const railGeo = buildRibbonGeometry(railPts, 0.09, 0.09);
        this.group.add(new THREE.Mesh(railGeo, railMat));
      }
    }

    // Viaduct decks, bridge decks, piers, and underground tunnel shells
    const dummy = new THREE.Object3D();
    let tunnelPts: THREE.Vector3[] = [];

    const flushTunnel = () => {
      if (tunnelPts.length >= 2) {
        const curve = new THREE.CatmullRomCurve3(tunnelPts);
        const segs = Math.max(8, Math.min(240, tunnelPts.length * 2));
        const tubeGeo = new THREE.TubeGeometry(curve, segs, 5.2, 10, false);
        const tubeMat = new THREE.MeshStandardMaterial({
          color: new THREE.Color(route.colorHex).lerp(new THREE.Color(0x1e293b), 0.55),
          roughness: 0.7,
          transparent: true,
          opacity: 0.42,
          side: THREE.BackSide,
          depthWrite: false,
        });
        this.tunnelMaterials.push(tubeMat);
        const tube = new THREE.Mesh(tubeGeo, tubeMat);
        this.group.add(tube);
      }
      tunnelPts = [];
    };

    for (let i = 0; i < samples.length; i++) {
      const s = samples[i];
      if (s.pose.isUnderground) {
        tunnelPts.push(new THREE.Vector3(s.pose.centerX, s.centerY + 2.2, s.pose.centerZ));
        if (i % 4 === 0) {
          dummy.position.set(s.pose.centerX, s.centerY + 0.1, s.pose.centerZ);
          dummy.lookAt(
            s.pose.centerX + s.pose.forwardX * 10,
            s.centerY + 0.1,
            s.pose.centerZ + s.pose.forwardZ * 10,
          );
          dummy.scale.set(1, 1, 1);
          dummy.updateMatrix();
          tunnelRingTransforms.push(dummy.matrix.clone());
        }
      } else {
        flushTunnel();
        if (
          (s.pose.segmentType === 'elevated' || s.pose.segmentType === 'bridge') &&
          s.centerY - s.groundY > 2.2 &&
          i % 2 === 0
        ) {
          const pierHeight = Math.max(1, s.centerY - s.groundY - 0.1);
          dummy.position.set(s.pose.centerX, s.groundY, s.pose.centerZ);
          dummy.lookAt(
            s.pose.centerX + s.pose.forwardX * 10,
            s.groundY,
            s.pose.centerZ + s.pose.forwardZ * 10,
          );
          dummy.scale.set(s.pose.segmentType === 'bridge' ? 1.6 : 1, pierHeight, 1);
          dummy.updateMatrix();
          pierTransforms.push(dummy.matrix.clone());
        }
      }
    }
    flushTunnel();

    // Viaduct & bridge continuous deck strips
    const elevatedPts = samples
      .filter((s) => !s.pose.isUnderground && s.pose.segmentType === 'elevated')
      .map((s) => ({
        x: s.pose.centerX,
        y: s.centerY,
        z: s.pose.centerZ,
        rx: s.pose.rightX,
        rz: s.pose.rightZ,
      }));
    if (elevatedPts.length > 2) {
      // Build per contiguous segment
      this.addContiguousSegments(
        samples,
        (s) => !s.pose.isUnderground && s.pose.segmentType === 'elevated',
        4.9,
        -0.45,
        viaductMat,
      );
    }
    this.addContiguousSegments(
      samples,
      (s) => !s.pose.isUnderground && s.pose.segmentType === 'bridge',
      5.2,
      -0.35,
      bridgeMat,
    );
  }

  private addContiguousSegments(
    samples: Array<{ pose: RoutePose; centerY: number; groundY: number }>,
    pred: (s: { pose: RoutePose; centerY: number; groundY: number }) => boolean,
    halfWidth: number,
    yOffset: number,
    mat: THREE.Material,
  ): void {
    let run: Array<{ x: number; y: number; z: number; rx: number; rz: number }> = [];
    for (const s of samples) {
      if (pred(s)) {
        run.push({
          x: s.pose.centerX,
          y: s.centerY,
          z: s.pose.centerZ,
          rx: s.pose.rightX,
          rz: s.pose.rightZ,
        });
      } else {
        if (run.length >= 2) {
          this.group.add(new THREE.Mesh(buildRibbonGeometry(run, halfWidth, yOffset), mat));
        }
        run = [];
      }
    }
    if (run.length >= 2) {
      this.group.add(new THREE.Mesh(buildRibbonGeometry(run, halfWidth, yOffset), mat));
    }
  }

  private buildAllStations(): void {
    const platMat = new THREE.MeshStandardMaterial({ color: 0x9ca3af, roughness: 0.85 });
    const safetyMat = new THREE.MeshBasicMaterial({ color: 0xfacc15 });
    const canopyMat = new THREE.MeshStandardMaterial({
      color: 0xe2e8f0,
      roughness: 0.55,
      transparent: true,
      opacity: 0.88,
    });
    const kioskBaseMat = new THREE.MeshStandardMaterial({ color: 0xe5e7eb, roughness: 0.6 });

    const builtStations = new Set<string>();

    for (const route of RAILWAY_ROUTES) {
      for (const stop of route.stops) {
        if (builtStations.has(stop.station.id)) continue;
        builtStations.add(stop.station.id);

        const station = stop.station;
        const pose = sampleRoutePose(route, stop.distanceM, 'outbound', this.sampleGroundY);
        const groundY = this.sampleGroundY(station.world.x, station.world.z);
        const meta = LINE_GROUP_META[station.lines[0]];

        const stGroup = new THREE.Group();
        stGroup.position.set(pose.centerX, pose.y, pose.centerZ);
        stGroup.lookAt(
          pose.centerX + pose.forwardX * 10,
          pose.y,
          pose.centerZ + pose.forwardZ * 10,
        );

        const platLen = station.isMajorHub ? 150 : 115;
        const platW = 4.6;

        // Side platforms outside the two tracks (left & right at +-6.4m)
        for (const side of [-6.4, 6.4]) {
          const deck = new THREE.Mesh(new THREE.BoxGeometry(platW, 1.05, platLen), platMat);
          deck.position.set(side, 0.52, 0);
          deck.receiveShadow = true;
          stGroup.add(deck);

          const yellowLine = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.04, platLen - 2), safetyMat);
          yellowLine.position.set(side + (side > 0 ? -platW * 0.44 : platW * 0.44), 1.06, 0);
          stGroup.add(yellowLine);

          const roof = new THREE.Mesh(new THREE.BoxGeometry(platW + 0.6, 0.25, platLen * 0.72), canopyMat);
          roof.position.set(side, 4.4, 0);
          stGroup.add(roof);
        }

        // Authentic station signboard suspended above platform
        const signTex = createStationSignTexture(station);
        const signMat = new THREE.MeshBasicMaterial({ map: signTex, side: THREE.DoubleSide });
        const sign = new THREE.Mesh(new THREE.PlaneGeometry(7.2, 2.7), signMat);
        sign.position.set(0, 6.6, 0);
        stGroup.add(sign);

        this.group.add(stGroup);

        // Street-level subway / station entrance pavilion for underground stations
        if (station.structure === 'underground') {
          const entrance = new THREE.Group();
          entrance.position.set(station.world.x + 12, groundY, station.world.z + 12);

          const kiosk = new THREE.Mesh(new THREE.BoxGeometry(6.5, 3.2, 5.2), kioskBaseMat);
          kiosk.position.y = 1.6;
          kiosk.castShadow = true;
          entrance.add(kiosk);

          const roofBar = new THREE.Mesh(
            new THREE.BoxGeometry(7.1, 0.6, 5.8),
            new THREE.MeshStandardMaterial({ color: new THREE.Color(meta.colorHex), roughness: 0.4 }),
          );
          roofBar.position.y = 3.4;
          entrance.add(roofBar);

          const streetSign = new THREE.Mesh(new THREE.PlaneGeometry(5.2, 1.95), signMat);
          streetSign.position.set(0, 4.9, 0);
          entrance.add(streetSign);

          this.group.add(entrance);
        }
      }
    }
  }

  /** Helper to compute exact platform standing world coordinates for a station. */
  static getStationPlatformPose(
    station: StationDef,
    sampleGroundY: (x: number, z: number) => number,
  ): { x: number; y: number; z: number; yaw: number } {
    for (const route of RAILWAY_ROUTES) {
      const stop = route.stops.find((s) => s.station.id === station.id);
      if (stop) {
        const pose = sampleRoutePose(route, stop.distanceM, 'outbound', sampleGroundY);
        const px = pose.centerX + pose.rightX * 6.2;
        const pz = pose.centerZ + pose.rightZ * 6.2;
        const py = pose.y + 1.1;
        const yaw = Math.atan2(pose.forwardX, pose.forwardZ);
        return { x: px, y: py, z: pz, yaw };
      }
    }
    const gy = sampleGroundY(station.world.x, station.world.z);
    return { x: station.world.x, y: gy + station.elevationOffsetM + 1.1, z: station.world.z, yaw: 0 };
  }

  setXrayMode(enabled: boolean): void {
    for (const mat of this.tunnelMaterials) {
      mat.opacity = enabled ? 0.72 : 0.42;
      mat.needsUpdate = true;
    }
  }

  dispose(): void {
    this.group.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.geometry.dispose();
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const m of mats) {
          if ('map' in m && m.map instanceof THREE.Texture) {
            m.map.dispose();
          }
          m.dispose();
        }
      }
    });
  }
}

export { STATIONS };
