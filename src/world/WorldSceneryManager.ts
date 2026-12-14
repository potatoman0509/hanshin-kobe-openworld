import * as THREE from 'three';
import { RAILWAY_ROUTES, sampleRoutePose } from '../data/routes';
import { STATIONS } from '../data/stations';
import { getNearestStation, isPointInCorridor } from '../geo/coverage';
import { latLngToWorld } from '../geo/projection';
import { sampleAnalyticalElevation } from './TerrainTileManager';

function seededRandom(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/**
 * Renders procedural 3D urban buildings, park greenery, Osaka Bay water, streetlights,
 * and 12 iconic landmarks across the Hanshin-Kobe corridor at 60fps via InstancedMesh.
 */
export class WorldSceneryManager {
  readonly group = new THREE.Group();
  private urbanGroup = new THREE.Group();
  private landmarksGroup = new THREE.Group();
  private buildingMat: THREE.MeshStandardMaterial;
  private lampBulbMat: THREE.MeshStandardMaterial;
  private seaMesh: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshStandardMaterial>;
  private hepWheel: THREE.Group | null = null;
  private mosaicWheel: THREE.Group | null = null;
  private portTowerMat: THREE.MeshStandardMaterial | null = null;
  private visible = true;

  constructor(
    getElevation: (x: number, z: number) => number = sampleAnalyticalElevation,
    isMobile = false,
  ) {
    this.group.name = 'WorldScenery';
    this.urbanGroup.name = 'UrbanBuildings';
    this.landmarksGroup.name = 'Landmarks';

    this.buildingMat = new THREE.MeshStandardMaterial({
      color: 0xd9dde2,
      roughness: 0.78,
      metalness: 0.08,
      emissive: new THREE.Color(0xffdfa0),
      emissiveIntensity: 0.0,
    });

    this.lampBulbMat = new THREE.MeshStandardMaterial({
      color: 0xfff8dc,
      emissive: new THREE.Color(0xffcf70),
      emissiveIntensity: 0.0,
    });

    // Osaka Bay / Kobe Harbor water surface
    const bayCenter = latLngToWorld(34.62, 135.26);
    const seaGeo = new THREE.PlaneGeometry(95000, 38000);
    seaGeo.rotateX(-Math.PI / 2);
    const seaMat = new THREE.MeshStandardMaterial({
      color: 0x164e73,
      roughness: 0.28,
      metalness: 0.45,
      transparent: true,
      opacity: 0.9,
    });
    this.seaMesh = new THREE.Mesh(seaGeo, seaMat);
    this.seaMesh.position.set(bayCenter.x, 0.25, bayCenter.z);
    this.group.add(this.seaMesh);

    this.buildUrbanInstances(getElevation, isMobile);
    this.buildGreeneryAndLamps(getElevation, isMobile);
    this.buildLandmarks(getElevation);

    this.group.add(this.urbanGroup);
    this.group.add(this.landmarksGroup);
  }

  private buildTrackKeepoutPoints(getElevation: (x: number, z: number) => number): Array<{ x: number; z: number }> {
    const pts: Array<{ x: number; z: number }> = [];
    for (const route of RAILWAY_ROUTES) {
      for (let d = 0; d <= route.totalLengthM; d += 55) {
        const pose = sampleRoutePose(route, d, 'outbound', getElevation);
        if (!pose.isUnderground) {
          pts.push({ x: pose.centerX, z: pose.centerZ });
        }
      }
    }
    return pts;
  }

  private buildUrbanInstances(
    getElevation: (x: number, z: number) => number,
    isMobile: boolean,
  ): void {
    const keepout = this.buildTrackKeepoutPoints(getElevation);
    const densityScale = isMobile ? 0.55 : 1.0;

    const transforms: Array<{
      x: number;
      y: number;
      z: number;
      w: number;
      h: number;
      d: number;
      rotY: number;
      color: THREE.Color;
    }> = [];

    const rand = seededRandom(20261214);
    const palette = [
      new THREE.Color(0xd7dbe0),
      new THREE.Color(0xc8ced6),
      new THREE.Color(0xdfd8cc),
      new THREE.Color(0xb8c2cc),
      new THREE.Color(0xe3e5e8),
    ];

    for (const station of STATIONS) {
      const count = Math.round((45 + station.urbanDensity * 95) * densityScale);
      const maxRadius = 1900 + station.urbanDensity * 1400;

      for (let i = 0; i < count; i++) {
        const r = Math.pow(rand(), 1.3) * maxRadius;
        if (r < 70) continue;

        const angle = rand() * Math.PI * 2;
        const wx = station.world.x + Math.cos(angle) * r;
        const wz = station.world.z + Math.sin(angle) * r;

        if (!isPointInCorridor(wx, wz)) continue;
        const elev = getElevation(wx, wz);
        if (elev < 1.3 || elev > 265) continue;

        // Avoid steep Rokko ridges while keeping Tanigami (244m) & Seishin plateau (80-110m)
        const nearSt = getNearestStation(wx, wz);
        if (nearSt.distanceM < 55) continue;
        if (elev > 155 && nearSt.station.id !== 'tanigami') continue;

        // Keep surface/elevated track strips clear
        let nearTrack = false;
        for (let k = 0; k < keepout.length; k += 2) {
          const kp = keepout[k];
          if (Math.abs(wx - kp.x) < 28 && Math.abs(wz - kp.z) < 28) {
            nearTrack = true;
            break;
          }
        }
        if (nearTrack) continue;

        const cbd = station.urbanDensity * Math.max(0.15, 1.0 - r / (maxRadius * 0.92));
        const isTower = cbd > 0.62 && rand() < 0.16;

        const w = isTower ? 22 + rand() * 26 : 12 + rand() * 18;
        const d = isTower ? 22 + rand() * 26 : 12 + rand() * 18;
        const h = isTower
          ? 42 + rand() * 90 * station.urbanDensity
          : 7 + rand() * (14 + cbd * 28);

        transforms.push({
          x: wx,
          y: elev,
          z: wz,
          w,
          h,
          d,
          rotY: Math.floor(rand() * 4) * (Math.PI / 2) + (rand() - 0.5) * 0.12,
          color: palette[Math.floor(rand() * palette.length)],
        });
      }
    }

    const geo = new THREE.BoxGeometry(1, 1, 1);
    geo.translate(0, 0.5, 0);
    const mesh = new THREE.InstancedMesh(geo, this.buildingMat, transforms.length);
    mesh.castShadow = !isMobile;
    mesh.receiveShadow = true;

    const dummy = new THREE.Object3D();
    for (let i = 0; i < transforms.length; i++) {
      const t = transforms[i];
      dummy.position.set(t.x, t.y - 0.5, t.z);
      dummy.rotation.set(0, t.rotY, 0);
      dummy.scale.set(t.w, t.h, t.d);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      mesh.setColorAt(i, t.color);
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;

    this.urbanGroup.add(mesh);
  }

  private buildGreeneryAndLamps(
    getElevation: (x: number, z: number) => number,
    isMobile: boolean,
  ): void {
    const rand = seededRandom(88421);
    const treeCount = isMobile ? 650 : 1200;

    const trunkGeo = new THREE.CylinderGeometry(0.28, 0.42, 3.2, 6);
    trunkGeo.translate(0, 1.6, 0);
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5c4033, roughness: 0.9 });

    const crownGeo = new THREE.DodecahedronGeometry(2.6, 0);
    crownGeo.translate(0, 4.6, 0);
    const crownMat = new THREE.MeshStandardMaterial({ color: 0x2f6f3e, roughness: 0.85 });

    const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, treeCount);
    const crowns = new THREE.InstancedMesh(crownGeo, crownMat, treeCount);

    const dummy = new THREE.Object3D();
    let placed = 0;
    for (let i = 0; i < treeCount * 2 && placed < treeCount; i++) {
      const st = STATIONS[Math.floor(rand() * STATIONS.length)];
      const r = 38 + rand() * 520;
      const angle = rand() * Math.PI * 2;
      const wx = st.world.x + Math.cos(angle) * r;
      const wz = st.world.z + Math.sin(angle) * r;
      const elev = getElevation(wx, wz);
      if (elev < 1.1) continue;

      const s = 0.75 + rand() * 0.75;
      dummy.position.set(wx, elev - 0.1, wz);
      dummy.rotation.set(0, rand() * Math.PI * 2, 0);
      dummy.scale.set(s, s, s);
      dummy.updateMatrix();
      trunks.setMatrixAt(placed, dummy.matrix);
      crowns.setMatrixAt(placed, dummy.matrix);
      placed++;
    }
    trunks.count = placed;
    crowns.count = placed;
    trunks.instanceMatrix.needsUpdate = true;
    crowns.instanceMatrix.needsUpdate = true;

    this.urbanGroup.add(trunks);
    this.urbanGroup.add(crowns);

    // Streetlight poles near major hub stations
    const hubs = STATIONS.filter((s) => s.isMajorHub);
    const lampCount = hubs.length * 6;
    const poleGeo = new THREE.CylinderGeometry(0.12, 0.16, 5.2, 6);
    poleGeo.translate(0, 2.6, 0);
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.6 });
    const bulbGeo = new THREE.SphereGeometry(0.32, 8, 8);
    bulbGeo.translate(0, 5.3, 0);

    const poles = new THREE.InstancedMesh(poleGeo, poleMat, lampCount);
    const bulbs = new THREE.InstancedMesh(bulbGeo, this.lampBulbMat, lampCount);

    let li = 0;
    for (const hub of hubs) {
      for (let k = 0; k < 6; k++) {
        const ang = (k / 6) * Math.PI * 2;
        const wx = hub.world.x + Math.cos(ang) * 26;
        const wz = hub.world.z + Math.sin(ang) * 26;
        const elev = getElevation(wx, wz);
        dummy.position.set(wx, elev, wz);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        poles.setMatrixAt(li, dummy.matrix);
        bulbs.setMatrixAt(li, dummy.matrix);
        li++;
      }
    }
    poles.instanceMatrix.needsUpdate = true;
    bulbs.instanceMatrix.needsUpdate = true;

    this.urbanGroup.add(poles);
    this.urbanGroup.add(bulbs);
  }

  private buildLandmarks(getElevation: (x: number, z: number) => number): void {
    // 1. HEP FIVE Red Ferris Wheel (Osaka Umeda)
    const hepPos = latLngToWorld(34.7042, 135.5003);
    const hepY = getElevation(hepPos.x, hepPos.z);
    const hepGroup = new THREE.Group();
    hepGroup.position.set(hepPos.x, hepY, hepPos.z);
    const hepBase = new THREE.Mesh(
      new THREE.BoxGeometry(58, 34, 42),
      new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.6 }),
    );
    hepBase.position.y = 17;
    hepGroup.add(hepBase);
    const hepWheel = this.createFerrisWheel(34, 0xdc2626);
    hepWheel.position.set(0, 68, 0);
    hepGroup.add(hepWheel);
    this.hepWheel = hepWheel;
    this.landmarksGroup.add(hepGroup);

    // 2. Kobe Port Tower (Meriken Park)
    const ptPos = latLngToWorld(34.6826, 135.1867);
    const ptY = Math.max(1.5, getElevation(ptPos.x, ptPos.z));
    this.portTowerMat = new THREE.MeshStandardMaterial({
      color: 0xdc2626,
      roughness: 0.35,
      metalness: 0.3,
      emissive: new THREE.Color(0x991b1b),
      emissiveIntensity: 0.1,
    });
    const ptGroup = new THREE.Group();
    ptGroup.position.set(ptPos.x, ptY, ptPos.z);
    const lowerWaist = new THREE.Mesh(
      new THREE.CylinderGeometry(5.5, 11.5, 58, 12, 1, true),
      this.portTowerMat,
    );
    lowerWaist.position.y = 29;
    ptGroup.add(lowerWaist);
    const upperWaist = new THREE.Mesh(
      new THREE.CylinderGeometry(11.0, 5.5, 36, 12, 1, true),
      this.portTowerMat,
    );
    upperWaist.position.y = 76;
    ptGroup.add(upperWaist);
    const obsDeck = new THREE.Mesh(
      new THREE.CylinderGeometry(12.2, 10.2, 9, 16),
      new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.25 }),
    );
    obsDeck.position.y = 97;
    ptGroup.add(obsDeck);
    const spire = new THREE.Mesh(
      new THREE.CylinderGeometry(0.4, 1.2, 16, 8),
      this.portTowerMat,
    );
    spire.position.y = 109;
    ptGroup.add(spire);
    this.landmarksGroup.add(ptGroup);

    // 3. Kobe Maritime Museum White Space-Frame Roof
    const mmPos = latLngToWorld(34.6824, 135.1886);
    const mmY = Math.max(1.5, getElevation(mmPos.x, mmPos.z));
    const mmMesh = new THREE.Mesh(
      new THREE.ConeGeometry(34, 24, 4),
      new THREE.MeshStandardMaterial({
        color: 0xf8fafc,
        roughness: 0.4,
        wireframe: true,
      }),
    );
    mmMesh.position.set(mmPos.x, mmY + 14, mmPos.z);
    this.landmarksGroup.add(mmMesh);

    // 4. Harborland Mosaic Ferris Wheel
    const hwPos = latLngToWorld(34.6788, 135.1835);
    const hwY = Math.max(1.5, getElevation(hwPos.x, hwPos.z));
    const hwGroup = new THREE.Group();
    hwGroup.position.set(hwPos.x, hwY, hwPos.z);
    const hwStand = new THREE.Mesh(
      new THREE.CylinderGeometry(3, 8, 28, 6),
      new THREE.MeshStandardMaterial({ color: 0x475569 }),
    );
    hwStand.position.y = 14;
    hwGroup.add(hwStand);
    const mosaicWheel = this.createFerrisWheel(24, 0xf59e0b);
    mosaicWheel.position.set(0, 32, 0);
    hwGroup.add(mosaicWheel);
    this.mosaicWheel = mosaicWheel;
    this.landmarksGroup.add(hwGroup);

    // 5. Shin-Nagata Tetsujin-28 Monument (Giant Cobalt-Blue Robot Statue!)
    const t28Pos = latLngToWorld(34.6558, 135.1445);
    const t28Y = getElevation(t28Pos.x, t28Pos.z);
    const t28Group = new THREE.Group();
    t28Group.position.set(t28Pos.x, t28Y, t28Pos.z);
    const blueMetal = new THREE.MeshStandardMaterial({
      color: 0x1d4ed8,
      roughness: 0.35,
      metalness: 0.5,
    });
    const legL = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 2.0, 8, 10), blueMetal);
    legL.position.set(-2.3, 4, 0);
    const legR = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 2.0, 8, 10), blueMetal);
    legR.position.set(2.3, 4, 0);
    const torso = new THREE.Mesh(new THREE.CylinderGeometry(3.8, 3.3, 6.8, 12), blueMetal);
    torso.position.y = 11.2;
    const head = new THREE.Mesh(new THREE.SphereGeometry(2.1, 12, 12), blueMetal);
    head.position.y = 16.0;
    const armL = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.3, 6.2, 8), blueMetal);
    armL.position.set(-4.6, 11.5, 1.2);
    armL.rotation.x = -0.5;
    const armR = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.3, 6.2, 8), blueMetal);
    armR.position.set(4.6, 12.2, -0.5);
    armR.rotation.z = -0.35;
    t28Group.add(legL, legR, torso, head, armL, armR);
    this.landmarksGroup.add(t28Group);

    // 6. Noevir Stadium Kobe (Misaki-Koen)
    const nvPos = latLngToWorld(34.6567, 135.1689);
    const nvY = getElevation(nvPos.x, nvPos.z);
    const stadium = new THREE.Mesh(
      new THREE.TorusGeometry(68, 18, 10, 28),
      new THREE.MeshStandardMaterial({ color: 0x991b1b, roughness: 0.5 }),
    );
    stadium.rotation.x = Math.PI / 2;
    stadium.position.set(nvPos.x, nvY + 12, nvPos.z);
    this.landmarksGroup.add(stadium);

    // 7. Hotto Motto Field Kobe (Sogo-Undokoen)
    const hmPos = latLngToWorld(34.6805, 135.0736);
    const hmY = getElevation(hmPos.x, hmPos.z);
    const baseballField = new THREE.Mesh(
      new THREE.CylinderGeometry(75, 78, 14, 24, 1, true),
      new THREE.MeshStandardMaterial({ color: 0xe2e8f0, side: THREE.DoubleSide }),
    );
    baseballField.position.set(hmPos.x, hmY + 7, hmPos.z);
    const grassInfield = new THREE.Mesh(
      new THREE.CircleGeometry(72, 24),
      new THREE.MeshStandardMaterial({ color: 0x16a34a }),
    );
    grassInfield.rotation.x = -Math.PI / 2;
    grassInfield.position.set(hmPos.x, hmY + 0.5, hmPos.z);
    this.landmarksGroup.add(baseballField, grassInfield);

    // 8. Takarazuka Grand Theater (Orange Terracotta Roof)
    const tzPos = latLngToWorld(34.8070, 135.3463);
    const tzY = getElevation(tzPos.x, tzPos.z);
    const tzHall = new THREE.Mesh(
      new THREE.BoxGeometry(78, 22, 54),
      new THREE.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.7 }),
    );
    tzHall.position.set(tzPos.x, tzY + 11, tzPos.z);
    const tzRoof = new THREE.Mesh(
      new THREE.ConeGeometry(46, 14, 4),
      new THREE.MeshStandardMaterial({ color: 0xea580c, roughness: 0.6 }),
    );
    tzRoof.rotation.y = Math.PI / 4;
    tzRoof.position.set(tzPos.x, tzY + 29, tzPos.z);
    this.landmarksGroup.add(tzHall, tzRoof);

    // 9. Hankyu Nishinomiya Gardens
    const ngPos = latLngToWorld(34.7445, 135.3595);
    const ngY = getElevation(ngPos.x, ngPos.z);
    const ngBox = new THREE.Mesh(
      new THREE.BoxGeometry(115, 26, 95),
      new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.6 }),
    );
    ngBox.position.set(ngPos.x, ngY + 13, ngPos.z);
    this.landmarksGroup.add(ngBox);
  }

  private createFerrisWheel(radius: number, rimColor: number): THREE.Group {
    const g = new THREE.Group();
    const rim = new THREE.Mesh(
      new THREE.TorusGeometry(radius, 1.4, 8, 32),
      new THREE.MeshStandardMaterial({
        color: rimColor,
        emissive: new THREE.Color(rimColor),
        emissiveIntensity: 0.28,
      }),
    );
    g.add(rim);
    const spokeGeo = new THREE.BoxGeometry(0.7, radius * 2, 0.7);
    const spokeMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0 });
    for (let i = 0; i < 6; i++) {
      const sp = new THREE.Mesh(spokeGeo, spokeMat);
      sp.rotation.z = (i * Math.PI) / 6;
      g.add(sp);
    }
    return g;
  }

  setVisible(visible: boolean): void {
    this.visible = visible;
    this.urbanGroup.visible = visible;
    this.landmarksGroup.visible = visible;
  }

  getVisible(): boolean {
    return this.visible;
  }

  update(dt: number, nightFactor: number): void {
    if (this.hepWheel) this.hepWheel.rotation.z += dt * 0.14;
    if (this.mosaicWheel) this.mosaicWheel.rotation.z -= dt * 0.18;

    this.buildingMat.emissiveIntensity = nightFactor * 0.35;
    this.lampBulbMat.emissiveIntensity = nightFactor * 1.4;
    if (this.portTowerMat) {
      this.portTowerMat.emissiveIntensity = 0.1 + nightFactor * 0.9;
    }
  }

  dispose(): void {
    this.group.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.geometry.dispose();
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        mats.forEach((m) => m.dispose());
      }
    });
  }
}
