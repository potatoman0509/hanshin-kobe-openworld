import * as THREE from 'three';

/**
 * Controls sky color, atmospheric fog, directional sun position, and night factor
 * continuously based on the simulated time of day.
 */
export class EnvironmentManager {
  private scene: THREE.Scene;
  private sunLight: THREE.DirectionalLight;
  private hemiLight: THREE.HemisphereLight;
  private ambientLight: THREE.AmbientLight;
  private fog: THREE.FogExp2;
  private nightFactor = 0;

  constructor(scene: THREE.Scene) {
    this.scene = scene;

    this.scene.background = new THREE.Color(0x9bd0f5);
    this.fog = new THREE.FogExp2(0xcde3f5, 0.000042);
    this.scene.fog = this.fog;

    this.ambientLight = new THREE.AmbientLight(0xdce8f7, 0.55);
    this.scene.add(this.ambientLight);

    this.hemiLight = new THREE.HemisphereLight(0xc9e4ff, 0x5c685a, 0.85);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xfff4de, 1.55);
    this.sunLight.position.set(4500, 7000, 3200);
    this.sunLight.castShadow = false;
    this.scene.add(this.sunLight);
  }

  getNightFactor(): number {
    return this.nightFactor;
  }

  update(simTimeSec: number): void {
    const hours = ((simTimeSec / 3600) % 24 + 24) % 24;

    // Day elevation curve: 0 at 06:00 and 18:30, peak 1 at 12:15
    const dayPhase = ((hours - 6) / 12.5) * Math.PI;
    const sunElev = Math.sin(dayPhase);
    const clampedSun = Math.max(-0.4, sunElev);

    const sunAngleX = Math.cos(dayPhase) * 9000;
    const sunAngleY = Math.max(500, clampedSun * 11000);
    this.sunLight.position.set(sunAngleX, sunAngleY, 4500);

    // Compute night factor: 0 in full day, 1 at night
    if (hours >= 7 && hours <= 17) {
      this.nightFactor = 0;
    } else if (hours > 17 && hours < 19.5) {
      this.nightFactor = (hours - 17) / 2.5;
    } else if (hours > 5 && hours < 7) {
      this.nightFactor = (7 - hours) / 2;
    } else {
      this.nightFactor = 1;
    }

    const isDusk = hours >= 16.7 && hours <= 19.2;
    const isDawn = hours >= 5.2 && hours <= 7.2;

    const skyColor = new THREE.Color();
    if (this.nightFactor > 0.85) {
      skyColor.setHex(0x0b162a);
    } else if (isDusk || isDawn) {
      skyColor.setHex(0xd98a5b).lerp(new THREE.Color(0x1b2646), this.nightFactor * 0.7);
    } else {
      skyColor.setHex(0x9bd0f5);
    }

    if (this.scene.background instanceof THREE.Color) {
      this.scene.background.copy(skyColor);
    }
    this.fog.color.copy(skyColor);
    this.fog.density = this.nightFactor > 0.8 ? 0.000055 : 0.000038;

    this.sunLight.intensity = Math.max(0.2, 1.6 * (1 - this.nightFactor * 0.85));
    this.sunLight.color.setHex(isDusk || isDawn ? 0xffb16e : 0xfff5e4);
    this.hemiLight.intensity = 0.85 - this.nightFactor * 0.55;
    this.ambientLight.intensity = 0.55 - this.nightFactor * 0.25;
  }
}
