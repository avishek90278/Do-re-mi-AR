import React from 'react';
import { Pause, Volume2, VolumeX, Video, Square, Sliders, RotateCcw } from 'lucide-react';
import { VocalRangePresetId, VOCAL_RANGE_PRESETS } from '../config/constants';
import { PitchGauge, PitchGaugeRefs } from './PitchGauge';

export interface HudSnapshot {
  score: number;
  bestScore: number;
  streak: number;
  gatesCleared: number;
  isBlocked: boolean;
  blockedDirection: 'none' | 'too-high' | 'too-low';
  nextNoteLabel: string;
  nextNoteIndex: number;
  nextNoteTargetHz: number;
  feedbackBanner: { text: string; tone: 'pass' | 'octave' | 'coach' } | null;
}

interface GameHUDProps {
  hud: HudSnapshot;
  gaugeRefs: PitchGaugeRefs;
  vocalPreset: VocalRangePresetId;
  muted: boolean;
  isRecording: boolean;
  recordingSeconds: number;
  hasMic: boolean;
  onCycleVocalRange: () => void;
  onToggleMute: () => void;
  onToggleRecord: () => void;
  onPause: () => void;
  onRestart: () => void;
}

function formatRecTime(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${s < 10 ? '0' : ''}${s}`;
}

export const GameHUD: React.FC<GameHUDProps> = ({
  hud,
  gaugeRefs,
  vocalPreset,
  muted,
  isRecording,
  recordingSeconds,
  hasMic,
  onCycleVocalRange,
  onToggleMute,
  onToggleRecord,
  onPause,
  onRestart,
}) => {
  const rangeLabel =
    vocalPreset === 'custom' ? 'Custom' : VOCAL_RANGE_PRESETS[vocalPreset].shortLabel;

  return (
    <div className="pointer-events-none fixed inset-0 z-20 select-none">
      {/* Top HUD Bar */}
      <div className="flex items-start justify-between gap-2 px-2.5 pt-2.5 sm:px-5 sm:pt-4">
        {/* Top-Left (Camera Side): Score, Streak & Target Note */}
        <div className="flex items-center gap-2.5 rounded-2xl bg-[#1a130e]/88 border border-[#d9a66b]/40 px-3 py-2 shadow-lg">
          <div>
            <div className="text-[10px] font-bold uppercase tracking-wider text-[#d6bfa8]/75 leading-none">
              Score
            </div>
            <div
              data-testid="hud-score"
              className="font-mono text-xl sm:text-2xl font-extrabold tabular-nums text-[#fffbeb] leading-tight"
            >
              {Math.round(hud.score)}
            </div>
          </div>
          <div className="h-7 w-[1px] bg-[#d9a66b]/25" />
          <div className="flex flex-col text-[11px] font-semibold text-[#fde68a]/90 tabular-nums leading-snug">
            <span>
              Next <strong className="text-[#fef08a]">{hud.nextNoteLabel}</strong>
            </span>
            <span className="text-[#d6bfa8]/80">{Math.round(hud.nextNoteTargetHz)} Hz</span>
          </div>
        </div>

        {/* Top-Right (Game Side): Compact Utility Controls */}
        <div className="pointer-events-auto flex items-center gap-1.5">
          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onCycleVocalRange();
            }}
            aria-label={`Switch vocal range (currently ${rangeLabel})`}
            className="flex min-h-[42px] items-center justify-center gap-1 rounded-xl bg-[#1a130e]/88 border border-[#d9a66b]/40 px-2.5 text-xs font-bold text-[#fef3c7] hover:bg-[#2d2018] shadow-lg transition-colors cursor-pointer whitespace-nowrap"
          >
            <Sliders className="h-3.5 w-3.5 text-[#fb923c] shrink-0" />
            <span>{rangeLabel}</span>
          </button>

          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleMute();
            }}
            aria-label={muted ? 'Unmute sound effects' : 'Mute sound effects'}
            className="flex h-[42px] w-[42px] items-center justify-center rounded-xl bg-[#1a130e]/88 border border-[#d9a66b]/40 text-[#fffbeb] hover:bg-[#2d2018] shadow-lg transition-colors cursor-pointer"
          >
            {muted ? <VolumeX className="h-4 w-4 text-[#f87171]" /> : <Volume2 className="h-4 w-4" />}
          </button>

          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onRestart();
            }}
            aria-label="Restart from Do"
            className="hidden sm:flex h-[42px] w-[42px] items-center justify-center rounded-xl bg-[#1a130e]/88 border border-[#d9a66b]/40 text-[#fffbeb] hover:bg-[#2d2018] shadow-lg transition-colors cursor-pointer"
          >
            <RotateCcw className="h-4 w-4" />
          </button>

          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onPause();
            }}
            aria-label="Pause game"
            className="flex h-[42px] w-[42px] items-center justify-center rounded-xl bg-[#1a130e]/88 border border-[#d9a66b]/40 text-[#fffbeb] hover:bg-[#2d2018] shadow-lg transition-colors cursor-pointer"
          >
            <Pause className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Left-Side Vertical Pill-Shaped Pitch Gauge (inside Left Camera Panel edge) */}
      <PitchGauge gaugeRefs={gaugeRefs} targetNoteIndex={hud.nextNoteIndex} />

      {/* Live non-crashing pitch guidance banner over Right 3D Game Half when waiting at a wooden wall */}
      {hud.isBlocked && (
        <div
          data-testid="blocked-coach-banner"
          className="fixed left-[75%] top-20 -translate-x-1/2 z-20 max-w-[44vw] text-center"
        >
          <div className="rounded-xl bg-[#1f1611]/92 border border-[#fb923c]/70 px-3 py-1.5 text-xs sm:text-sm font-extrabold text-[#fef08a] shadow-lg whitespace-nowrap">
            {hud.blockedDirection === 'too-high'
              ? `Sing Lower ↓ for ${hud.nextNoteLabel}`
              : `Sing Higher ↑ for ${hud.nextNoteLabel}`}
          </div>
        </div>
      )}

      {/* Celebratory Pass / Octave Toast */}
      {!hud.isBlocked && hud.feedbackBanner && (
        <div className="fixed left-[75%] top-20 -translate-x-1/2 z-20">
          <div
            className={`rounded-xl px-3.5 py-1.5 text-xs sm:text-sm font-extrabold tracking-wide shadow-lg border whitespace-nowrap ${
              hud.feedbackBanner.tone === 'octave'
                ? 'bg-[#713f12]/92 border-[#fde047]/65 text-[#fef08a]'
                : 'bg-[#14532d]/92 border-[#86efac]/55 text-[#dcfce7]'
            }`}
          >
            {hud.feedbackBanner.text}
          </div>
        </div>
      )}

      {/* Prominent Bottom-Center Record Funny Video Button (Easy One-Thumb Reach) */}
      <div className="pointer-events-auto fixed bottom-9 left-1/2 -translate-x-1/2 z-20">
        <button
          type="button"
          tabIndex={-1}
          data-testid="record-button"
          onClick={(e) => {
            e.currentTarget.blur();
            onToggleRecord();
          }}
          aria-label={isRecording ? 'Stop recording and preview video' : 'Record funny voice video'}
          className={`flex min-h-[48px] items-center justify-center gap-2 rounded-full border-2 px-5 py-2.5 text-sm font-extrabold shadow-[0_10px_28px_rgba(0,0,0,0.65)] active:scale-[0.97] transition-all cursor-pointer whitespace-nowrap ${
            isRecording
              ? 'bg-[#dc2626] border-[#fecaca] text-white'
              : 'bg-[#1a130e]/92 border-[#f97316] text-[#fffbeb] hover:bg-[#2d2018]'
          }`}
        >
          {isRecording ? (
            <>
              <Square className="h-4 w-4 fill-current shrink-0" />
              <span className="font-mono tabular-nums">
                Stop &amp; Preview · {formatRecTime(recordingSeconds)}
              </span>
            </>
          ) : (
            <>
              <Video className="h-4 w-4 text-[#fb923c] shrink-0" />
              <span>Record Funny Video</span>
            </>
          )}
        </button>
      </div>

      {/* Subtle bottom control hint */}
      <div className="fixed bottom-2.5 left-1/2 -translate-x-1/2 text-center">
        <p
          className="text-[11px] font-semibold text-white/80 whitespace-nowrap"
          style={{ textShadow: '0 1px 4px rgba(0,0,0,0.9)' }}
        >
          {hasMic
            ? `Match "${hud.nextNoteLabel}" to pass · Never crashes · P Pause`
            : `Practice Mode · Drag right side or press 1–8 for "${hud.nextNoteLabel}"`}
        </p>
      </div>
    </div>
  );
};
