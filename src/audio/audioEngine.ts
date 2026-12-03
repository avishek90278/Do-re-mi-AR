import { detectPitchYin, PitchReading, PitchSmoother } from './pitchDetector';
import { frequencyForScaleStep } from '../config/constants';

export class VocalAudioEngine {
  private audioCtx: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private sourceNode: MediaStreamAudioSourceNode | null = null;
  private timeDomainBuffer: Float32Array<ArrayBuffer> | null = null;
  private smoother = new PitchSmoother(5);
  private muted = false;
  private lastVoicedTimestamp = 0;
  private lastValidHz: number | null = null;

  public async connectMicrophone(stream: MediaStream): Promise<void> {
    this.ensureContext();
    if (!this.audioCtx) return;

    if (this.audioCtx.state === 'suspended') {
      await this.audioCtx.resume();
    }

    if (this.sourceNode) {
      this.sourceNode.disconnect();
      this.sourceNode = null;
    }

    const audioTracks = stream.getAudioTracks();
    if (audioTracks.length === 0) return;

    const audioOnlyStream = new MediaStream(audioTracks);
    this.sourceNode = this.audioCtx.createMediaStreamSource(audioOnlyStream);

    // Subtle high-pass filter at 65Hz to remove AC hum & handling rumble before YIN
    const highPass = this.audioCtx.createBiquadFilter();
    highPass.type = 'highpass';
    highPass.frequency.value = 65;

    // Gentle low-pass filter at 1100Hz to attenuate sibilance while keeping voice fundamentals
    const lowPass = this.audioCtx.createBiquadFilter();
    lowPass.type = 'lowpass';
    lowPass.frequency.value = 1100;

    this.analyser = this.audioCtx.createAnalyser();
    this.analyser.fftSize = 2048;
    this.analyser.smoothingTimeConstant = 0.0;

    this.sourceNode.connect(highPass);
    highPass.connect(lowPass);
    lowPass.connect(this.analyser);

    this.timeDomainBuffer = new Float32Array(new ArrayBuffer(this.analyser.fftSize * 4));
    this.smoother.clear();
  }

  public ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.audioCtx) {
      const AudioCtxCtor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (AudioCtxCtor) {
        this.audioCtx = new AudioCtxCtor();
      }
    }
    if (this.audioCtx && this.audioCtx.state === 'suspended') {
      void this.audioCtx.resume();
    }
    return this.audioCtx;
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public samplePitch(nowMs: number): PitchReading {
    if (!this.analyser || !this.timeDomainBuffer || !this.audioCtx) {
      return { frequencyHz: null, clarity: 0, rms: 0, isVoiced: false };
    }

    this.analyser.getFloatTimeDomainData(this.timeDomainBuffer);
    const raw = detectPitchYin(this.timeDomainBuffer, this.audioCtx.sampleRate, {
      noiseGateRms: 0.016,
      minHz: 75,
      maxHz: 950,
      yinThreshold: 0.16,
    });

    if (raw.isVoiced && raw.frequencyHz !== null) {
      const smoothed = this.smoother.push(raw.frequencyHz);
      this.lastValidHz = smoothed;
      this.lastVoicedTimestamp = nowMs;
      return {
        frequencyHz: smoothed,
        clarity: raw.clarity,
        rms: raw.rms,
        isVoiced: true,
      };
    }

    // Hold last pitch briefly (160ms) across tiny vocal breaths so ball doesn't drop abruptly
    if (this.lastValidHz !== null && nowMs - this.lastVoicedTimestamp < 160) {
      return {
        frequencyHz: this.lastValidHz,
        clarity: 0.5,
        rms: raw.rms,
        isVoiced: true,
      };
    }

    this.smoother.clear();
    return {
      frequencyHz: null,
      clarity: 0,
      rms: raw.rms,
      isVoiced: false,
    };
  }

  /**
   * Plays a crisp marimba/bell chime at the exact scale frequency of the cleared gate.
   */
  public playGatePassChime(baseDoHz: number, semitones: number): void {
    if (this.muted) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const freq = frequencyForScaleStep(baseDoHz, semitones);

    const osc = ctx.createOscillator();
    const overtone = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, now);

    overtone.type = 'sine';
    overtone.frequency.setValueAtTime(freq * 2, now);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.exponentialRampToValueAtTime(0.16, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.34);

    const overtoneGain = ctx.createGain();
    overtoneGain.gain.setValueAtTime(0.045, now);
    overtoneGain.gain.exponentialRampToValueAtTime(0.0008, now + 0.22);

    osc.connect(gain);
    overtone.connect(overtoneGain);
    overtoneGain.connect(gain);
    gain.connect(ctx.destination);

    osc.start(now);
    overtone.start(now);
    osc.stop(now + 0.36);
    overtone.stop(now + 0.26);
  }

  /**
   * Plays an uplifting major triad arpeggio when the player completes a full Do -> Do octave.
   */
  public playOctaveFanfare(baseDoHz: number): void {
    if (this.muted) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    const steps = [0, 4, 7, 12];
    const baseTime = ctx.currentTime;

    steps.forEach((semi, idx) => {
      const t = baseTime + idx * 0.065;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(frequencyForScaleStep(baseDoHz, semi) * 2, t);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.exponentialRampToValueAtTime(0.14, t + 0.018);
      gain.gain.exponentialRampToValueAtTime(0.0008, t + 0.32);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.35);
    });
  }

  /**
   * Plays a tactile wooden knock/thud on barrier collision.
   */
  public playWoodCollision(): void {
    if (this.muted) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(165, now);
    osc.frequency.exponentialRampToValueAtTime(52, now + 0.14);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.exponentialRampToValueAtTime(0.28, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.18);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.2);
  }

  /**
   * Plays a brief soft reference pitch tone so the player can hear "Do" before singing.
   */
  public playReferenceTone(freqHz: number): void {
    if (this.muted) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(freqHz, now);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.exponentialRampToValueAtTime(0.14, now + 0.03);
    gain.gain.setValueAtTime(0.14, now + 0.28);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.52);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.55);
  }

  public dispose(): void {
    if (this.sourceNode) {
      this.sourceNode.disconnect();
      this.sourceNode = null;
    }
    this.analyser = null;
    this.timeDomainBuffer = null;
    if (this.audioCtx) {
      void this.audioCtx.close();
      this.audioCtx = null;
    }
  }
}
