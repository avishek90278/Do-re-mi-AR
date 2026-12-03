import { SOLFEGE_SCALE } from '../config/constants';

export interface PitchDetectionOptions {
  /** RMS amplitude below which input is treated as background noise/silence */
  noiseGateRms?: number;
  /** Minimum detectable human voice fundamental frequency in Hz */
  minHz?: number;
  /** Maximum detectable human voice fundamental frequency in Hz */
  maxHz?: number;
  /** YIN cumulative mean normalized difference threshold (lower = stricter) */
  yinThreshold?: number;
}

export interface PitchReading {
  frequencyHz: number | null;
  clarity: number;
  rms: number;
  isVoiced: boolean;
}

const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'] as const;

/**
 * Computes Root Mean Square (RMS) loudness strictly for noise-gate gating.
 * Loudness is NEVER used to compute ball height.
 */
export function computeRms(buffer: Float32Array): number {
  if (buffer.length === 0) return 0;
  let sumSq = 0;
  for (let i = 0; i < buffer.length; i++) {
    const sample = buffer[i];
    sumSq += sample * sample;
  }
  return Math.sqrt(sumSq / buffer.length);
}

/**
 * Real-time YIN / autocorrelation fundamental frequency (Hz) detector.
 * Completely invariant to microphone loudness above the noise gate threshold:
 * an identical pitch at quiet or loud volume yields the same fundamental Hz.
 */
export function detectPitchYin(
  buffer: Float32Array,
  sampleRate: number,
  options: PitchDetectionOptions = {},
): PitchReading {
  const noiseGateRms = options.noiseGateRms ?? 0.015;
  const minHz = options.minHz ?? 75;
  const maxHz = options.maxHz ?? 950;
  const yinThreshold = options.yinThreshold ?? 0.16;

  const rms = computeRms(buffer);
  if (rms < noiseGateRms || buffer.length < 64 || sampleRate <= 0) {
    return {
      frequencyHz: null,
      clarity: 0,
      rms,
      isVoiced: false,
    };
  }

  const halfLen = Math.floor(buffer.length / 2);
  const minTau = Math.max(2, Math.floor(sampleRate / maxHz));
  const maxTau = Math.min(halfLen - 1, Math.ceil(sampleRate / minHz));

  if (maxTau <= minTau + 2) {
    return { frequencyHz: null, clarity: 0, rms, isVoiced: false };
  }

  // Step 1: Difference function d(tau)
  const diff = new Float32Array(maxTau + 1);
  for (let tau = minTau; tau <= maxTau; tau++) {
    let sum = 0;
    for (let i = 0; i < halfLen; i++) {
      const delta = buffer[i] - buffer[i + tau];
      sum += delta * delta;
    }
    diff[tau] = sum;
  }

  // Step 2: Cumulative Mean Normalized Difference Function d'(tau)
  const cmndf = new Float32Array(maxTau + 1);
  cmndf[0] = 1;
  let runningSum = 0;
  for (let tau = 1; tau <= maxTau; tau++) {
    if (tau < minTau) {
      let sum = 0;
      for (let i = 0; i < halfLen; i++) {
        const delta = buffer[i] - buffer[i + tau];
        sum += delta * delta;
      }
      diff[tau] = sum;
    }
    runningSum += diff[tau];
    cmndf[tau] = runningSum > 0 ? (diff[tau] * tau) / runningSum : 1;
  }

  // Step 3: Absolute threshold search for first local minimum below yinThreshold
  let bestTau = -1;
  for (let tau = minTau; tau <= maxTau; tau++) {
    if (cmndf[tau] < yinThreshold) {
      while (tau + 1 <= maxTau && cmndf[tau + 1] < cmndf[tau]) {
        tau++;
      }
      bestTau = tau;
      break;
    }
  }

  // Fallback to global minimum if clarity is still strong enough for singing
  if (bestTau === -1) {
    let minVal = Infinity;
    for (let tau = minTau; tau <= maxTau; tau++) {
      if (cmndf[tau] < minVal) {
        minVal = cmndf[tau];
        bestTau = tau;
      }
    }
    if (minVal > 0.32) {
      return {
        frequencyHz: null,
        clarity: Math.max(0, 1 - minVal),
        rms,
        isVoiced: false,
      };
    }
  }

  // Step 4: Parabolic interpolation around bestTau for sub-sample Hz precision
  let refinedTau = bestTau;
  if (bestTau > minTau && bestTau < maxTau) {
    const s0 = cmndf[bestTau - 1];
    const s1 = cmndf[bestTau];
    const s2 = cmndf[bestTau + 1];
    const denom = 2 * s1 - s2 - s0;
    if (Math.abs(denom) > 1e-9) {
      const shift = (s2 - s0) / (2 * denom);
      if (Math.abs(shift) <= 1) {
        refinedTau = bestTau + shift;
      }
    }
  }

  const frequencyHz = sampleRate / refinedTau;
  const clarity = Math.max(0, Math.min(1, 1 - cmndf[bestTau]));

  if (!Number.isFinite(frequencyHz) || frequencyHz < minHz || frequencyHz > maxHz) {
    return { frequencyHz: null, clarity: 0, rms, isVoiced: false };
  }

  return {
    frequencyHz,
    clarity,
    rms,
    isVoiced: true,
  };
}

