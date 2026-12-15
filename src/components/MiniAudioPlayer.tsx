import React from 'react';
import { Pause, Play, SkipBack, SkipForward } from 'lucide-react';
import type { AudioPlaybackSpeed, PlaylistItem } from '../types/domain';

interface MiniAudioPlayerProps {
  track: PlaylistItem | null;
  isPlaying: boolean;
  speed: AudioPlaybackSpeed;
  onTogglePlayPause: () => void;
  onPrev: () => void;
  onNext: () => void;
  onCycleSpeed: () => void;
  onOpenBriefings: () => void;
}

export function MiniAudioPlayer({
  track,
  isPlaying,
  speed,
  onTogglePlayPause,
  onPrev,
  onNext,
  onCycleSpeed,
  onOpenBriefings,
}: MiniAudioPlayerProps) {
  if (!track) return null;

  return (
    <div
      role="region"
      aria-label="Commute audio player"
      className="fixed bottom-0 left-0 right-0 z-40 liquid-glass border-t border-slate-200/80 dark:border-slate-800/80"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-8 h-14 flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={onOpenBriefings}
          className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer"
        >
          {track.coverImage ? (
            <img
              src={track.coverImage}
              alt={`${track.title} thumbnail`}
              referrerPolicy="no-referrer"
              className="w-9 h-9 rounded-lg object-cover shrink-0"
            />
          ) : (
            <div className="w-9 h-9 rounded-lg bg-sky-700/15 dark:bg-sky-400/15 shrink-0" />
          )}
          <div className="min-w-0">
            <div className="text-xs font-semibold text-slate-900 dark:text-white truncate">
              {track.title}
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
              {track.subtitle}
            </div>
          </div>
        </button>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={onPrev}
            aria-label="Previous briefing"
            className="p-2 rounded-lg text-slate-700 dark:text-slate-200 hover:bg-slate-900/5 dark:hover:bg-white/10 cursor-pointer min-h-[40px] min-w-[40px] flex items-center justify-center"
          >
            <SkipBack className="w-4 h-4" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={onTogglePlayPause}
            aria-label={isPlaying ? 'Pause audio' : 'Play audio'}
            className="w-10 h-10 rounded-full bg-sky-700 hover:bg-sky-800 text-white flex items-center justify-center cursor-pointer shrink-0"
          >
            {isPlaying ? (
              <Pause className="w-4 h-4" aria-hidden="true" />
            ) : (
              <Play className="w-4 h-4 translate-x-0.5" aria-hidden="true" />
            )}
          </button>

          <button
            type="button"
            onClick={onNext}
            aria-label="Next briefing"
            className="p-2 rounded-lg text-slate-700 dark:text-slate-200 hover:bg-slate-900/5 dark:hover:bg-white/10 cursor-pointer min-h-[40px] min-w-[40px] flex items-center justify-center"
          >
            <SkipForward className="w-4 h-4" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={onCycleSpeed}
            aria-label={`Change playback speed, currently ${speed}x`}
            className="ml-1 px-2.5 py-1.5 rounded-lg bg-slate-900/5 dark:bg-white/10 text-xs font-mono font-semibold text-slate-800 dark:text-slate-100 cursor-pointer min-h-[36px]"
          >
            {speed}x
          </button>
        </div>
      </div>
    </div>
  );
}
