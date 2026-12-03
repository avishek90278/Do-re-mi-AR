import { useCallback, useEffect, useRef, useState } from 'react';
import {
  createFunnyVoiceProcessor,
  FunnyVoicePreset,
  FunnyVoiceStreamHandle,
} from '../audio/funnyVoiceProcessor';

export interface RecorderHudSnapshot {
  score: number;
  streak: number;
  normalizedPitch: number;
  noteLabel: string;
}

export interface RecordedClipPreview {
  url: string;
  durationSec: number;
  preset: FunnyVoicePreset;
  mimeType: string;
}

export function useGameplayRecorder() {
  const [isRecording, setIsRecording] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [funnyPreset, setFunnyPreset] = useState<FunnyVoicePreset>('slightly-high');
  const [previewClip, setPreviewClip] = useState<RecordedClipPreview | null>(null);
  const [recorderError, setRecorderError] = useState<string | null>(null);

  const compositeCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const voiceProcessorRef = useRef<FunnyVoiceStreamHandle | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);
  const recordingStartMsRef = useRef<number>(0);
  const activePresetRef = useRef<FunnyVoicePreset>(funnyPreset);
  activePresetRef.current = funnyPreset;

  /**
   * Composites the full-screen AR experience matching the live viewport:
   * Full-screen mirrored front camera + transparent diagonal 3D AR WebGL canvas +
   * sleek left-side vertical green->yellow->red Pitch Gauge + Score badge.
   */
  const compositeFrame = useCallback(
    (
      videoEl: HTMLVideoElement | null,
      webglCanvas: HTMLCanvasElement,
      hud: RecorderHudSnapshot,
    ) => {
      if (!mediaRecorderRef.current || mediaRecorderRef.current.state !== 'recording') {
        return;
      }
      const comp = compositeCanvasRef.current;
      if (!comp) return;
      const ctx = comp.getContext('2d');
      if (!ctx) return;

      const w = comp.width;
      const h = comp.height;

      // 1. Full-screen mirrored front camera background (or warm studio portrait fallback)
      if (videoEl && videoEl.readyState >= 2 && videoEl.videoWidth > 0) {
        ctx.save();
        ctx.translate(w, 0);
        ctx.scale(-1, 1);
        const videoAspect = videoEl.videoWidth / videoEl.videoHeight;
        const targetAspect = w / h;
        let sx = 0;
        let sy = 0;
        let sw = videoEl.videoWidth;
        let sh = videoEl.videoHeight;
        if (videoAspect > targetAspect) {
          sw = videoEl.videoHeight * targetAspect;
          sx = (videoEl.videoWidth - sw) / 2;
        } else {
          sh = videoEl.videoWidth / targetAspect;
          sy = (videoEl.videoHeight - sh) / 2;
        }
        ctx.drawImage(videoEl, sx, sy, sw, sh, 0, 0, w, h);
        ctx.restore();
      } else {
        const bg = ctx.createLinearGradient(0, 0, 0, h);
        bg.addColorStop(0, '#3a2e28');
        bg.addColorStop(0.55, '#251f1c');
        bg.addColorStop(1, '#161311');
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, w, h);
      }

      // 2. Transparent Three.js diagonal AR 3D scene directly on top
      ctx.drawImage(webglCanvas, 0, 0, w, h);

      // 3. Sleek translucent left-side vertical green -> yellow -> red Pitch Gauge
      const barX = Math.round(w * 0.055);
      const barY = Math.round(h * 0.36);
      const barW = 18;
      const barH = Math.round(h * 0.38);

      ctx.fillStyle = 'rgba(255, 255, 255, 0.25)';
      ctx.beginPath();
      ctx.roundRect(barX, barY, barW, barH, 9);
      ctx.fill();

      const clampedNorm = Math.max(0.03, Math.min(0.98, hud.normalizedPitch));
      const maskH = (barH - 4) * (1 - clampedNorm);
      ctx.save();
      ctx.beginPath();
      ctx.rect(barX + 2, barY + 2 + maskH, barW - 4, barH - 4 - maskH);
      ctx.clip();
      const fullGrad = ctx.createLinearGradient(0, barY + barH, 0, barY);
      fullGrad.addColorStop(0, '#22c55e');
      fullGrad.addColorStop(0.32, '#84cc16');
      fullGrad.addColorStop(0.58, '#facc15');
      fullGrad.addColorStop(0.8, '#f97316');
      fullGrad.addColorStop(1, '#ef4444');
      ctx.fillStyle = fullGrad;
      ctx.beginPath();
      ctx.roundRect(barX + 2, barY + 2, barW - 4, barH - 4, 7);
      ctx.fill();
      ctx.restore();

      // 4. Compact Score & Note tag at top-left
      ctx.fillStyle = 'rgba(26, 19, 14, 0.78)';
      ctx.beginPath();
      ctx.roundRect(18, 18, 154, 52, 12);
      ctx.fill();

      ctx.fillStyle = '#fffbeb';
      ctx.font = '800 22px system-ui, sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(`Score ${hud.score}`, 28, 43);
      ctx.font = '600 12px system-ui, sans-serif';
      ctx.fillStyle = '#fde68a';
      ctx.fillText(`Note ${hud.noteLabel} · PitchRoll`, 28, 61);
    },
    [],
  );

  const stopRecording = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    const recorder = mediaRecorderRef.current;
    if (recorder && recorder.state !== 'inactive') {
      recorder.stop();
    }
    setIsRecording(false);
  }, []);

  const clearPreview = useCallback(() => {
    setPreviewClip((prev) => {
      if (prev) URL.revokeObjectURL(prev.url);
      return null;
    });
  }, []);

  const downloadPreview = useCallback(() => {
    if (!previewClip) return;
    const fileName = `pitchroll-video-${Date.now()}.webm`;

    // Native Android APK bridge: saves directly into public Movies/PitchRoll gallery folder
    const nativeSaver = (
      window as Window & {
        AndroidVideoSaver?: {
          saveBase64Video?: (base64: string, name: string, mime: string) => boolean;
        };
      }
    ).AndroidVideoSaver;

    if (nativeSaver?.saveBase64Video) {
      fetch(previewClip.url)
        .then((res) => res.blob())
        .then(
          (blob) =>
            new Promise<string>((resolve, reject) => {
              const reader = new FileReader();
              reader.onloadend = () => {
                const result = typeof reader.result === 'string' ? reader.result : '';
                const base64 = result.includes(',') ? result.split(',')[1] : result;
                resolve(base64);
              };
              reader.onerror = () => reject(reader.error);
              reader.readAsDataURL(blob);
            }),
        )
        .then((base64) => {
          const saved = nativeSaver.saveBase64Video?.(base64, fileName, previewClip.mimeType);
          if (!saved) {
            const anchor = document.createElement('a');
            anchor.href = previewClip.url;
            anchor.download = fileName;
            anchor.click();
          }
        })
        .catch(() => {
          const anchor = document.createElement('a');
          anchor.href = previewClip.url;
          anchor.download = fileName;
          anchor.click();
        });
      return;
    }

    const anchor = document.createElement('a');
    anchor.href = previewClip.url;
    anchor.download = fileName;
    anchor.click();
  }, [previewClip]);

  const startRecording = useCallback(
    (webglCanvas: HTMLCanvasElement | null, audioStream: MediaStream | null) => {
      setRecorderError(null);
      if (
        typeof window === 'undefined' ||
        typeof MediaRecorder === 'undefined' ||
        !webglCanvas
      ) {
        setRecorderError('Screen recording is not supported in this browser.');
        return false;
      }

      clearPreview();

      try {
        const comp = document.createElement('canvas');
        const isPortrait = window.innerHeight >= window.innerWidth;
        comp.width = isPortrait ? 540 : 960;
        comp.height = isPortrait ? 960 : 540;
        compositeCanvasRef.current = comp;

        const stream = comp.captureStream(30);

        // Route live mic audio through the gentle slightly-high voice processor
        if (voiceProcessorRef.current) {
          voiceProcessorRef.current.dispose();
          voiceProcessorRef.current = null;
        }
        if (audioStream && audioStream.getAudioTracks().length > 0) {
          const processor = createFunnyVoiceProcessor(audioStream, activePresetRef.current);
          if (processor) {
            voiceProcessorRef.current = processor;
            processor.stream.getAudioTracks().forEach((track) => stream.addTrack(track));
          } else {
            audioStream.getAudioTracks().forEach((track) => stream.addTrack(track.clone()));
          }
        }

        const mimeCandidates = [
          'video/webm;codecs=vp9,opus',
          'video/webm;codecs=vp8,opus',
          'video/webm',
        ];
        const mimeType =
          mimeCandidates.find((m) => MediaRecorder.isTypeSupported(m)) || 'video/webm';
        const recorder = MediaRecorder.isTypeSupported(mimeType)
          ? new MediaRecorder(stream, { mimeType })
          : new MediaRecorder(stream);

        chunksRef.current = [];
        recordingStartMsRef.current = performance.now();

        recorder.ondataavailable = (ev) => {
          if (ev.data && ev.data.size > 0) {
            chunksRef.current.push(ev.data);
          }
        };

        recorder.onstop = () => {
          const elapsedSec = Math.max(
            1,
            Math.round((performance.now() - recordingStartMsRef.current) / 1000),
          );
          const blob = new Blob(chunksRef.current, { type: mimeType });
          if (blob.size > 0) {
            const url = URL.createObjectURL(blob);
            setPreviewClip({
              url,
              durationSec: elapsedSec,
              preset: activePresetRef.current,
              mimeType,
            });
          } else {
            setRecorderError('Recording was too short — try recording for at least 1 second.');
          }
          stream.getTracks().forEach((t) => t.stop());
          if (voiceProcessorRef.current) {
            voiceProcessorRef.current.dispose();
            voiceProcessorRef.current = null;
          }
          mediaRecorderRef.current = null;
        };

        mediaRecorderRef.current = recorder;
        recorder.start(200);
        setRecordingSeconds(0);
        setIsRecording(true);
        timerRef.current = window.setInterval(() => {
          setRecordingSeconds((s) => s + 1);
        }, 1000);
        return true;
      } catch {
        setRecorderError('Unable to start gameplay recording in this browser.');
        return false;
      }
    },
    [clearPreview],
  );

  useEffect(() => {
    return () => {
      stopRecording();
      if (voiceProcessorRef.current) {
        voiceProcessorRef.current.dispose();
        voiceProcessorRef.current = null;
      }
    };
  }, [stopRecording]);

  return {
    isRecording,
    recordingSeconds,
    funnyPreset,
    setFunnyPreset,
    previewClip,
    recorderError,
    startRecording,
    stopRecording,
    clearPreview,
    downloadPreview,
    compositeFrame,
  };
}