/**
 * Converts a detected vocal frequency (Hz) to semitones above baseDoHz.
 */
export function frequencyToSemitones(frequencyHz: number, baseDoHz: number): number {
  if (frequencyHz <= 0 || baseDoHz <= 0) return 0;
  return 12 * Math.log2(frequencyHz / baseDoHz);
}

/**
 * Maps vocal pitch frequency (Hz) onto normalized height [0..1] aligned
 * directly with the 8 solfège gates (Do=0.08 -> High Do=0.92).
 * Uses piecewise-linear interpolation between adjacent major-scale semitones
 * so singing exact Do, Re, Mi, Fa, So, La, Ti, Do lands dead-center in each gate!
 */
export function pitchHzToNormalizedHeight(frequencyHz: number, baseDoHz: number): number {
  const semitones = frequencyToSemitones(frequencyHz, baseDoHz);
  const first = SOLFEGE_SCALE[0];
  const last = SOLFEGE_SCALE[SOLFEGE_SCALE.length - 1];

  if (semitones <= first.semitones) {
    const below = first.normalizedHeight + (semitones - first.semitones) * 0.04;
    return Math.max(0, Math.min(1, below));
  }
  if (semitones >= last.semitones) {
    const above = last.normalizedHeight + (semitones - last.semitones) * 0.04;
    return Math.max(0, Math.min(1, above));
  }

  for (let i = 0; i < SOLFEGE_SCALE.length - 1; i++) {
    const a = SOLFEGE_SCALE[i];
    const b = SOLFEGE_SCALE[i + 1];
    if (semitones >= a.semitones && semitones <= b.semitones) {
      const t = (semitones - a.semitones) / (b.semitones - a.semitones);
      return a.normalizedHeight + t * (b.normalizedHeight - a.normalizedHeight);
    }
  }

  return 0.5;
}

/**
 * Returns the nearest musical note name (e.g. "C4", "A3") for a given Hz.
 */
export function frequencyToMusicalNoteName(frequencyHz: number | null): string {
  if (!frequencyHz || frequencyHz <= 0) return '—';
  const midi = Math.round(69 + 12 * Math.log2(frequencyHz / 440));
  const note = NOTE_NAMES[((midi % 12) + 12) % 12];
  const octave = Math.floor(midi / 12) - 1;
  return `${note}${octave}`;
}

/**
 * Returns the nearest solfège syllable for the current vocal baseDoHz.
 */
export function frequencyToNearestSolfege(
  frequencyHz: number | null,
  baseDoHz: number,
): string {
  if (!frequencyHz || frequencyHz <= 0) return '—';
  const semis = frequencyToSemitones(frequencyHz, baseDoHz);
  let bestIdx = 0;
  let bestDist = Infinity;
  for (let i = 0; i < SOLFEGE_SCALE.length; i++) {
    const dist = Math.abs(semis - SOLFEGE_SCALE[i].semitones);
    if (dist < bestDist) {
      bestDist = dist;
      bestIdx = i;
    }
  }
  return SOLFEGE_SCALE[bestIdx].syllable;
}

/**
 * Lightweight median filter of last N pitch samples to reject single-frame octave spikes.
 */
export class PitchSmoother {
  private readonly history: number[] = [];
  private readonly capacity: number;

  constructor(capacity = 5) {
    this.capacity = Math.max(1, capacity);
  }

  push(frequencyHz: number): number {
    this.history.push(frequencyHz);
    if (this.history.length > this.capacity) {
      this.history.shift();
    }
    const sorted = [...this.history].sort((a, b) => a - b);
    return sorted[Math.floor(sorted.length / 2)];
  }

  clear(): void {
    this.history.length = 0;
  }
}
