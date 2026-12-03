import React from 'react';
import { SOLFEGE_SCALE } from '../config/constants';

export interface PitchGaugeRefs {
  fillRef: React.RefObject<HTMLDivElement | null>;
  thumbRef: React.RefObject<HTMLDivElement | null>;
  hzLabelRef: React.RefObject<HTMLSpanElement | null>;
  noteLabelRef: React.RefObject<HTMLSpanElement | null>;
}

interface PitchGaugeProps {
  gaugeRefs: PitchGaugeRefs;
  targetNoteIndex: number;
}

/**
 * Sleek translucent left-side vertical pill-shaped pitch gauge floating cleanly
 * over the left camera side (matching the viral AR filter alignment).
 * Fills smoothly from green -> yellow -> red via a compositor-only top-down mask.
 */
export const PitchGauge: React.FC<PitchGaugeProps> = ({ gaugeRefs, targetNoteIndex }) => {
  return (
    <aside
      aria-label="Vocal pitch meter"
      className="pointer-events-none fixed left-4 sm:left-7 top-[56%] -translate-y-1/2 z-20 flex flex-col items-center gap-2 select-none"
    >
      <div className="flex items-center gap-2">
        {/* Sleek translucent pill track (clean floating style over player's face) */}
        <div className="relative h-[38vh] min-h-[210px] max-h-[340px] w-4 sm:w-5 rounded-full bg-white/25 border border-white/35 p-[2px] shadow-[0_6px_18px_rgba(0,0,0,0.45)] overflow-hidden">
          <div className="relative h-full w-full rounded-full overflow-hidden bg-white/15">
            <div
              ref={gaugeRefs.fillRef}
              className="absolute inset-0 rounded-full"
              style={{
                background:
                  'linear-gradient(to top, #22c55e 0%, #84cc16 32%, #facc15 58%, #f97316 80%, #ef4444 100%)',
                clipPath: 'inset(92% 0 0 0)',
                willChange: 'clip-path',
              }}
            />

            {/* Target gate horizontal notch inside the meter */}
            {SOLFEGE_SCALE.map((note) => {
              const isTarget = note.index === targetNoteIndex;
              if (!isTarget) return null;
              return (
                <div
                  key={note.index}
                  className="absolute left-0 right-0 pointer-events-none"
                  style={{ bottom: `${note.normalizedHeight * 100}%` }}
                >
                  <div className="h-[3px] w-full bg-white shadow-[0_0_6px_rgba(0,0,0,0.9)]" />
                </div>
              );
            })}
          </div>

          {/* Subtle white pitch indicator line */}
          <div
            ref={gaugeRefs.thumbRef}
            className="absolute left-0 right-0 h-[3px] rounded-full bg-white shadow-sm"
            style={{
              bottom: '8%',
              willChange: 'bottom',
            }}
          />
        </div>

        {/* Minimal crisp note ticks aligned beside the gauge */}
        <div className="relative h-[38vh] min-h-[210px] max-h-[340px] w-8">
          {SOLFEGE_SCALE.map((note) => {
            const isTarget = note.index === targetNoteIndex;
            const label = note.index === 7 ? 'Do↑' : note.syllable;
            return (
              <span
                key={note.index}
                className={`absolute left-0 -translate-y-1/2 text-[11px] font-extrabold tracking-tight transition-transform duration-150 ${
                  isTarget ? 'text-[#fef08a] scale-115' : 'text-white/75'
                }`}
                style={{
                  bottom: `${note.normalizedHeight * 100}%`,
                  textShadow: '0 1px 4px rgba(0,0,0,0.95)',
                }}
              >
                {label}
              </span>
            );
          })}
        </div>
      </div>

      {/* Compact live Hz & note readout */}
      <div className="flex flex-col items-center rounded-lg bg-[#1a130e]/78 px-2 py-1 text-center shadow-md min-w-[54px]">
        <span
          ref={gaugeRefs.noteLabelRef}
          className="text-xs font-extrabold text-[#fef3c7] leading-none"
        >
          Do
        </span>
        <span
          ref={gaugeRefs.hzLabelRef}
          className="mt-0.5 font-mono text-[10px] tabular-nums text-[#fdba74] leading-none"
        >
          — Hz
        </span>
      </div>
    </aside>
  );
};
