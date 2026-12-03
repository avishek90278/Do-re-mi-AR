import { GAME_WORLD, SOLFEGE_SCALE, ScaleNoteDef } from '../config/constants';

export type GamePhase = 'title' | 'playing' | 'paused';

export type GateStatus = 'upcoming' | 'passed';

export interface GateEntity {
  id: number;
  noteIndex: number;
  syllable: string;
  semitones: number;
  octaveRound: number;
  accentHex: string;
  z: number;
  cutoutNormalizedY: number;
  cutoutWorldY: number;
  cutoutRadius: number;
  status: GateStatus;
}

export interface GameSimState {
  phase: GamePhase;
  ballNormalizedY: number;
  targetNormalizedY: number;
  ballWorldY: number;
  ballVelocityY: number;
  roadOffset: number;
  speed: number;
  score: number;
  bestScore: number;
  streak: number;
  maxStreak: number;
  gatesCleared: number;
  octavesCompleted: number;
  isBlocked: boolean;
  blockedDirection: 'none' | 'too-high' | 'too-low';
  blockedDuration: number;
  knockCooldown: number;
  cameraTrauma: number;
  nextGateSpawnId: number;
  gates: GateEntity[];
  lastEvent: 'none' | 'pass' | 'octave' | 'block-knock';
  lastEventNote: string;
  lastEventSemitones: number;
}

export function normalizedHeightToWorldY(normalizedY: number): number {
  const clamped = Math.max(0, Math.min(1, normalizedY));
  return (
    GAME_WORLD.MIN_BALL_Y +
    clamped * (GAME_WORLD.MAX_BALL_Y - GAME_WORLD.MIN_BALL_Y)
  );
}

export function createGateEntity(
  id: number,
  noteIndex: number,
  octaveRound: number,
  z: number,
): GateEntity {
  const note: ScaleNoteDef = SOLFEGE_SCALE[noteIndex % SOLFEGE_SCALE.length];
  const cutoutWorldY = normalizedHeightToWorldY(note.normalizedHeight);
  const radiusReduction = Math.min(0.12, (octaveRound - 1) * 0.03);
  return {
    id,
    noteIndex: note.index,
    syllable: note.syllable,
    semitones: note.semitones,
    octaveRound,
    accentHex: note.accentHex,
    z,
    cutoutNormalizedY: note.normalizedHeight,
    cutoutWorldY,
    cutoutRadius: GAME_WORLD.CUTOUT_RADIUS - radiusReduction,
    status: 'upcoming',
  };
}

export function createInitialSimState(bestScore = 0, phase: GamePhase = 'title'): GameSimState {
  const gates: GateEntity[] = [];
  for (let i = 0; i < 8; i++) {
    gates.push(
      createGateEntity(
        i + 1,
        i,
        1,
        GAME_WORLD.FIRST_GATE_Z - i * GAME_WORLD.GATE_SPACING_Z,
      ),
    );
  }

  const startNormalizedY = SOLFEGE_SCALE[0].normalizedHeight;
  return {
    phase,
    ballNormalizedY: startNormalizedY,
    targetNormalizedY: startNormalizedY,
    ballWorldY: normalizedHeightToWorldY(startNormalizedY),
    ballVelocityY: 0,
    roadOffset: 0,
    speed: GAME_WORLD.BASE_FORWARD_SPEED,
    score: 0,
    bestScore,
    streak: 0,
    maxStreak: 0,
    gatesCleared: 0,
    octavesCompleted: 0,
    isBlocked: false,
    blockedDirection: 'none',
    blockedDuration: 0,
    knockCooldown: 0,
    cameraTrauma: 0,
    nextGateSpawnId: 9,
    gates,
    lastEvent: 'none',
    lastEventNote: 'Do',
    lastEventSemitones: 0,
  };
}

