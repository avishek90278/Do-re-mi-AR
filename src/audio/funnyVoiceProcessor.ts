export type FunnyVoicePreset = 'slightly-high' | 'playful' | 'chipmunk' | 'normal';

export interface FunnyVoiceStreamHandle {
  stream: MediaStream;
  setPreset: (preset: FunnyVoicePreset) => void;
  dispose: () => void;
}

/**
 * Real-time Web Audio voice processor for recorded gameplay clips.
 * Defaults to a clean, warm, slightly higher voice (~+2.5 semitones) so the
 * recorded singing sounds subtly funny and natural without becoming harshly pitchy.
 */
export function createFunnyVoiceProcessor(
  sourceStream: MediaStream,
  initialPreset: FunnyVoicePreset = 'slightly-high',
): FunnyVoiceStreamHandle | null {
  if (typeof window === 'undefined') return null;
  const audioTracks = sourceStream.getAudioTracks();
  if (audioTracks.length === 0) return null;

  const AudioCtxCtor =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtxCtor) return null;

  const ctx = new AudioCtxCtor();
  const micOnly = new MediaStream(audioTracks.map((t) => t.clone()));
  const source = ctx.createMediaStreamSource(micOnly);
  const destination = ctx.createMediaStreamDestination();

  // Bypass / dry branch (used for 'normal' or gentle blend)
  const dryGain = ctx.createGain();
  dryGain.gain.value = 0;

  // Wet pitch-shifted branch
  const wetGain = ctx.createGain();
  wetGain.gain.value = 1;

  // Smooth dual-tap crossfaded delay-line pitch shifter
  // Shift factor = 1 + (bufferWindowSec / cycleDurationSec * playbackRate)
  // At bufferWindowSec = 0.036, cycleDuration = 0.24 (lfoLen = 0.24s):
  //   base slope = 0.036 / 0.24 = 0.15 (+15% frequency ≈ +2.4 semitones = slightly high!)
  const bufferWindowSec = 0.036;
  const cycleDurationSec = 0.24;
  const delayA = ctx.createDelay(0.15);
  const delayB = ctx.createDelay(0.15);
  delayA.delayTime.value = bufferWindowSec * 0.5;
  delayB.delayTime.value = bufferWindowSec * 0.5;

  const tapGainA = ctx.createGain();
  const tapGainB = ctx.createGain();
  tapGainA.gain.value = 0;
  tapGainB.gain.value = 0;

  const sampleRate = ctx.sampleRate;
  const lfoLen = Math.max(512, Math.round(sampleRate * cycleDurationSec));
  const rampBufA = ctx.createBuffer(1, lfoLen, sampleRate);
  const rampBufB = ctx.createBuffer(1, lfoLen, sampleRate);
  const envBufA = ctx.createBuffer(1, lfoLen, sampleRate);
  const envBufB = ctx.createBuffer(1, lfoLen, sampleRate);

  const dA = rampBufA.getChannelData(0);
  const dB = rampBufB.getChannelData(0);
  const eA = envBufA.getChannelData(0);
  const eB = envBufB.getChannelData(0);

  for (let i = 0; i < lfoLen; i++) {
    const phaseA = i / lfoLen;
    const phaseB = (phaseA + 0.5) % 1;
    // Gentle downward ramp smoothly raises pitch by ~15% (+2.4 semitones)
    dA[i] = (1 - phaseA) * bufferWindowSec;
    dB[i] = (1 - phaseB) * bufferWindowSec;
    // Smooth Hann crossfade hides delay reset completely
    eA[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * phaseA);
    eB[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * phaseB);
  }

  const makeLoopSrc = (buf: AudioBuffer) => {
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    return src;
  };

  const rampSrcA = makeLoopSrc(rampBufA);
  const rampSrcB = makeLoopSrc(rampBufB);
  const envSrcA = makeLoopSrc(envBufA);
  const envSrcB = makeLoopSrc(envBufB);

  const rampDepthA = ctx.createGain();
  const rampDepthB = ctx.createGain();
  rampDepthA.gain.value = 1.0;
  rampDepthB.gain.value = 1.0;

  rampSrcA.connect(rampDepthA);
  rampDepthA.connect(delayA.delayTime);
  rampSrcB.connect(rampDepthB);
  rampDepthB.connect(delayB.delayTime);

  envSrcA.connect(tapGainA.gain);
  envSrcB.connect(tapGainB.gain);

  // Clean gentle vocal presence EQ (warm, clear, not harsh or shrill)
  const highPass = ctx.createBiquadFilter();
  highPass.type = 'highpass';
  highPass.frequency.value = 130;

  const formantLift = ctx.createBiquadFilter();
  formantLift.type = 'peaking';
  formantLift.frequency.value = 1650;
  formantLift.Q.value = 1.2;
  formantLift.gain.value = 3.2;

  const lowPass = ctx.createBiquadFilter();
  lowPass.type = 'lowpass';
  lowPass.frequency.value = 6200;

  const compressor = ctx.createDynamicsCompressor();
  compressor.threshold.value = -18;
  compressor.ratio.value = 4;

  // Wire graph
  source.connect(dryGain);
  dryGain.connect(destination);

  source.connect(delayA);
  source.connect(delayB);
  delayA.connect(tapGainA);
  delayB.connect(tapGainB);

  tapGainA.connect(highPass);
  tapGainB.connect(highPass);
  highPass.connect(formantLift);
  formantLift.connect(lowPass);
  lowPass.connect(compressor);
  compressor.connect(wetGain);
  wetGain.connect(destination);

  const applyPreset = (preset: FunnyVoicePreset) => {
    const now = ctx.currentTime;
    if (preset === 'normal') {
      dryGain.gain.setTargetAtTime(1.0, now, 0.02);
      wetGain.gain.setTargetAtTime(0.0, now, 0.02);
      return;
    }

    dryGain.gain.setTargetAtTime(0.0, now, 0.02);
    wetGain.gain.setTargetAtTime(1.1, now, 0.02);

    if (preset === 'slightly-high') {
      // Subtle +15% pitch lift (~+2.4 semitones) — fun & slightly high, never shrill
      rampSrcA.playbackRate.setTargetAtTime(1.0, now, 0.02);
      rampSrcB.playbackRate.setTargetAtTime(1.0, now, 0.02);
      envSrcA.playbackRate.setTargetAtTime(1.0, now, 0.02);
      envSrcB.playbackRate.setTargetAtTime(1.0, now, 0.02);
      formantLift.gain.setTargetAtTime(3.0, now, 0.02);
    } else if (preset === 'playful') {
      // +22% pitch lift (~+3.5 semitones)
      rampSrcA.playbackRate.setTargetAtTime(1.45, now, 0.02);
      rampSrcB.playbackRate.setTargetAtTime(1.45, now, 0.02);
      envSrcA.playbackRate.setTargetAtTime(1.45, now, 0.02);
      envSrcB.playbackRate.setTargetAtTime(1.45, now, 0.02);
      formantLift.gain.setTargetAtTime(4.5, now, 0.02);
    } else if (preset === 'chipmunk') {
      // +30% pitch lift (~+4.5 semitones)
      rampSrcA.playbackRate.setTargetAtTime(2.0, now, 0.02);
      rampSrcB.playbackRate.setTargetAtTime(2.0, now, 0.02);
      envSrcA.playbackRate.setTargetAtTime(2.0, now, 0.02);
      envSrcB.playbackRate.setTargetAtTime(2.0, now, 0.02);
      formantLift.gain.setTargetAtTime(6.0, now, 0.02);
    }
  };

  rampSrcA.start();
  rampSrcB.start();
  envSrcA.start();
  envSrcB.start();
  applyPreset(initialPreset);

  return {
    stream: destination.stream,
    setPreset: applyPreset,
    dispose: () => {
      try {
        rampSrcA.stop();
        rampSrcB.stop();
        envSrcA.stop();
        envSrcB.stop();
      } catch {
        // Ignore already-stopped nodes
      }
      micOnly.getTracks().forEach((t) => t.stop());
      void ctx.close();
    },
  };
}
