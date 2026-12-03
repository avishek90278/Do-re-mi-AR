import { useCallback, useEffect, useRef, useState } from 'react';
import {
  SOLFEGE_SCALE,
  VOCAL_RANGE_PRESETS,
  VocalRangePresetId,
  frequencyForScaleStep,
} from './config/constants';
import {
  frequencyToNearestSolfege,
  pitchHzToNormalizedHeight,
} from './audio/pitchDetector';
import { VocalAudioEngine } from './audio/audioEngine';
import {
  createInitialSimState,
  GamePhase,
  GameSimState,
  getNextUpcomingGate,
  stepGameSim,
} from './game/rules';
import { PitchRollScene } from './scene/PitchRollScene';
import { useCameraAndMic } from './hooks/useCameraAndMic';
import { useGameplayRecorder } from './hooks/useGameplayRecorder';
import { GameHUD, HudSnapshot } from './components/GameHUD';
import { TitleOverlay } from './components/TitleOverlay';
import { StatusModal } from './components/StatusModal';
import { AndroidDownloadModal } from './components/AndroidDownloadModal';
import { RecordingPreviewModal } from './components/RecordingPreviewModal';

const BEST_SCORE_STORAGE_KEY = 'pitchroll_best_score_v1';

function readStoredBestScore(): number {
  try {
    const raw = window.localStorage.getItem(BEST_SCORE_STORAGE_KEY);
    const parsed = raw ? Number.parseInt(raw, 10) : 0;
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
  } catch {
    return 0;
  }
}

function saveBestScore(score: number): void {
  try {
    window.localStorage.setItem(BEST_SCORE_STORAGE_KEY, String(Math.round(score)));
  } catch {
    // Ignore private browsing storage restrictions
  }
}

