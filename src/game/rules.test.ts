import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createInitialSimState,
  evaluateGateCollision,
  stepGameSim,
  getNextUpcomingGate,
  calculateGatePoints,
  normalizedHeightToWorldY,
} from './rules';
import { GAME_WORLD, SOLFEGE_SCALE } from '../config/constants';

test('Initial game spawns sequential Do-Re-Mi-Fa-So-La-Ti-Do gates at rising heights', () => {
  const sim = createInitialSimState(0, 'playing');
  assert.equal(sim.gates.length, 8);
  assert.deepEqual(
    sim.gates.map((g) => g.syllable),
    ['Do', 'Re', 'Mi', 'Fa', 'So', 'La', 'Ti', 'Do'],
  );

  for (let i = 1; i < sim.gates.length; i++) {
    assert.ok(
      sim.gates[i].cutoutWorldY > sim.gates[i - 1].cutoutWorldY,
      `Gate ${i} (${sim.gates[i].syllable}) should be higher than gate ${i - 1}`,
    );
    assert.ok(
      sim.gates[i].z < sim.gates[i - 1].z,
      `Gate ${i} should be further down the road than gate ${i - 1}`,
    );
  }
});

test('Collision passes when ball aligns with cutout and blocks when too high or too low', () => {
  const miGate = {
    cutoutWorldY: normalizedHeightToWorldY(SOLFEGE_SCALE[2].normalizedHeight),
    cutoutRadius: GAME_WORLD.CUTOUT_RADIUS,
  };

  assert.equal(
    evaluateGateCollision(miGate.cutoutWorldY, GAME_WORLD.BALL_RADIUS, miGate).passed,
    true,
  );
  assert.equal(
    evaluateGateCollision(miGate.cutoutWorldY + 1.35, GAME_WORLD.BALL_RADIUS, miGate).passed,
    false,
  );
  assert.equal(
    evaluateGateCollision(miGate.cutoutWorldY - 1.35, GAME_WORLD.BALL_RADIUS, miGate).passed,
    false,
  );
});

test('Mismatched pitch stays blocked forever without crashing, then passes immediately once pitch matches', () => {
  const sim = createInitialSimState(0, 'playing');
  // Place first "Do" gate just ahead of the ball
  sim.gates[0].z = -1.2;

  // Sing way too high (High Do) for 5 full seconds
  const highY = SOLFEGE_SCALE[7].normalizedHeight;
  sim.ballNormalizedY = highY;
  sim.ballWorldY = normalizedHeightToWorldY(highY);

  for (let step = 0; step < 120; step++) {
    stepGameSim(sim, {
      dt: 0.04,
      hasActivePitch: true,
      targetNormalizedY: highY,
    });
  }

  // Must stay in 'playing' forever (never crashes) and stay blocked at gate 0
  assert.equal(sim.phase, 'playing');
  assert.equal(sim.isBlocked, true);
  assert.equal(sim.blockedDirection, 'too-high');
  assert.ok(sim.blockedDuration > 3.5);
  assert.equal(sim.gates[0].status, 'upcoming');

  const firstGate = sim.gates[0];
  // Now lower voice to match "Do" — ball must unblock and glide through cleanly!
  const doY = SOLFEGE_SCALE[0].normalizedHeight;
  for (let step = 0; step < 20; step++) {
    stepGameSim(sim, {
      dt: 0.04,
      hasActivePitch: true,
      targetNormalizedY: doY,
    });
  }

  assert.equal(sim.phase, 'playing');
  assert.equal(sim.isBlocked, false);
  assert.equal(firstGate.status, 'passed');
  assert.equal(sim.gatesCleared, 1);
  assert.equal(sim.score, calculateGatePoints(1, 1));
});

test('Completing all 8 notes triggers octave completion and speed increase', () => {
  const sim = createInitialSimState(0, 'playing');
  for (let i = 0; i < 7; i++) {
    sim.gates[i].status = 'passed';
    sim.gates[i].z = 4 + i;
  }
  const highDoGate = sim.gates[7];
  highDoGate.z = -0.35;
  sim.ballNormalizedY = highDoGate.cutoutNormalizedY;
  sim.ballWorldY = highDoGate.cutoutWorldY;

  const initialSpeed = sim.speed;
  stepGameSim(sim, {
    dt: 0.04,
    hasActivePitch: true,
    targetNormalizedY: highDoGate.cutoutNormalizedY,
  });

  assert.equal(sim.lastEvent, 'octave');
  assert.equal(sim.octavesCompleted, 1);
  assert.ok(sim.speed > initialSpeed);
  assert.ok(getNextUpcomingGate(sim) !== null);
});
