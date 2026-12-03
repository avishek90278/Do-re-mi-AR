const envApkUrl =
  typeof import.meta !== 'undefined' &&
  (import.meta as { env?: Record<string, string | undefined> }).env?.VITE_ANDROID_APK_URL
    ? String((import.meta as { env?: Record<string, string | undefined> }).env?.VITE_ANDROID_APK_URL).trim()
    : '';

export const ANDROID_APK_URL = envApkUrl || '/downloads/pitchroll-android.apk';
export const HAS_EXTERNAL_APK_URL = Boolean(envApkUrl);

export const APP_VERSION_LABEL = 'Free Android App · v1.0';

export type VocalRangePresetId = 'low' | 'mid' | 'high' | 'custom';

export interface VocalRangePreset {
  id: VocalRangePresetId;
  label: string;
  shortLabel: string;
  subtitle: string;
  baseDoHz: number;
  noteLabel: string;
}

export const VOCAL_RANGE_PRESETS: Record<
  Exclude<VocalRangePresetId, 'custom'>,
  VocalRangePreset
> = {
  low: {
    id: 'low',
    label: 'Low Voice',
    shortLabel: 'Low',
    subtitle: 'C3 – C4 (131–262 Hz)',
    baseDoHz: 130.81,
    noteLabel: 'C3',
  },
  mid: {
    id: 'mid',
    label: 'Mid Voice',
    shortLabel: 'Mid',
    subtitle: 'F3 – F4 (175–349 Hz)',
    baseDoHz: 174.61,
    noteLabel: 'F3',
  },
  high: {
    id: 'high',
    label: 'High Voice',
    shortLabel: 'High',
    subtitle: 'C4 – C5 (262–523 Hz)',
    baseDoHz: 261.63,
    noteLabel: 'C4',
  },
};

export interface ScaleNoteDef {
  index: number;
  syllable: string;
  semitones: number;
  normalizedHeight: number;
  accentHex: string;
}

/**
 * Major scale: Do, Re, Mi, Fa, So, La, Ti, Do (high)
 * Heights step evenly upward from bottom to top of the vocal lane so every gate
 * is visually distinct and aligned with the left-side pitch gauge.
 */
export const SOLFEGE_SCALE: readonly ScaleNoteDef[] = [
  { index: 0, syllable: 'Do', semitones: 0, normalizedHeight: 0.08, accentHex: '#22c55e' },
  { index: 1, syllable: 'Re', semitones: 2, normalizedHeight: 0.20, accentHex: '#4ade80' },
  { index: 2, syllable: 'Mi', semitones: 4, normalizedHeight: 0.32, accentHex: '#a3e635' },
  { index: 3, syllable: 'Fa', semitones: 5, normalizedHeight: 0.44, accentHex: '#facc15' },
  { index: 4, syllable: 'So', semitones: 7, normalizedHeight: 0.56, accentHex: '#fbbf24' },
  { index: 5, syllable: 'La', semitones: 9, normalizedHeight: 0.68, accentHex: '#fb923c' },
  { index: 6, syllable: 'Ti', semitones: 11, normalizedHeight: 0.80, accentHex: '#f97316' },
  { index: 7, syllable: 'Do', semitones: 12, normalizedHeight: 0.92, accentHex: '#ef4444' },
] as const;

export const GAME_WORLD = {
  ROAD_WIDTH: 4.6,
  BALL_RADIUS: 0.44,
  BALL_Z: 0,
  MIN_BALL_Y: 0.52,
  MAX_BALL_Y: 4.72,
  WALL_HEIGHT: 5.5,
  WALL_WIDTH: 4.8,
  WALL_THICKNESS: 0.44,
  CUTOUT_RADIUS: 0.86,
  GATE_SPACING_Z: 15.5,
  FIRST_GATE_Z: -21.0,
  BASE_FORWARD_SPEED: 7.4,
  MAX_FORWARD_SPEED: 13.5,
  SPEED_INCREMENT_PER_OCTAVE: 0.9,
  MAX_LIVES: 3,
  INVULNERABILITY_DURATION: 1.35,
  HITSTOP_DURATION: 0.065,
  PITCH_DAMPING_LAMBDA: 11.5,
  GRAVITY_RETURN_LAMBDA: 4.5,
} as const;

export function frequencyForScaleStep(baseDoHz: number, semitones: number): number {
  return baseDoHz * Math.pow(2, semitones / 12);
}
