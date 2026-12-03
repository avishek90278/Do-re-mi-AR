import test from 'node:test';
import assert from 'node:assert/strict';
import {
  detectPitchYin,
  pitchHzToNormalizedHeight,
  frequencyToMusicalNoteName,
  frequencyToNearestSolfege,
  PitchSmoother,
} from './pitchDetector';
import { SOLFEGE_SCALE, VOCAL_RANGE_PRESETS, frequencyForScaleStep } from '../config/constants';

function generateVocalWave(
  freqHz: number,
  sampleRate: number,
  length: number,
  amplitude: number,
): Float32Array {
  const buf = new Float32Array(length);
  for (let i = 0; i < length; i++) {
    const t = i / sampleRate;
    // Fundamental + mild 2nd & 3rd harmonics to mimic real human singing voice
    buf[i] =
      amplitude *
      (0.72 * Math.sin(2 * Math.PI * freqHz * t) +
        0.2 * Math.sin(2 * Math.PI * freqHz * 2 * t) +
        0.08 * Math.sin(2 * Math.PI * freqHz * 3 * t));
  }
  return buf;
}

test('YIN detects accurate vocal frequencies across Low and High ranges', () => {
  const sampleRate = 44100;
  const testFrequencies = [130.81, 174.61, 220.0, 261.63, 329.63, 392.0, 493.88, 523.25];

  for (const targetHz of testFrequencies) {
    const wave = generateVocalWave(targetHz, sampleRate, 2048, 0.35);
    const reading = detectPitchYin(wave, sampleRate);
    assert.equal(reading.isVoiced, true, `Expected voiced detection for ${targetHz}Hz`);
    assert.ok(reading.frequencyHz !== null);
    assert.ok(
      Math.abs(reading.frequencyHz - targetHz) < 2.0,
      `Expected ~${targetHz}Hz, got ${reading.frequencyHz}Hz`,
    );
  }
});

test('Pitch height is strictly frequency-controlled and invariant to volume', () => {
  const sampleRate = 44100;
  const targetHz = 293.66; // D4 (Re in High range)
  const baseDoHz = VOCAL_RANGE_PRESETS.high.baseDoHz;

  const quietWave = generateVocalWave(targetHz, sampleRate, 2048, 0.06);
  const loudWave = generateVocalWave(targetHz, sampleRate, 2048, 0.85);

  const quietReading = detectPitchYin(quietWave, sampleRate);
  const loudReading = detectPitchYin(loudWave, sampleRate);

  assert.equal(quietReading.isVoiced, true);
  assert.equal(loudReading.isVoiced, true);
  assert.ok(quietReading.frequencyHz !== null && loudReading.frequencyHz !== null);

  const quietHeight = pitchHzToNormalizedHeight(quietReading.frequencyHz, baseDoHz);
  const loudHeight = pitchHzToNormalizedHeight(loudReading.frequencyHz, baseDoHz);

  assert.ok(
    Math.abs(quietHeight - loudHeight) < 0.005,
    `Expected identical height regardless of volume, got quiet=${quietHeight} vs loud=${loudHeight}`,
  );
});

test('Noise gate rejects silence and low background rumble', () => {
  const sampleRate = 44100;
  const silence = new Float32Array(2048);
  const quietNoise = new Float32Array(2048);
  for (let i = 0; i < quietNoise.length; i++) {
    quietNoise[i] = ((i % 7) - 3) * 0.001; // RMS ~ 0.002
  }

  assert.equal(detectPitchYin(silence, sampleRate).isVoiced, false);
  assert.equal(detectPitchYin(quietNoise, sampleRate).isVoiced, false);
});

test('Solfège frequencies map exactly to their corresponding gate heights', () => {
  for (const preset of Object.values(VOCAL_RANGE_PRESETS)) {
    for (const note of SOLFEGE_SCALE) {
      const hz = frequencyForScaleStep(preset.baseDoHz, note.semitones);
      const height = pitchHzToNormalizedHeight(hz, preset.baseDoHz);
      assert.ok(
        Math.abs(height - note.normalizedHeight) < 1e-4,
        `Preset ${preset.id} note ${note.syllable}: expected ${note.normalizedHeight}, got ${height}`,
      );
      assert.equal(frequencyToNearestSolfege(hz, preset.baseDoHz), note.syllable);
    }
  }
});

test('Note naming and PitchSmoother filter single-frame spikes', () => {
  assert.equal(frequencyToMusicalNoteName(440), 'A4');
  assert.equal(frequencyToMusicalNoteName(261.63), 'C4');
  assert.equal(frequencyToMusicalNoteName(null), '—');

  const smoother = new PitchSmoother(5);
  smoother.push(261);
  smoother.push(262);
  smoother.push(524); // Single-frame octave spike
  smoother.push(261.5);
  const smoothed = smoother.push(262.2);
  assert.ok(Math.abs(smoothed - 262) < 1.0, `Expected spike rejection near 262, got ${smoothed}`);
});