export function evaluateGateCollision(
  ballWorldY: number,
  ballRadius: number,
  gate: Pick<GateEntity, 'cutoutWorldY' | 'cutoutRadius'>,
): { passed: boolean; deltaY: number; clearance: number } {
  const deltaY = ballWorldY - gate.cutoutWorldY;
  // Forgiving vocal clearance: ball center must lie inside cutout radius minus 52% of ball radius
  const allowedOffset = Math.max(0.26, gate.cutoutRadius - ballRadius * 0.52);
  const absDelta = Math.abs(deltaY);
  return {
    passed: absDelta <= allowedOffset,
    deltaY,
    clearance: allowedOffset - absDelta,
  };
}

export function calculateGatePoints(streak: number, octaveRound: number): number {
  const streakMultiplier = 1 + Math.min(3, Math.floor((streak - 1) / 4)) * 0.5;
  const roundBonus = (octaveRound - 1) * 25;
  return Math.round((100 + roundBonus) * streakMultiplier);
}

/**
 * Exponential frame-rate-independent damping helper.
 */
export function dampValue(current: number, target: number, lambda: number, dt: number): number {
  return current + (target - current) * (1 - Math.exp(-lambda * dt));
}

export interface StepInput {
  dt: number;
  hasActivePitch: boolean;
  targetNormalizedY: number | null;
}

/**
 * Advances simulation state by clamped dt.
 * Non-crashing viral filter mechanic: if the player's vocal pitch does not align
 * with the upcoming wooden barrier's cutout, the ball gently stops against the wall
 * and waits indefinitely until the player matches the target pitch to pass through!
 */
