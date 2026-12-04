import React, { useState } from 'react';

interface TitleOverlayProps {
  onStartAdaptive: () => void;
  onOpenCustom: () => void;
  onOpenMultiplayer: () => void;
  onOpenLeaderboard: () => void;
}

export const TitleOverlay: React.FC<TitleOverlayProps> = ({
  onStartAdaptive,
  onOpenCustom,
  onOpenMultiplayer,
  onOpenLeaderboard,
}) => {
  const [downloadStatus, setDownloadStatus] = useState<'idle' | 'loading' | 'done' | 'error'>('idle');

  const handleDownloadZip = async () => {
    if (downloadStatus === 'loading') return;
    setDownloadStatus('loading');
    try {
      const res = await fetch('/api/download');
      if (!res.ok) throw new Error('Download failed');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'mazemind-project.zip';
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 5000);
      setDownloadStatus('done');
      window.setTimeout(() => setDownloadStatus('idle'), 3000);
    } catch {
      setDownloadStatus('error');
      window.setTimeout(() => setDownloadStatus('idle'), 3000);
    }
  };

  return (
    <div className="fixed inset-0 z-30 flex flex-col justify-between p-8 md:p-14 pointer-events-none">
      <div className="my-auto max-w-lg pointer-events-auto">
        {/* Bespoke inline SVG Labyrinth Crest & Wordmark Lockup */}
        <div className="mb-6 flex items-center gap-4">
          <svg
            viewBox="0 0 64 64"
            className="h-14 w-14 shrink-0"
            aria-hidden="true"
          >
            <rect
              x="4"
              y="4"
              width="56"
              height="56"
              rx="10"
              fill="#121821"
              stroke="#334155"
              strokeWidth="2.5"
            />
            <path
              d="M16 16H48V32H32V24H40M16 16V48H32V40M48 38V48H38"
              fill="none"
              stroke="#10B981"
              strokeWidth="3.5"
              strokeLinecap="square"
            />
            <circle cx="24" cy="32" r="4" fill="#F59E0B" />
          </svg>
          <div>
            <h1 className="font-display text-4xl md:text-6xl font-extrabold tracking-tight text-slate-50 leading-none">
              MAZEMIND
            </h1>
            <p className="mt-1.5 text-sm md:text-base text-slate-400 font-medium tracking-wide">
              The Adaptive Labyrinth
            </p>
          </div>
        </div>

        <p className="text-sm md:text-base text-slate-300 leading-relaxed max-w-md mb-8">
          Navigate procedural stone corridors outsmarting A* hunters that learn from your speed, hits, and escape routes.
        </p>

        {/* Primary CTA + Compact Mode Actions */}
        <div className="flex flex-col gap-3 max-w-sm">
          <button
            type="button"
            data-start="true"
            onClick={onStartAdaptive}
            className="w-full px-6 py-3.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 active:translate-y-px text-slate-950 font-semibold text-base tracking-tight transition-colors whitespace-nowrap cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-400"
          >
            Enter Labyrinth
          </button>

          <div className="grid grid-cols-3 gap-2.5">
            <button
              type="button"
              onClick={onOpenCustom}
              className="px-3 py-2.5 rounded-lg bg-[#161D27] hover:bg-[#1E2735] border border-slate-700/60 text-slate-200 text-xs md:text-sm font-medium transition-colors whitespace-nowrap cursor-pointer focus-visible:outline-2 focus-visible:outline-emerald-400"
            >
              Custom Maze
            </button>
            <button
              type="button"
              onClick={onOpenMultiplayer}
              className="px-3 py-2.5 rounded-lg bg-[#161D27] hover:bg-[#1E2735] border border-slate-700/60 text-slate-200 text-xs md:text-sm font-medium transition-colors whitespace-nowrap cursor-pointer focus-visible:outline-2 focus-visible:outline-emerald-400"
            >
              Multiplayer
            </button>
            <button
              type="button"
              onClick={onOpenLeaderboard}
              className="px-3 py-2.5 rounded-lg bg-[#161D27] hover:bg-[#1E2735] border border-slate-700/60 text-slate-200 text-xs md:text-sm font-medium transition-colors whitespace-nowrap cursor-pointer focus-visible:outline-2 focus-visible:outline-emerald-400"
            >
              Leaderboard
            </button>
          </div>
        </div>
      </div>

      {/* Single Flat Control Hint Line + Blob Download Button */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <p className="pointer-events-none text-xs md:text-sm text-slate-400 font-mono-num tracking-wide">
          WASD / Arrows Move · Space Dash · Shift AI Sight · Esc Pause
        </p>
        <button
          type="button"
          onClick={handleDownloadZip}
          disabled={downloadStatus === 'loading'}
          className="pointer-events-auto px-3.5 py-2 rounded-lg bg-[#161D27] hover:bg-[#1E2735] border border-slate-700/60 hover:border-emerald-400/60 text-xs md:text-sm text-slate-200 hover:text-emerald-300 font-medium transition-colors whitespace-nowrap cursor-pointer disabled:opacity-60"
        >
          {downloadStatus === 'loading'
            ? 'Preparing ZIP...'
            : downloadStatus === 'done'
              ? 'Downloaded ZIP'
              : downloadStatus === 'error'
                ? 'Download Failed'
                : 'Download Project (.zip)'}
        </button>
      </div>
    </div>
  );
};
