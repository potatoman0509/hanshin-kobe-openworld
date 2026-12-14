/**
 * Lightweight Web Audio synthesizer for footsteps and train ride VVVF + joint clack soundscape.
 * Safe against browser autoplay restrictions: remains silent until explicitly enabled.
 */
export class WorldAudioEngine {
  private ctx: AudioContext | null = null;
  private enabled = false;
  private vvvfOsc: OscillatorNode | null = null;
  private vvvfGain: GainNode | null = null;
  private lastJointDist = 0;

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (enabled) {
      this.ensureContext();
      if (this.ctx?.state === 'suspended') {
        void this.ctx.resume();
      }
    } else if (this.vvvfGain && this.ctx) {
      this.vvvfGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.05);
    }
  }

  isEnabled(): boolean {
    return this.enabled;
  }

  private ensureContext(): void {
    if (this.ctx) return;
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    this.ctx = new AudioCtx();

    this.vvvfOsc = this.ctx.createOscillator();
    this.vvvfOsc.type = 'triangle';
    this.vvvfGain = this.ctx.createGain();
    this.vvvfGain.gain.value = 0;
    this.vvvfOsc.connect(this.vvvfGain);
    this.vvvfGain.connect(this.ctx.destination);
    this.vvvfOsc.start();
  }

  playFootstep(running: boolean): void {
    if (!this.enabled) return;
    this.ensureContext();
    if (!this.ctx || this.ctx.state !== 'running') return;

    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(running ? 145 : 115, now);
    osc.frequency.exponentialRampToValueAtTime(48, now + 0.06);
    gain.gain.setValueAtTime(running ? 0.055 : 0.035, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.065);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.07);
  }

  playBellChime(): void {
    if (!this.enabled) return;
    this.ensureContext();
    if (!this.ctx || this.ctx.state !== 'running') return;

    const now = this.ctx.currentTime;
    const freqs = [587.33, 783.99];
    freqs.forEach((f, idx) => {
      if (!this.ctx) return;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, now + idx * 0.14);
      g.gain.setValueAtTime(0.05, now + idx * 0.14);
      g.gain.exponentialRampToValueAtTime(0.0005, now + idx * 0.14 + 0.45);
      osc.connect(g);
      g.connect(this.ctx.destination);
      osc.start(now + idx * 0.14);
      osc.stop(now + idx * 0.14 + 0.46);
    });
  }

  updateTrainRide(speedKmh: number, distanceM: number, isRiding: boolean): void {
    if (!this.enabled || !this.ctx || !this.vvvfOsc || !this.vvvfGain) return;
    if (this.ctx.state !== 'running') return;

    const now = this.ctx.currentTime;
    if (!isRiding || speedKmh < 1) {
      this.vvvfGain.gain.setTargetAtTime(0, now, 0.06);
      return;
    }

    // Realistic VVVF pitch ramp
    const pitch = speedKmh < 35 ? 160 + speedKmh * 9 : 280 + (speedKmh - 35) * 4.5;
    this.vvvfOsc.frequency.setTargetAtTime(pitch, now, 0.05);
    this.vvvfGain.gain.setTargetAtTime(0.022, now, 0.08);

    // Rail joint click every 25m
    if (Math.abs(distanceM - this.lastJointDist) >= 25) {
      this.lastJointDist = distanceM;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(95, now);
      g.gain.setValueAtTime(0.018, now);
      g.gain.exponentialRampToValueAtTime(0.0005, now + 0.03);
      osc.connect(g);
      g.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 0.035);
    }
  }

  dispose(): void {
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
  }
}