export function stepGameSim(state: GameSimState, input: StepInput): GameSimState {
  const dt = Math.min(Math.max(input.dt, 0), 0.05);
  state.lastEvent = 'none';

  // Camera trauma and knock cooldown decay smoothly in real dt
  state.cameraTrauma = Math.max(0, state.cameraTrauma - dt * 2.5);
  state.knockCooldown = Math.max(0, state.knockCooldown - dt);

  if (state.phase === 'title') {
    state.isBlocked = false;
    state.blockedDirection = 'none';
    state.blockedDuration = 0;
    state.roadOffset = (state.roadOffset + dt * 3.8) % 1000;
    const previewNorm = 0.08 + 0.14 * (0.5 + 0.5 * Math.sin(state.roadOffset * 0.65));
    state.ballNormalizedY = dampValue(state.ballNormalizedY, previewNorm, 6, dt);
    state.ballWorldY = normalizedHeightToWorldY(state.ballNormalizedY);
    return state;
  }

  if (state.phase !== 'playing') {
    return state;
  }

  // Smooth ball vertical pitch control (strictly controlled by vocal Hz)
  const desiredNorm =
    input.hasActivePitch && input.targetNormalizedY !== null
      ? Math.max(0, Math.min(1, input.targetNormalizedY))
      : SOLFEGE_SCALE[0].normalizedHeight;

  state.targetNormalizedY = desiredNorm;
  const prevWorldY = state.ballWorldY;
  const lambda = input.hasActivePitch
    ? GAME_WORLD.PITCH_DAMPING_LAMBDA
    : GAME_WORLD.GRAVITY_RETURN_LAMBDA;
  state.ballNormalizedY = dampValue(state.ballNormalizedY, desiredNorm, lambda, dt);
  state.ballWorldY = normalizedHeightToWorldY(state.ballNormalizedY);
  state.ballVelocityY = dt > 0.0001 ? (state.ballWorldY - prevWorldY) / dt : 0;

  // Front face of the wooden gate relative to the ball's front edge
  const stopPlaneZ =
    GAME_WORLD.BALL_Z - (GAME_WORLD.WALL_THICKNESS * 0.5 + GAME_WORLD.BALL_RADIUS + 0.06);
  const nextGate = getNextUpcomingGate(state);

  let desiredDz = state.speed * dt;
  let nowBlocked = false;
  let blockDir: 'none' | 'too-high' | 'too-low' = 'none';

  if (nextGate) {
    const projectedZ = nextGate.z + desiredDz;
    // Check if gate is arriving at or resting right against the ball's front edge
    if (projectedZ >= stopPlaneZ && nextGate.z <= GAME_WORLD.BALL_Z + 0.2) {
      const check = evaluateGateCollision(state.ballWorldY, GAME_WORLD.BALL_RADIUS, nextGate);
      if (check.passed) {
        // Pitch matches cutout! Unblock and pass cleanly through the hole
        state.isBlocked = false;
        state.blockedDirection = 'none';
        state.blockedDuration = 0;

        if (projectedZ >= GAME_WORLD.BALL_Z - 0.15) {
          nextGate.status = 'passed';
          state.streak += 1;
          state.maxStreak = Math.max(state.maxStreak, state.streak);
          state.gatesCleared += 1;
          state.score += calculateGatePoints(state.streak, nextGate.octaveRound);
          state.bestScore = Math.max(state.bestScore, state.score);
          state.lastEventNote = nextGate.syllable;
          state.lastEventSemitones = nextGate.semitones;

          if (nextGate.noteIndex === SOLFEGE_SCALE.length - 1) {
            state.octavesCompleted += 1;
            state.speed = Math.min(
              GAME_WORLD.MAX_FORWARD_SPEED,
              GAME_WORLD.BASE_FORWARD_SPEED +
                state.octavesCompleted * GAME_WORLD.SPEED_INCREMENT_PER_OCTAVE,
            );
            state.lastEvent = 'octave';
          } else {
            state.lastEvent = 'pass';
          }
        }
      } else {
        // Pitch doesn't match cutout: stop flush at the wooden wall and wait forever (never crashes!)
        nowBlocked = true;
        blockDir = check.deltaY > 0 ? 'too-high' : 'too-low';
        desiredDz = Math.max(0, stopPlaneZ - nextGate.z);
        state.streak = 0;

        if (!state.isBlocked && state.knockCooldown <= 0) {
          state.cameraTrauma = 0.38;
          state.knockCooldown = 0.55;
          state.lastEvent = 'block-knock';
          state.lastEventNote = nextGate.syllable;
          state.lastEventSemitones = nextGate.semitones;
        }
      }
    }
  }

  state.isBlocked = nowBlocked;
  state.blockedDirection = blockDir;
  state.blockedDuration = nowBlocked ? state.blockedDuration + dt : 0;

  // Advance road & all gates by desiredDz (0 when pressed against the wooden wall)
  if (desiredDz > 0) {
    state.roadOffset = (state.roadOffset + desiredDz) % 1000;
    for (const gate of state.gates) {
      gate.z += desiredDz;
    }
  }

  // Recycle passed gates behind the camera into the next sequential musical note
  let farthestZ = 0;
  for (const gate of state.gates) {
    if (gate.z < farthestZ) farthestZ = gate.z;
  }

  for (let i = 0; i < state.gates.length; i++) {
    if (state.gates[i].z > 7.5) {
      const nextId = state.nextGateSpawnId;
      state.nextGateSpawnId += 1;
      const noteIndex = (nextId - 1) % SOLFEGE_SCALE.length;
      const octaveRound = Math.floor((nextId - 1) / SOLFEGE_SCALE.length) + 1;
      const newZ = farthestZ - GAME_WORLD.GATE_SPACING_Z;
      farthestZ = newZ;
      state.gates[i] = createGateEntity(nextId, noteIndex, octaveRound, newZ);
    }
  }

  return state;
}

export function getNextUpcomingGate(state: GameSimState): GateEntity | null {
  let closest: GateEntity | null = null;
  for (const gate of state.gates) {
    if (gate.status === 'upcoming' && gate.z <= GAME_WORLD.BALL_Z + 0.5) {
      if (!closest || gate.z > closest.z) {
        closest = gate;
      }
    }
  }
  return closest;
}
