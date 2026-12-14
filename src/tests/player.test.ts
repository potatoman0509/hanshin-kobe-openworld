import { describe, expect, it } from 'vitest';
import { GAIT_SPEED_MS, computeNextAvatarMotion } from '../world/PlayerController';

describe('open-world avatar walk/run/jump physics', () => {
  it('moves forward at walk, run, and dash speeds relative to camera yaw', () => {
    const start = { x: 0, y: 5, z: 0, vy: 0, yaw: 0, isGrounded: true };

    const walked = computeNextAvatarMotion(
      start,
      { moveForward: 1, moveRight: 0, cameraYaw: 0, jumpPressed: false, shiftHeld: false, gait: 'walk' },
      5,
      0.05,
    );
    expect(walked.speedMs).toBeCloseTo(GAIT_SPEED_MS.walk, 4);
    expect(walked.z).toBeLessThan(0); // North is -Z

    const ran = computeNextAvatarMotion(
      start,
      { moveForward: 1, moveRight: 0, cameraYaw: 0, jumpPressed: false, shiftHeld: true, gait: 'walk' },
      5,
      0.05,
    );
    expect(ran.effectiveGait).toBe('run');
    expect(ran.speedMs).toBeCloseTo(GAIT_SPEED_MS.run, 4);

    const dashed = computeNextAvatarMotion(
      start,
      { moveForward: 1, moveRight: 0, cameraYaw: 0, jumpPressed: false, shiftHeld: false, gait: 'dash' },
      5,
      0.05,
    );
    expect(dashed.speedMs).toBeCloseTo(GAIT_SPEED_MS.dash, 4);
  });

  it('launches jump when grounded and lands cleanly on terrain/platform floor', () => {
    let state = { x: 0, y: 10, z: 0, vy: 0, yaw: 0, isGrounded: true };

    const jumped = computeNextAvatarMotion(
      state,
      { moveForward: 0, moveRight: 0, cameraYaw: 0, jumpPressed: true, shiftHeld: false, gait: 'walk' },
      10,
      0.02,
    );
    expect(jumped.isGrounded).toBe(false);
    expect(jumped.y).toBeGreaterThan(10);
    expect(jumped.vy).toBeGreaterThan(6);

    // Step forward until landing back on groundY = 10
    state = { ...jumped };
    for (let i = 0; i < 60; i++) {
      const next = computeNextAvatarMotion(
        state,
        { moveForward: 0, moveRight: 0, cameraYaw: 0, jumpPressed: false, shiftHeld: false, gait: 'walk' },
        10,
        0.02,
      );
      state = { ...next };
    }
    expect(state.isGrounded).toBe(true);
    expect(state.y).toBeCloseTo(10, 3);
  });
});
