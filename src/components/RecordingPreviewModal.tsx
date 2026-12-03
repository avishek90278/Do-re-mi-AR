import React, { useEffect, useRef, useState } from 'react';
import { Download, RotateCcw, Sparkles, X } from 'lucide-react';
import { RecordedClipPreview } from '../hooks/useGameplayRecorder';

interface RecordingPreviewModalProps {
  clip: RecordedClipPreview | null;
  onSave: () => void;
  onClose: () => void;
}

type PlaybackFunMode = 'slightly-high' | 'playful' | 'chipmunk' | 'deep';

const PLAYBACK_MODES: { id: PlaybackFunMode; label: string; rate: number }[] = [
  { id: 'slightly-high', label: 'Slightly High', rate: 1.0 },
  { id: 'playful', label: 'Playful 1.12x', rate: 1.12 },
  { id: 'chipmunk', label: 'Higher 1.24x', rate: 1.24 },
  { id: 'deep', label: 'Deep 0.85x', rate: 0.85 },
];

export const RecordingPreviewModal: React.FC<RecordingPreviewModalProps> = ({
  clip,
  onSave,
  onClose,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  // Default to 1.0x so the gently-shifted recorded voice is NOT double-pitched!
  const [playbackMode, setPlaybackMode] = useState<PlaybackFunMode>('slightly-high');
  const [savedNotice, setSavedNotice] = useState(false);

  useEffect(() => {
    if (!clip) {
      setSavedNotice(false);
      setPlaybackMode('slightly-high');
      return;
    }
    const videoEl = videoRef.current;
    if (!videoEl) return;

    const chosen = PLAYBACK_MODES.find((m) => m.id === playbackMode) ?? PLAYBACK_MODES[0];
    const v = videoEl as HTMLVideoElement & {
      preservesPitch?: boolean;
      mozPreservesPitch?: boolean;
      webkitPreservesPitch?: boolean;
    };
    v.preservesPitch = false;
    v.mozPreservesPitch = false;
    v.webkitPreservesPitch = false;
    videoEl.playbackRate = chosen.rate;
  }, [clip, playbackMode]);

  if (!clip) return null;

  const handleSaveClick = () => {
    onSave();
    setSavedNotice(true);
  };

  return (
    <div
      data-testid="recording-preview-modal"
      role="dialog"
      aria-modal="true"
      aria-labelledby="recording-preview-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/82 p-3 sm:p-5"
    >
      <div className="relative flex max-h-[94dvh] w-full max-w-md flex-col rounded-2xl bg-[#1f1611] border-2 border-[#d9a66b]/50 p-4 sm:p-5 text-[#fffbeb] shadow-[0_24px_64px_rgba(0,0,0,0.85)]">
        <button
          type="button"
          onClick={onClose}
          aria-label="Close recording preview"
          className="absolute right-3.5 top-3.5 flex h-10 w-10 items-center justify-center rounded-xl bg-[#2f221a] text-[#fde68a] hover:bg-[#3f2e23] transition-colors cursor-pointer"
        >
          <X className="h-5 w-5" />
        </button>

        <div className="pr-11">
          <h2
            id="recording-preview-title"
            className="text-xl font-extrabold tracking-tight text-white"
          >
            Preview Your Video
          </h2>
          <p className="mt-0.5 flex items-center gap-1.5 text-xs text-[#fdba74]">
            <Sparkles className="h-3.5 w-3.5 shrink-0" />
            Slightly High Voice Applied · {clip.durationSec}s clip
          </p>
        </div>

        {/* Recorded Full-Screen AR Video Preview */}
        <div className="mt-3 overflow-hidden rounded-xl border border-[#d9a66b]/35 bg-black flex items-center justify-center max-h-[50dvh]">
          <video
            ref={videoRef}
            src={clip.url}
            controls
            playsInline
            autoPlay
            loop
            className="h-full max-h-[50dvh] w-full object-contain"
          />
        </div>

        {/* Voice Effect Preview Selector */}
        <div className="mt-3">
          <div className="text-[11px] font-bold text-[#e7d4bf]/85 mb-1.5">
            Preview Voice Pitch
          </div>
          <div
            role="group"
            aria-label="Funny playback voice mode"
            className="grid grid-cols-2 sm:grid-cols-4 gap-1 rounded-xl bg-[#140e0b] p-1 border border-[#d9a66b]/25"
          >
            {PLAYBACK_MODES.map((m) => {
              const active = playbackMode === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setPlaybackMode(m.id)}
                  className={`min-h-[36px] rounded-lg px-2 py-1 text-[11px] font-bold transition-colors cursor-pointer whitespace-nowrap ${
                    active
                      ? 'bg-[#f97316] text-[#1a110b]'
                      : 'text-[#e7d4bf]/80 hover:text-white hover:bg-[#2a1e17]'
                  }`}
                >
                  {m.label}
                </button>
              );
            })}
          </div>
        </div>

        {savedNotice && (
          <p className="mt-2.5 text-xs font-semibold text-[#86efac]">
            Video saved to your device downloads!
          </p>
        )}

        {/* Save & Resume Actions */}
        <div className="mt-4 flex flex-col sm:flex-row gap-2.5">
          <button
            type="button"
            onClick={handleSaveClick}
            className="flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-xl bg-[#22c55e] px-5 py-3 text-sm font-extrabold text-[#052e16] hover:bg-[#4ade80] active:scale-[0.98] transition-all cursor-pointer shadow-lg whitespace-nowrap"
          >
            <Download className="h-5 w-5 shrink-0" />
            Save Video
          </button>

          <button
            type="button"
            onClick={onClose}
            className="flex min-h-[48px] items-center justify-center gap-2 rounded-xl bg-[#2f221a] border border-[#d9a66b]/35 px-4 py-3 text-sm font-bold text-[#fef3c7] hover:bg-[#3f2e23] transition-colors cursor-pointer whitespace-nowrap"
          >
            <RotateCcw className="h-4 w-4 shrink-0" />
            Back to Game
          </button>
        </div>
      </div>
    </div>
  );
};