export default function App() {
  const autostart =
    typeof window !== 'undefined' &&
    new URLSearchParams(window.location.search).get('autostart') === '1';

  const initialBest = typeof window !== 'undefined' ? readStoredBestScore() : 0;

  // Always default to High vocal range; users can switch to Mid / Low / Custom anytime
  const [phase, setPhase] = useState<GamePhase>(autostart ? 'playing' : 'title');
  const [vocalPreset, setVocalPreset] = useState<VocalRangePresetId>('high');
  const [customBaseDoHz, setCustomBaseDoHz] = useState<number>(220);
  const [muted, setMuted] = useState<boolean>(false);
  const [showAndroidModal, setShowAndroidModal] = useState<boolean>(false);
  const [liveTitlePitchHz, setLiveTitlePitchHz] = useState<number | null>(null);

  const baseDoHz =
    vocalPreset === 'custom'
      ? customBaseDoHz
      : VOCAL_RANGE_PRESETS[vocalPreset].baseDoHz;

  const [hud, setHud] = useState<HudSnapshot>(() => ({
    score: 0,
    bestScore: initialBest,
    streak: 0,
    gatesCleared: 0,
    isBlocked: false,
    blockedDirection: 'none',
    nextNoteLabel: 'Do',
    nextNoteIndex: 0,
    nextNoteTargetHz: VOCAL_RANGE_PRESETS.high.baseDoHz,
    feedbackBanner: null,
  }));

  const mountRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<PitchRollScene | null>(null);
  const audioEngineRef = useRef<VocalAudioEngine | null>(null);
  const simRef = useRef<GameSimState>(
    createInitialSimState(initialBest, autostart ? 'playing' : 'title'),
  );

  // Refs synced from React state so the WebGL loop never tears down on UI updates
  const baseDoHzRef = useRef<number>(baseDoHz);
  baseDoHzRef.current = baseDoHz;

  const phaseRef = useRef<GamePhase>(phase);
  phaseRef.current = phase;

  // High-frequency Pitch Gauge DOM refs (updated directly in animation loop)
  const gaugeFillRef = useRef<HTMLDivElement | null>(null);
  const gaugeThumbRef = useRef<HTMLDivElement | null>(null);
  const gaugeHzLabelRef = useRef<HTMLSpanElement | null>(null);
  const gaugeNoteLabelRef = useRef<HTMLSpanElement | null>(null);

  // Keyboard / touch practice fallback pitch state
  const keysPressedRef = useRef<Set<string>>(new Set());
  const manualPitchNormRef = useRef<number | null>(null);
  const manualPitchActiveRef = useRef<boolean>(false);
  const lastHudSyncRef = useRef<number>(0);
  const feedbackTimeoutRef = useRef<number | null>(null);
  const lastRecordedPitchRef = useRef<{ norm: number; label: string }>({
    norm: 0.08,
    label: 'Do',
  });

  const { videoRef, streamRef, mediaState, requestPermissions } = useCameraAndMic();
  const recorder = useGameplayRecorder();
  const compositeFrameRef = useRef(recorder.compositeFrame);
  compositeFrameRef.current = recorder.compositeFrame;

  // Mirror game state to document.body.dataset.state for deterministic inspection
  useEffect(() => {
    document.body.dataset.state = phase;
  }, [phase]);

  // Automatically pause active rolling while user previews their recorded funny video
  useEffect(() => {
    if (recorder.previewClip && simRef.current.phase === 'playing') {
      simRef.current.phase = 'paused';
      setPhase('paused');
    }
  }, [recorder.previewClip]);

  const showTransientBanner = useCallback(
    (text: string, tone: 'pass' | 'octave' | 'coach') => {
      if (feedbackTimeoutRef.current !== null) {
        window.clearTimeout(feedbackTimeoutRef.current);
      }
      setHud((prev) => ({ ...prev, feedbackBanner: { text, tone } }));
      feedbackTimeoutRef.current = window.setTimeout(() => {
        setHud((prev) => ({ ...prev, feedbackBanner: null }));
      }, 1100);
    },
    [],
  );

  const ensureAudioEngine = useCallback(() => {
    if (!audioEngineRef.current) {
      audioEngineRef.current = new VocalAudioEngine();
    }
    return audioEngineRef.current;
  }, []);

  const beginRun = useCallback(() => {
    keysPressedRef.current.clear();
    manualPitchActiveRef.current = false;
    manualPitchNormRef.current = null;
    const best = Math.max(simRef.current.bestScore, readStoredBestScore());
    simRef.current = createInitialSimState(best, 'playing');
    setPhase('playing');
    document.body.dataset.state = 'playing';

    const nextGate = getNextUpcomingGate(simRef.current);
    setHud({
      score: 0,
      bestScore: best,
      streak: 0,
      gatesCleared: 0,
      isBlocked: false,
      blockedDirection: 'none',
      nextNoteLabel: nextGate ? (nextGate.noteIndex === 7 ? 'Do↑' : nextGate.syllable) : 'Do',
      nextNoteIndex: nextGate ? nextGate.noteIndex : 0,
      nextNoteTargetHz: frequencyForScaleStep(
        baseDoHzRef.current,
        nextGate ? nextGate.semitones : 0,
      ),
      feedbackBanner: null,
    });
  }, []);

  const handleStartGame = useCallback(async () => {
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    const engine = ensureAudioEngine();
    engine.ensureContext();
    const res = await requestPermissions();
    if (res.stream && res.hasAudio) {
      await engine.connectMicrophone(res.stream);
    }
    if (res.hasAudio || res.hasVideo) {
      beginRun();
    }
  }, [beginRun, ensureAudioEngine, requestPermissions]);

  const handleStartPracticeMode = useCallback(() => {
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    const engine = ensureAudioEngine();
    engine.ensureContext();
    beginRun();
  }, [beginRun, ensureAudioEngine]);

  const handlePause = useCallback(() => {
    if (simRef.current.phase !== 'playing') return;
    simRef.current.phase = 'paused';
    keysPressedRef.current.clear();
    setPhase('paused');
    document.body.dataset.state = 'paused';
  }, []);

  const handleResume = useCallback(() => {
    if (simRef.current.phase !== 'paused') return;
    simRef.current.phase = 'playing';
    keysPressedRef.current.clear();
    setPhase('playing');
    document.body.dataset.state = 'playing';
  }, []);

  const handleRestart = useCallback(() => {
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    beginRun();
  }, [beginRun]);

  const handleBackToTitle = useCallback(() => {
    if (recorder.isRecording) {
      recorder.stopRecording();
    }
    recorder.clearPreview();
    keysPressedRef.current.clear();
    const best = Math.max(simRef.current.bestScore, readStoredBestScore());
    simRef.current = createInitialSimState(best, 'title');
    setPhase('title');
    document.body.dataset.state = 'title';
  }, [recorder]);

  const handleToggleMute = useCallback(() => {
    setMuted((prev) => {
      const next = !prev;
      ensureAudioEngine().setMuted(next);
      return next;
    });
  }, [ensureAudioEngine]);

  const handleCycleVocalRange = useCallback(() => {
    setVocalPreset((prev) => {
      if (prev === 'high') return 'mid';
      if (prev === 'mid') return 'low';
      return 'high';
    });
  }, []);

  const handlePlayReferenceDo = useCallback(() => {
    const engine = ensureAudioEngine();
    engine.playReferenceTone(baseDoHzRef.current);
  }, [ensureAudioEngine]);

  const handleCalibrateFromVoice = useCallback(async () => {
    const engine = ensureAudioEngine();
    if (!mediaState.hasAudio) {
      const res = await requestPermissions();
      if (res.stream && res.hasAudio) {
        await engine.connectMicrophone(res.stream);
      }
      return;
    }
    if (liveTitlePitchHz && liveTitlePitchHz >= 90 && liveTitlePitchHz <= 340) {
      setVocalPreset('custom');
      setCustomBaseDoHz(Math.round(liveTitlePitchHz));
      engine.playReferenceTone(liveTitlePitchHz);
    }
  }, [ensureAudioEngine, liveTitlePitchHz, mediaState.hasAudio, requestPermissions]);

  const handleToggleRecord = useCallback(() => {
    if (recorder.isRecording) {
      recorder.stopRecording();
    } else {
      const canvas = sceneRef.current?.getCanvas() ?? null;
      recorder.startRecording(canvas, streamRef.current);
    }
  }, [recorder, streamRef]);

  const handleClosePreview = useCallback(() => {
    recorder.clearPreview();
    if (simRef.current.phase === 'paused') {
      simRef.current.phase = 'playing';
      setPhase('playing');
      document.body.dataset.state = 'playing';
    }
  }, [recorder]);

  // Mount Three.js WebGL scene ONCE inside the Right-Hand Split-Screen Panel
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const scene = new PitchRollScene(container, {
      getSimState: () => simRef.current,
      stepSimulation: (dt: number) => {
        const now = performance.now();
        const engine = audioEngineRef.current;
        const reading = engine
          ? engine.samplePitch(now)
          : { frequencyHz: null, clarity: 0, rms: 0, isVoiced: false };

        // Keyboard practice controls (ArrowUp/W raises pitch, ArrowDown/S lowers pitch, 1-8 snap notes)
        const keys = keysPressedRef.current;
        const holdingUp = keys.has('ArrowUp') || keys.has('KeyW');
        const holdingDown = keys.has('ArrowDown') || keys.has('KeyS');
        if (holdingUp || holdingDown) {
          manualPitchActiveRef.current = true;
          const current =
            manualPitchNormRef.current ?? simRef.current.ballNormalizedY;
          const delta = (holdingUp ? 1 : -1) * dt * 0.92;
          manualPitchNormRef.current = Math.max(0.04, Math.min(0.96, current + delta));
        }

        let hasActivePitch = false;
        let targetNorm: number | null = null;
        let displayHz: number | null = null;
        let displayNote = 'Do';

        if (reading.isVoiced && reading.frequencyHz !== null) {
          manualPitchActiveRef.current = false;
          hasActivePitch = true;
          displayHz = reading.frequencyHz;
          targetNorm = pitchHzToNormalizedHeight(reading.frequencyHz, baseDoHzRef.current);
          displayNote = frequencyToNearestSolfege(reading.frequencyHz, baseDoHzRef.current);
        } else if (manualPitchActiveRef.current && manualPitchNormRef.current !== null) {
          hasActivePitch = true;
          targetNorm = manualPitchNormRef.current;
          const nearestIdx = Math.min(
            SOLFEGE_SCALE.length - 1,
            Math.max(0, Math.round(((targetNorm - 0.08) / 0.84) * 7)),
          );
          const noteDef = SOLFEGE_SCALE[nearestIdx];
          displayNote = noteDef.index === 7 ? 'Do↑' : noteDef.syllable;
          displayHz = frequencyForScaleStep(baseDoHzRef.current, noteDef.semitones);
        }

        const sim = stepGameSim(simRef.current, {
          dt,
          hasActivePitch,
          targetNormalizedY: targetNorm,
        });

        // Update left-side Pitch Gauge DOM refs smoothly at full framerate (zero React re-renders)
        const meterNorm = Math.max(0.03, Math.min(0.98, sim.ballNormalizedY));
        if (gaugeFillRef.current) {
          gaugeFillRef.current.style.clipPath = `inset(${((1 - meterNorm) * 100).toFixed(2)}% 0 0 0)`;
        }
        if (gaugeThumbRef.current) {
          gaugeThumbRef.current.style.bottom = `${(meterNorm * 100).toFixed(2)}%`;
        }
        if (gaugeHzLabelRef.current) {
          gaugeHzLabelRef.current.textContent = displayHz
            ? `${Math.round(displayHz)} Hz`
            : '— Hz';
        }
        if (gaugeNoteLabelRef.current) {
          gaugeNoteLabelRef.current.textContent = displayNote;
        }
        lastRecordedPitchRef.current = { norm: meterNorm, label: displayNote };

        // Trigger procedural audio & discrete HUD feedback
        if (sim.lastEvent === 'pass') {
          audioEngineRef.current?.playGatePassChime(
            baseDoHzRef.current,
            sim.lastEventSemitones,
          );
          saveBestScore(sim.bestScore);
          showTransientBanner(`${sim.lastEventNote} Cleared!`, 'pass');
        } else if (sim.lastEvent === 'octave') {
          audioEngineRef.current?.playOctaveFanfare(baseDoHzRef.current);
          saveBestScore(sim.bestScore);
          showTransientBanner(`Octave ${sim.octavesCompleted} Complete!`, 'octave');
        } else if (sim.lastEvent === 'block-knock') {
          audioEngineRef.current?.playWoodCollision();
        }

        // Throttle React HUD sync to <= 8Hz for discrete integer/note updates
        if (now - lastHudSyncRef.current > 125) {
          lastHudSyncRef.current = now;
          if (sim.phase === 'title') {
            setLiveTitlePitchHz(reading.isVoiced ? reading.frequencyHz : null);
          } else if (sim.phase === 'playing') {
            const nextGate = getNextUpcomingGate(sim);
            const nextNoteIndex = nextGate ? nextGate.noteIndex : 0;
            const nextNoteLabel = nextGate
              ? nextGate.noteIndex === 7
                ? 'Do↑'
                : nextGate.syllable
              : 'Do';
            const nextNoteTargetHz = frequencyForScaleStep(
              baseDoHzRef.current,
              nextGate ? nextGate.semitones : 0,
            );

            setHud((prev) => {
              if (
                prev.score === sim.score &&
                prev.bestScore === sim.bestScore &&
                prev.streak === sim.streak &&
                prev.gatesCleared === sim.gatesCleared &&
                prev.isBlocked === sim.isBlocked &&
                prev.blockedDirection === sim.blockedDirection &&
                prev.nextNoteIndex === nextNoteIndex &&
                Math.abs(prev.nextNoteTargetHz - nextNoteTargetHz) < 1
              ) {
                return prev;
              }
              return {
                ...prev,
                score: sim.score,
                bestScore: sim.bestScore,
                streak: sim.streak,
                gatesCleared: sim.gatesCleared,
                isBlocked: sim.isBlocked,
                blockedDirection: sim.blockedDirection,
                nextNoteLabel,
                nextNoteIndex,
                nextNoteTargetHz,
              };
            });
          }
        }
      },
      onFrameRendered: (canvas) => {
        compositeFrameRef.current(videoRef.current, canvas, {
          score: simRef.current.score,
          streak: simRef.current.streak,
          normalizedPitch: lastRecordedPitchRef.current.norm,
          noteLabel: lastRecordedPitchRef.current.label,
        });
      },
    });

    sceneRef.current = scene;

    return () => {
      if (feedbackTimeoutRef.current !== null) {
        window.clearTimeout(feedbackTimeoutRef.current);
      }
      scene.dispose();
      sceneRef.current = null;
      audioEngineRef.current?.dispose();
      audioEngineRef.current = null;
    };
  }, [showTransientBanner, videoRef]);

  // Unified keyboard listener & focus-loss key release hygiene
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (showAndroidModal) {
        if (e.key === 'Escape') setShowAndroidModal(false);
        return;
      }
      if (recorder.previewClip) {
        if (e.key === 'Escape') handleClosePreview();
        return;
      }

      const currentPhase = phaseRef.current;

      if (currentPhase === 'title' && (e.key === 'Enter' || e.key === ' ')) {
        e.preventDefault();
        void handleStartGame();
        return;
      }

      if (e.key === 'Escape' || e.code === 'KeyP') {
        if (currentPhase === 'playing') {
          e.preventDefault();
          handlePause();
        } else if (currentPhase === 'paused') {
          e.preventDefault();
          handleResume();
        }
        return;
      }

      if (e.code === 'KeyM') {
        handleToggleMute();
        return;
      }

      if (e.code === 'KeyR' && currentPhase === 'playing') {
        handleRestart();
        return;
      }

      if (currentPhase === 'playing') {
        if (
          e.key === 'ArrowUp' ||
          e.key === 'ArrowDown' ||
          e.code === 'KeyW' ||
          e.code === 'KeyS'
        ) {
          e.preventDefault();
          keysPressedRef.current.add(
            e.key === 'ArrowUp' || e.key === 'ArrowDown' ? e.key : e.code,
          );
        }

        // Number keys 1-8 jump cleanly to Do..High Do for quick testing & accessibility
        if (e.key >= '1' && e.key <= '8') {
          const idx = Number.parseInt(e.key, 10) - 1;
          manualPitchActiveRef.current = true;
          manualPitchNormRef.current = SOLFEGE_SCALE[idx].normalizedHeight;
        }
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      keysPressedRef.current.delete(e.key);
      keysPressedRef.current.delete(e.code);
    };

    const clearKeys = () => {
      keysPressedRef.current.clear();
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', clearKeys);
    document.addEventListener('visibilitychange', clearKeys);

    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', clearKeys);
      document.removeEventListener('visibilitychange', clearKeys);
    };
  }, [
    handleClosePreview,
    handlePause,
    handleRestart,
    handleResume,
    handleStartGame,
    handleToggleMute,
    recorder.previewClip,
    showAndroidModal,
  ]);

  return (
    <main className="relative h-[100dvh] w-screen overflow-hidden bg-[#1a1512] text-white">
      {/* Warm Atmospheric Portrait Fallback Backdrop (visible before camera opens or without webcam) */}
      <div
        aria-hidden="true"
        className="fixed inset-0 z-0"
        style={{
          background:
            'radial-gradient(circle at 30% 42%, #4a3b32 0%, #2b231f 52%, #171311 100%)',
        }}
      />

      {/* Full-Screen Live Front-Facing Mirrored Camera Background (face unobstructed on left) */}
      <video
        ref={videoRef}
        playsInline
        muted
        autoPlay
        aria-label="Front camera live background"
        className={`fixed inset-0 z-0 h-full w-full object-cover -scale-x-100 transition-opacity duration-300 ${
          mediaState.hasVideo ? 'opacity-100' : 'opacity-0'
        }`}
      />

      {/* Full-Screen Transparent Three.js Diagonal AR Layer (road bottom-center to right, wooden Do-Do walls on right) */}
      <div
        ref={mountRef}
        className="fixed inset-0 z-10 h-full w-full"
        onPointerMove={(e) => {
          if (phaseRef.current !== 'playing' || mediaState.hasAudio || e.buttons === 0) return;
          const norm = 1 - e.clientY / Math.max(1, window.innerHeight);
          manualPitchActiveRef.current = true;
          manualPitchNormRef.current = Math.max(0.05, Math.min(0.95, norm));
        }}
        onPointerDown={(e) => {
          if (phaseRef.current !== 'playing' || mediaState.hasAudio) return;
          const norm = 1 - e.clientY / Math.max(1, window.innerHeight);
          manualPitchActiveRef.current = true;
          manualPitchNormRef.current = Math.max(0.05, Math.min(0.95, norm));
        }}
      />

      {/* Subtle top & bottom gradient scrims for crisp HUD legibility */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-x-0 top-0 z-[15] h-24"
        style={{
          background: 'linear-gradient(to bottom, rgba(12,10,9,0.5) 0%, rgba(12,10,9,0) 100%)',
        }}
      />
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-x-0 bottom-0 z-[15] h-24"
        style={{
          background: 'linear-gradient(to top, rgba(12,10,9,0.48) 0%, rgba(12,10,9,0) 100%)',
        }}
      />

      {/* Title Screen Overlay */}
      {phase === 'title' && (
        <TitleOverlay
          vocalPreset={vocalPreset}
          baseDoHz={baseDoHz}
          livePitchHz={liveTitlePitchHz}
          mediaState={mediaState}
          bestScore={hud.bestScore}
          onSelectPreset={(preset) => {
            setVocalPreset(preset);
            if (preset !== 'custom') {
              ensureAudioEngine().playReferenceTone(VOCAL_RANGE_PRESETS[preset].baseDoHz);
            }
          }}
          onChangeCustomBaseHz={(hz) => setCustomBaseDoHz(hz)}
          onPlayReferenceDo={handlePlayReferenceDo}
          onCalibrateFromVoice={handleCalibrateFromVoice}
          onStartGame={handleStartGame}
          onStartPracticeMode={handleStartPracticeMode}
          onOpenAndroidModal={() => setShowAndroidModal(true)}
        />
      )}

      {/* Active Playing HUD, Left-Side Pitch Gauge & Prominent Record Button */}
      {(phase === 'playing' || phase === 'paused') && (
        <GameHUD
          hud={hud}
          gaugeRefs={{
            fillRef: gaugeFillRef,
            thumbRef: gaugeThumbRef,
            hzLabelRef: gaugeHzLabelRef,
            noteLabelRef: gaugeNoteLabelRef,
          }}
          vocalPreset={vocalPreset}
          muted={muted}
          isRecording={recorder.isRecording}
          recordingSeconds={recorder.recordingSeconds}
          hasMic={mediaState.hasAudio}
          onCycleVocalRange={handleCycleVocalRange}
          onToggleMute={handleToggleMute}
          onToggleRecord={handleToggleRecord}
          onPause={handlePause}
          onRestart={handleRestart}
        />
      )}

      {/* Pause Modal (hidden while previewing recorded video) */}
      {!recorder.previewClip && (
        <StatusModal
          phase={phase}
          score={hud.score}
          bestScore={hud.bestScore}
          gatesCleared={hud.gatesCleared}
          vocalPreset={vocalPreset}
          onSelectVocalPreset={(preset) => setVocalPreset(preset)}
          onResume={handleResume}
          onRestart={handleRestart}
          onBackToTitle={handleBackToTitle}
        />
      )}

      {/* Funny Voice Recording Preview & Save Modal */}
      <RecordingPreviewModal
        clip={recorder.previewClip}
        onSave={recorder.downloadPreview}
        onClose={handleClosePreview}
      />

      {/* Download for Android + PWA Install Modal */}
      <AndroidDownloadModal
        isOpen={showAndroidModal}
        onClose={() => setShowAndroidModal(false)}
      />

      {/* Recorder error notification if unsupported */}
      {recorder.recorderError && (
        <div
          role="status"
          className="fixed bottom-24 left-1/2 -translate-x-1/2 z-50 rounded-xl bg-[#7f1d1d] border border-[#fca5a5]/45 px-4 py-2 text-xs font-semibold text-white shadow-lg"
        >
          {recorder.recorderError}
        </div>
      )}
    </main>
  );
}
