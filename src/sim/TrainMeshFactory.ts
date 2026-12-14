import * as THREE from 'three';
import type { TrainOperator } from '../data/timetable';

export interface TrainDimensions {
  carLengthM: number;
  carGapM: number;
  carWidthM: number;
  carHeightM: number;
}

const DIMS_BY_OPERATOR: Record<TrainOperator, TrainDimensions> = {
  hankyu: { carLengthM: 18.6, carGapM: 0.7, carWidthM: 2.82, carHeightM: 3.7 },
  hanshin: { carLengthM: 18.5, carGapM: 0.7, carWidthM: 2.8, carHeightM: 3.65 },
  sanyo: { carLengthM: 18.5, carGapM: 0.7, carWidthM: 2.8, carHeightM: 3.65 },
  shintetsu: { carLengthM: 17.8, carGapM: 0.7, carWidthM: 2.75, carHeightM: 3.6 },
  kobe_subway_6000: { carLengthM: 18.6, carGapM: 0.7, carWidthM: 2.8, carHeightM: 3.6 },
  kobe_subway_5000: { carLengthM: 15.6, carGapM: 0.65, carWidthM: 2.52, carHeightM: 3.15 },
};

export function getTrainDimensions(op: TrainOperator): TrainDimensions {
  return DIMS_BY_OPERATOR[op];
}

interface LiveryColors {
  body: number;
  roof: number;
  band: number;
  windowTint: number;
}

const LIVERIES: Record<TrainOperator, LiveryColors> = {
  hankyu: { body: 0x5c1d24, roof: 0xf4f0e6, band: 0xd9c2a3, windowTint: 0x1d2633 },
  hanshin: { body: 0xdfe4ea, roof: 0xcbd5e1, band: 0xf26522, windowTint: 0x1f2937 },
  sanyo: { body: 0xe2e8f0, roof: 0x94a3b8, band: 0xd92b2b, windowTint: 0x1e293b },
  shintetsu: { body: 0xf6f1e3, roof: 0x94a3b8, band: 0xb91c1c, windowTint: 0x1f2937 },
  kobe_subway_6000: { body: 0xf1f5f9, roof: 0xcbd5e1, band: 0x009944, windowTint: 0x1e293b },
  kobe_subway_5000: { body: 0xf8fafc, roof: 0xcbd5e1, band: 0x0077c8, windowTint: 0x1e293b },
};

export interface TrainConsistVisual {
  group: THREE.Group;
  cars: THREE.Group[];
  windowMaterials: THREE.MeshStandardMaterial[];
  operator: TrainOperator;
}

