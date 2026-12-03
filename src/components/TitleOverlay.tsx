import React from 'react';
import {
  Play,
  Smartphone,
  Volume2,
  Mic,
  AlertCircle,
  RefreshCw,
} from 'lucide-react';
import {
  VOCAL_RANGE_PRESETS,
  VocalRangePresetId,
  SOLFEGE_SCALE,
  frequencyForScaleStep,
} from '../config/constants';
import { frequencyToMusicalNoteName } from '../audio/pitchDetector';
import { MediaState } from '../hooks/useCameraAndMic';

interface TitleOverlayProps {
  vocalPreset: VocalRangePresetId;
  baseDoHz: number;
  livePitchHz: number | null;
  mediaState: MediaState;
  bestScore: number;
  onSelectPreset: (preset: VocalRangePresetId) => void;
  onChangeCustomBaseHz: (hz: number) => void;
  onPlayReferenceDo: () => void;
  onCalibrateFromVoice: () => void;
  onStartGame: () => void;
  onStartPracticeMode: () => void;
  onOpenAndroidModal: () => void;
}

export const TitleOverlay: React.FC<TitleOverlayProps> = ({
  vocalPreset,
  baseDoHz,
  livePitchHz,
  mediaState,
  bestScore,
  onSelectPreset,
  onChangeCustomBaseHz,
  onPlayReferenceDo,
  onCalibrateFromVoice,
  onStartGame,
  onStartPracticeMode,
  onOpenAndroidModal,
}) => {
  const highDoHz = frequencyForScaleStep(baseDoHz, 12);
  const showPermissionError =
    mediaState.status === 'denied' || mediaState.status === 'unavailable';

  return (
    <div className="fixed inset-0 z-30 flex flex-col justify-between px-4 py-5 sm:px-6 sm:py-7 pointer-events-none">
      {/* Top Negative-Space Title Emblem (Wood & Brass Inline SVG Lockup) */}
      <header className="flex flex-col items-center text-center pointer-events-auto">
        <svg
          viewBox="0 0 388 106"
          className="w-[290px] sm:w-[348px] h-auto drop-shadow-[0_12px_24px_rgba(0,0,0,0.65)]"
          role="img"
          aria-label="PitchRoll — Do Re Mi AR Voice Game"
        >
          {/* Carved wooden signboard silhouette */}
          <rect
            x="10"
            y="8"
            width="368"
            height="88"
            rx="18"
            fill="#26150a"
            stroke="#e8b873"
            strokeWidth="3.5"
          />
          <rect
            x="18"
            y="16"
            width="352"
            height="72"
            rx="12"
            fill="none"
            stroke="#a1622e"
            strokeWidth="1.5"
            opacity="0.7"
          />
          {/* Orange rolling acoustic orb emblem */}
          <circle cx="48" cy="52" r="16.5" fill="#f97316" stroke="#fef3c7" strokeWidth="2.4" />
          <path d="M33 52h30" stroke="#451a03" strokeWidth="2.4" />
          <circle cx="43" cy="46" r="3.8" fill="#ffedd5" opacity="0.65" />
          {/* Rising solfege acoustic bars */}
          <rect x="330" y="59" width="6" height="14" rx="3" fill="#22c55e" />
          <rect x="340" y="48" width="6" height="25" rx="3" fill="#facc15" />
          <rect x="350" y="34" width="6" height="39" rx="3" fill="#ef4444" />
          {/* Title Typography */}
          <text
            x="194"
            y="50"
            textAnchor="middle"
            fill="#fffbeb"
            fontFamily="Outfit, system-ui, sans-serif"
            fontWeight="800"
            fontSize="34"
            letterSpacing="-0.5"
          >
            PitchRoll
          </text>
          <text
            x="194"
            y="73"
            textAnchor="middle"
            fill="#fdba74"
            fontFamily="Plus Jakarta Sans, system-ui, sans-serif"
            fontWeight="700"
            fontSize="10.5"
            letterSpacing="2.1"
          >
            DO · RE · MI · FA · SO · LA · TI · DO
          </text>
        </svg>

        {bestScore > 0 && (
          <p
            className="mt-1.5 text-xs font-bold text-[#fef08a] tabular-nums"
            style={{ textShadow: '0 2px 6px rgba(0,0,0,0.85)' }}
          >
            Best Score {bestScore}
          </p>
        )}
      </header>

      {/* Center clear window left wide open so player sees the live 3D road, orange ball & gates */}
      <div className="flex-1" />

      {/* Bottom Thumb-Zone Action Deck */}
      <section className="mx-auto w-full max-w-md pointer-events-auto">
        <div className="rounded-2xl bg-[#1a130e]/92 border border-[#d9a66b]/40 p-4 sm:p-5 text-[#fffbeb] shadow-[0_18px_50px_rgba(0,0,0,0.75)]">
          {/* Vocal Range Calibration Bar */}
          <div>
            <div className="flex items-center justify-between gap-2 mb-2">
              <span className="text-xs font-bold tracking-wide text-[#fef3c7]">
                Vocal Range
              </span>
              <span className="font-mono text-xs tabular-nums text-[#fdba74]">
                Do {Math.round(baseDoHz)} Hz ({frequencyToMusicalNoteName(baseDoHz)}) – Do↑{' '}
                {Math.round(highDoHz)} Hz
              </span>
            </div>

            <div
              role="group"
              aria-label="Vocal range preset"
              className="grid grid-cols-4 gap-1 rounded-xl bg-[#110c09] p-1 border border-[#d9a66b]/25"
            >
              {(['high', 'mid', 'low', 'custom'] as const).map((id) => {
                const active = vocalPreset === id;
                const label = id === 'custom' ? 'Custom' : VOCAL_RANGE_PRESETS[id].shortLabel;
                return (
                  <button
                    key={id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => onSelectPreset(id)}
                    className={`min-h-[40px] rounded-lg px-2 py-1.5 text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                      active
                        ? 'bg-[#f97316] text-[#1a110b] shadow-sm'
                        : 'text-[#e7d4bf]/80 hover:text-white hover:bg-[#2a1e17]'
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>

            {/* Custom Base Do Slider + Reference Tone & Voice Calibration */}
            {vocalPreset === 'custom' && (
              <div className="mt-3 rounded-xl bg-[#251b14] border border-[#d9a66b]/25 p-3">
                <div className="flex items-center justify-between text-xs text-[#e7d4bf]">
                  <label htmlFor="custom-base-do">Base &ldquo;Do&rdquo; Frequency</label>
                  <span className="font-mono font-bold tabular-nums text-[#fde68a]">
                    {Math.round(baseDoHz)} Hz ({frequencyToMusicalNoteName(baseDoHz)})
                  </span>
                </div>
                <input
                  id="custom-base-do"
                  type="range"
                  min={98}
                  max={330}
                  step={1}
                  value={Math.round(baseDoHz)}
                  onChange={(e) => onChangeCustomBaseHz(Number(e.target.value))}
                  className="mt-2 w-full accent-[#f97316] cursor-pointer"
                />
                <div className="mt-2 flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={onPlayReferenceDo}
                    className="flex min-h-[36px] items-center gap-1.5 rounded-lg bg-[#33241b] px-3 py-1.5 text-xs font-semibold text-[#fef3c7] hover:bg-[#433024] transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <Volume2 className="h-3.5 w-3.5 text-[#fb923c]" />
                    Hear Do
                  </button>
                  <button
                    type="button"
                    onClick={onCalibrateFromVoice}
                    className="flex min-h-[36px] items-center gap-1.5 rounded-lg bg-[#33241b] px-3 py-1.5 text-xs font-semibold text-[#fef3c7] hover:bg-[#433024] transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <Mic className="h-3.5 w-3.5 text-[#4ade80]" />
                    {livePitchHz ? `Set to ${Math.round(livePitchHz)} Hz` : 'Sing Do to Set'}
                  </button>
                </div>
              </div>
            )}

            {/* Quick Reference Tone for Presets */}
            {vocalPreset !== 'custom' && (
              <div className="mt-2 flex items-center justify-between text-xs text-[#d6bfa8]/80">
                <span>
                  {SOLFEGE_SCALE.length} rising wooden gates · Pitch Hz controlled
                </span>
                <button
                  type="button"
                  onClick={onPlayReferenceDo}
                  className="inline-flex items-center gap-1 font-semibold text-[#fde68a] hover:text-white transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Volume2 className="h-3.5 w-3.5" />
                  Hear Do
                </button>
              </div>
            )}
          </div>

          {/* Camera / Microphone Permission Error Banner */}
          {showPermissionError && mediaState.errorMessage && (
            <div
              role="alert"
              className="mt-3 rounded-xl bg-[#451a1a] border border-[#f87171]/45 p-3 text-xs leading-relaxed text-[#fecaca]"
            >
              <div className="flex items-start gap-2">
                <AlertCircle className="h-4 w-4 shrink-0 text-[#f87171] mt-0.5" />
                <div>
                  <p className="font-semibold text-white">{mediaState.errorMessage}</p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={onStartGame}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#7f1d1d] px-2.5 py-1.5 font-semibold text-white hover:bg-[#991b1b] transition-colors cursor-pointer"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      Retry Camera &amp; Mic
                    </button>
                    <button
                      type="button"
                      onClick={onStartPracticeMode}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#2f221a] px-2.5 py-1.5 font-semibold text-[#fef3c7] hover:bg-[#3f2e23] transition-colors cursor-pointer"
                    >
                      Play Without Mic
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Primary Start Game CTA + Download for Android */}
          <div className="mt-4 flex flex-col gap-2.5">
            <button
              type="button"
              data-start="true"
              disabled={mediaState.status === 'requesting'}
              onClick={onStartGame}
              className="flex min-h-[52px] w-full items-center justify-center gap-2.5 rounded-xl bg-[#f97316] px-6 py-3 text-base font-extrabold text-[#1a110b] shadow-[0_8px_22px_rgba(249,115,22,0.4)] hover:bg-[#fb923c] active:scale-[0.98] disabled:opacity-70 transition-all cursor-pointer whitespace-nowrap"
            >
              <Play className="h-5 w-5 fill-current shrink-0" />
              {mediaState.status === 'requesting'
                ? 'Enabling Camera & Mic…'
                : 'Start Game'}
            </button>

            <button
              type="button"
              onClick={onOpenAndroidModal}
              className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-[#2a1f18] border border-[#d9a66b]/35 px-4 py-2.5 text-sm font-semibold text-[#fef3c7] hover:bg-[#3a2b21] active:scale-[0.99] transition-all cursor-pointer whitespace-nowrap"
            >
              <Smartphone className="h-4 w-4 text-[#4ade80] shrink-0" />
              Download for Android
            </button>
          </div>
        </div>

        {/* Flat single-line bottom safe-margin control hint */}
        <p
          className="mt-2.5 text-center text-[11px] font-semibold text-white/75 whitespace-nowrap"
          style={{ textShadow: '0 1px 4px rgba(0,0,0,0.9)' }}
        >
          Sing Do–Do to steer · ↑/↓ keys to test · P Pause
        </p>
      </section>
    </div>
  );
};
