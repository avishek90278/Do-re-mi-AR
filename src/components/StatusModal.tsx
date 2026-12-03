import React from 'react';
import { Play, RotateCcw, Home, Sliders } from 'lucide-react';
import { GamePhase } from '../game/rules';
import { VOCAL_RANGE_PRESETS, VocalRangePresetId } from '../config/constants';

interface StatusModalProps {
  phase: GamePhase;
  score: number;
  bestScore: number;
  gatesCleared: number;
  vocalPreset: VocalRangePresetId;
  onSelectVocalPreset: (preset: Exclude<VocalRangePresetId, 'custom'>) => void;
  onResume: () => void;
  onRestart: () => void;
  onBackToTitle: () => void;
}

export const StatusModal: React.FC<StatusModalProps> = ({
  phase,
  score,
  bestScore,
  gatesCleared,
  vocalPreset,
  onSelectVocalPreset,
  onResume,
  onRestart,
  onBackToTitle,
}) => {
  if (phase !== 'paused') {
    return null;
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="status-modal-title"
      className="fixed inset-0 z-40 flex items-center justify-center bg-black/72 p-4"
    >
      <div className="w-full max-w-sm rounded-2xl bg-[#1f1611] border-2 border-[#d9a66b]/45 p-6 text-[#fffbeb] shadow-[0_24px_60px_rgba(0,0,0,0.8)]">
        <div className="text-center">
          <h2
            id="status-modal-title"
            className="text-2xl sm:text-3xl font-extrabold tracking-tight text-white"
          >
            Paused
          </h2>
          <p className="mt-1 text-sm text-[#e7d4bf]/80">
            Adjust your vocal range or jump right back in.
          </p>
        </div>

        <div className="mt-4 grid grid-cols-3 gap-2 text-center">
          <div className="rounded-xl bg-[#2a1e17] border border-[#d9a66b]/25 px-2 py-2.5">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-[#d6bfa8]/75">
              Score
            </div>
            <div className="mt-0.5 font-mono text-xl font-extrabold tabular-nums text-[#fbbf24]">
              {score}
            </div>
          </div>
          <div className="rounded-xl bg-[#2a1e17] border border-[#d9a66b]/25 px-2 py-2.5">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-[#d6bfa8]/75">
              Best
            </div>
            <div className="mt-0.5 font-mono text-xl font-extrabold tabular-nums text-white">
              {bestScore}
            </div>
          </div>
          <div className="rounded-xl bg-[#2a1e17] border border-[#d9a66b]/25 px-2 py-2.5">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-[#d6bfa8]/75">
              Gates
            </div>
            <div className="mt-0.5 font-mono text-xl font-extrabold tabular-nums text-[#4ade80]">
              {gatesCleared}
            </div>
          </div>
        </div>

        {/* Quick Vocal Range Switcher */}
        <div className="mt-4">
          <div className="flex items-center justify-between text-xs font-semibold text-[#e7d4bf]/85 mb-2">
            <span className="flex items-center gap-1.5">
              <Sliders className="h-3.5 w-3.5 text-[#fb923c]" />
              Vocal Range
            </span>
            <span className="text-[#d6bfa8]/70">High selected by default</span>
          </div>
          <div className="grid grid-cols-3 gap-1.5 rounded-xl bg-[#140e0b] p-1 border border-[#d9a66b]/25">
            {(['high', 'mid', 'low'] as const).map((id) => {
              const preset = VOCAL_RANGE_PRESETS[id];
              const active = vocalPreset === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => onSelectVocalPreset(id)}
                  className={`min-h-[40px] rounded-lg px-2 py-1.5 text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                    active
                      ? 'bg-[#f97316] text-[#1a110b] shadow-sm'
                      : 'text-[#e7d4bf]/80 hover:text-white hover:bg-[#2a1e17]'
                  }`}
                >
                  {preset.shortLabel} ({preset.noteLabel})
                </button>
              );
            })}
          </div>
        </div>

        <div className="mt-5 flex flex-col gap-2.5">
          <button
            type="button"
            onClick={onResume}
            className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[#f97316] px-5 py-3 text-base font-extrabold text-[#1a110b] hover:bg-[#fb923c] active:scale-[0.98] transition-all cursor-pointer shadow-lg"
          >
            <Play className="h-5 w-5 fill-current" />
            Resume
          </button>

          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={onRestart}
              className="flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#2f221a] border border-[#d9a66b]/30 px-4 py-2.5 text-sm font-semibold text-[#fef3c7] hover:bg-[#3f2e23] transition-colors cursor-pointer"
            >
              <RotateCcw className="h-4 w-4" />
              Restart
            </button>
            <button
              type="button"
              onClick={onBackToTitle}
              className="flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#2f221a] border border-[#d9a66b]/30 px-4 py-2.5 text-sm font-semibold text-[#fef3c7] hover:bg-[#3f2e23] transition-colors cursor-pointer"
            >
              <Home className="h-4 w-4" />
              Title
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