function createDestinationTexture(trainType: string, destinationName: string, badgeColor: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#111827';
    ctx.fillRect(0, 0, 256, 64);
    ctx.fillStyle = badgeColor;
    ctx.fillRect(4, 6, 98, 52);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 26px "Noto Sans JP", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(trainType.slice(0, 4), 53, 33);
    ctx.fillStyle = '#f9fafb';
    ctx.font = 'bold 24px "Noto Sans JP", sans-serif';
    ctx.fillText(destinationName.slice(0, 5), 178, 33);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Create an articulated multi-car train consist whose cars follow the curved track spline. */
export function createTrainConsist(
  operator: TrainOperator,
  carCount: number,
  trainType: string,
  destinationName: string,
  badgeColor: string,
): TrainConsistVisual {
  const dims = getTrainDimensions(operator);
  const livery = LIVERIES[operator];
  const group = new THREE.Group();
  const cars: THREE.Group[] = [];
  const windowMaterials: THREE.MeshStandardMaterial[] = [];

  const bodyMat = new THREE.MeshStandardMaterial({
    color: livery.body,
    roughness: 0.38,
    metalness: 0.25,
  });
  const roofMat = new THREE.MeshStandardMaterial({
    color: livery.roof,
    roughness: 0.55,
    metalness: 0.1,
  });
  const bandMat = new THREE.MeshStandardMaterial({
    color: livery.band,
    roughness: 0.4,
    metalness: 0.2,
  });
  const underMat = new THREE.MeshStandardMaterial({
    color: 0x1e2228,
    roughness: 0.85,
  });
  const winMat = new THREE.MeshStandardMaterial({
    color: livery.windowTint,
    roughness: 0.15,
    metalness: 0.6,
    emissive: new THREE.Color(0xffdfa8),
    emissiveIntensity: 0.18,
  });
  windowMaterials.push(winMat);

  const headLightMat = new THREE.MeshBasicMaterial({ color: 0xfff5cc });
  const tailLightMat = new THREE.MeshBasicMaterial({ color: 0xff2a2a });
  const destTex = createDestinationTexture(trainType, destinationName, badgeColor);
  const destMat = new THREE.MeshBasicMaterial({ map: destTex });

  const bodyGeo = new THREE.BoxGeometry(dims.carWidthM, dims.carHeightM - 0.7, dims.carLengthM);
  const roofGeo = new THREE.BoxGeometry(dims.carWidthM * 0.94, 0.28, dims.carLengthM * 0.98);
  const bandGeo = new THREE.BoxGeometry(dims.carWidthM + 0.04, 0.34, dims.carLengthM + 0.02);
  const underGeo = new THREE.BoxGeometry(dims.carWidthM * 0.84, 0.65, dims.carLengthM * 0.94);
  const winBandGeo = new THREE.BoxGeometry(dims.carWidthM + 0.03, 0.92, dims.carLengthM * 0.86);
  const acGeo = new THREE.BoxGeometry(1.4, 0.3, 3.6);
  const headGeo = new THREE.BoxGeometry(0.42, 0.24, 0.08);
  const destGeo = new THREE.PlaneGeometry(1.35, 0.34);

  for (let i = 0; i < carCount; i++) {
    const car = new THREE.Group();
    const isLead = i === 0;
    const isRear = i === carCount - 1;

    const under = new THREE.Mesh(underGeo, underMat);
    under.position.y = 0.48;
    car.add(under);

    const body = new THREE.Mesh(bodyGeo, bodyMat);
    body.position.y = 0.72 + (dims.carHeightM - 0.7) * 0.5;
    body.castShadow = true;
    body.receiveShadow = true;
    car.add(body);

    const roof = new THREE.Mesh(roofGeo, roofMat);
    roof.position.y = dims.carHeightM + 0.08;
    car.add(roof);

    // AC units on roof
    for (const zOff of [-dims.carLengthM * 0.24, dims.carLengthM * 0.24]) {
      const ac = new THREE.Mesh(acGeo, roofMat);
      ac.position.set(0, dims.carHeightM + 0.32, zOff);
      car.add(ac);
    }

    // Accent livery band
    const band = new THREE.Mesh(bandGeo, bandMat);
    band.position.y = dims.carHeightM * 0.42;
    car.add(band);

    // Side window ribbon
    const win = new THREE.Mesh(winBandGeo, winMat);
    win.position.y = dims.carHeightM * 0.68;
    car.add(win);

    // Front windshield & lights on lead car (+Z is forward in car local space via lookAt)
    if (isLead) {
      const frontWin = new THREE.Mesh(
        new THREE.BoxGeometry(dims.carWidthM * 0.82, 1.05, 0.08),
        winMat,
      );
      frontWin.position.set(0, dims.carHeightM * 0.66, dims.carLengthM * 0.5 + 0.02);
      car.add(frontWin);

      const destSign = new THREE.Mesh(destGeo, destMat);
      destSign.position.set(0, dims.carHeightM * 0.9, dims.carLengthM * 0.5 + 0.04);
      car.add(destSign);

      for (const lx of [-0.95, 0.95]) {
        const hl = new THREE.Mesh(headGeo, headLightMat);
        hl.position.set(lx, dims.carHeightM * 0.34, dims.carLengthM * 0.5 + 0.04);
        car.add(hl);
      }
    }

    if (isRear) {
      for (const lx of [-0.95, 0.95]) {
        const tl = new THREE.Mesh(headGeo, tailLightMat);
        tl.position.set(lx, dims.carHeightM * 0.34, -dims.carLengthM * 0.5 - 0.04);
        car.add(tl);
      }
    }

    cars.push(car);
    group.add(car);
  }

  return { group, cars, windowMaterials, operator };
}

export function disposeTrainConsist(visual: TrainConsistVisual): void {
  visual.group.traverse((obj) => {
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
