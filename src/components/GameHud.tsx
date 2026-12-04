import React from 'react';
import { HudSnapshot } from '../game/engine';
import { PlayMode } from '../game/types';

interface GameHudProps {
  hud: HudSnapshot;
  level: number;
  threatRating: number;
  tierLabel: string;
  mode: PlayMode;
  timeLimitEnabled: boolean;
  muted: boolean;
  dashBarRef: React.RefObject<HTMLDivElement | null>;
  onToggleAiSight: () => void;
  onToggleMute: () => void;
  onPause: () => void;
  onTouchDir: (x: number, y: number) => void;
  onTouchDash: () => void;
}

export const GameHud: React.FC<GameHudProps> = ({
  hud,
  level,
  threatRating,
  tierLabel,
  mode,
  timeLimitEnabled,
  muted,
  dashBarRef,
  onToggleAiSight,
  onToggleMute,
  onPause,
  onTouchDir,
  onTouchDash,
}) => {
  const timeDisplay = timeLimitEnabled ? Math.ceil(hud.remainingSec) : Math.floor(hud.elapsedSec);
  const lowTime = timeLimitEnabled && hud.remainingSec <= 10;

  return (
    <div className="fixed inset-0 z-20 pointer-events-none flex flex-col justify-between p-2.5 md:p-4">
      {/* Top Perimeter Clusters */}
      <div className="flex flex-wrap sm:flex-nowrap items-start justify-between gap-2">
        {/* Top-Left: Sector, Timer, Vitality Sockets, Threat */}
        <div className="pointer-events-auto flex items-center gap-2.5 sm:gap-4 px-2.5 sm:px-3.5 py-1.5 sm:py-2 rounded-lg bg-[#0D1117]/90 border border-slate-700/45 shadow-md">
          <div>
            <div className="text-[9px] sm:text-[10px] uppercase tracking-wider text-slate-400 font-medium">
              Sector
            </div>
            <div className="font-mono-num text-base sm:text-lg font-bold text-slate-100 leading-tight">
              {level}
            </div>
          </div>

          <div className="h-6 sm:h-7 w-px bg-slate-800" aria-hidden="true" />

          <div>
            <div className="text-[9px] sm:text-[10px] uppercase tracking-wider text-slate-400 font-medium">
              {timeLimitEnabled ? 'Timer' : 'Elapsed'}
            </div>
            <div
              className={`font-mono-num text-base sm:text-lg font-bold leading-tight ${
                lowTime ? 'text-rose-400' : 'text-amber-400'
              }`}
            >
              {timeDisplay}s
            </div>
          </div>

          <div className="h-6 sm:h-7 w-px bg-slate-800" aria-hidden="true" />

          <div>
            <div className="text-[9px] sm:text-[10px] uppercase tracking-wider text-slate-400 font-medium">
              Shields
            </div>
            <div className="flex items-center gap-1 mt-0.5" aria-label={`Shields: ${hud.hp} of ${hud.maxHp}`}>
              {Array.from({ length: hud.maxHp }).map((_, idx) => {
                const filled = idx < hud.hp;
                return (
                  <svg key={idx} viewBox="0 0 24 24" className="w-3.5 h-3.5 sm:w-4 sm:h-4" aria-hidden="true">
                    <path
                      d="M12 2L4 5.5V11.5C4 16.5 7.4 20.8 12 22C16.6 20.8 20 16.5 20 11.5V5.5L12 2Z"
                      fill={filled ? '#10B981' : 'transparent'}
                      stroke={filled ? '#A7F3D0' : '#475569'}
                      strokeWidth="2"
                    />
                  </svg>
                );
              })}
            </div>
          </div>

          <div className="h-7 w-px bg-slate-800 hidden md:block" aria-hidden="true" />

          <div className="hidden md:block">
            <div className="text-[10px] uppercase tracking-wider text-slate-400 font-medium">
              Adaptive Threat
            </div>
            <div className="text-sm font-medium text-slate-200 leading-tight font-mono-num">
              {threatRating.toFixed(1)} <span className="text-slate-500">·</span>{' '}
              <span className="text-slate-300 font-sans text-xs">{tierLabel}</span>
            </div>
          </div>

          {(mode === 'local_multi' || mode === 'online_multi') && (
            <>
              <div className="h-6 sm:h-7 w-px bg-slate-800" aria-hidden="true" />
              <div>
                <div className="text-[9px] sm:text-[10px] uppercase tracking-wider text-sky-400 font-medium">
                  Rival HP
                </div>
                <div className="font-mono-num text-sm font-bold text-sky-300 leading-tight">
                  {hud.p2Hp}
                </div>
              </div>
            </>
          )}
        </div>

        {/* Top-Right: Score & Utility Controls */}
        <div className="pointer-events-auto flex items-center gap-1.5 sm:gap-2 px-2.5 sm:px-3 py-1.5 sm:py-2 rounded-lg bg-[#0D1117]/90 border border-slate-700/45 shadow-md ml-auto">
          <div className="pr-1.5 sm:pr-2 text-right">
            <div className="text-[9px] sm:text-[10px] uppercase tracking-wider text-slate-400 font-medium">
              Score
            </div>
            <div
              data-testid="hud-score"
              className="font-mono-num text-base sm:text-lg font-bold text-slate-100 leading-tight"
            >
              {Math.round(hud.score)}
            </div>
          </div>

          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleAiSight();
            }}
            aria-label="Toggle AI Sight"
            title="AI Sight [Shift]"
            className={`px-2 sm:px-2.5 py-1.5 rounded-md border text-[11px] sm:text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
              hud.aiSight
                ? 'bg-amber-500/20 border-amber-400/60 text-amber-200'
                : 'bg-[#161D27] border-slate-700/60 text-slate-300 hover:text-white'
            }`}
          >
            AI Sight
          </button>

          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleMute();
            }}
            aria-label={muted ? 'Unmute Sound' : 'Mute Sound'}
            title="Sound [M]"
            className="p-1.5 sm:p-2 rounded-md bg-[#161D27] border border-slate-700/60 text-slate-300 hover:text-white transition-colors cursor-pointer"
          >
            <svg viewBox="0 0 24 24" className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="2">
              {muted ? (
                <path d="M11 5L6 9H2v6h4l5 4V5zM23 9l-6 6M17 9l6 6" />
              ) : (
                <path d="M11 5L6 9H2v6h4l5 4V5zM15.54 8.46a5 5 0 0 1 0 7.07M19.07 4.93a10 10 0 0 1 0 14.14" />
              )}
            </svg>
          </button>

          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onPause();
            }}
            aria-label="Pause Game"
            title="Pause [Esc]"
            className="p-1.5 sm:p-2 rounded-md bg-[#161D27] border border-slate-700/60 text-slate-300 hover:text-white transition-colors cursor-pointer"
          >
            <svg viewBox="0 0 24 24" className="w-4 h-4" fill="currentColor">
              <rect x="6" y="5" width="4" height="14" rx="1" />
              <rect x="14" y="5" width="4" height="14" rx="1" />
            </svg>
          </button>
        </div>
      </div>

      {/* Bottom Perimeter: Dash Gauge + Mobile Controls */}
      <div className="flex flex-col-reverse md:flex-row md:items-end justify-between gap-2.5">
        <div className="pointer-events-auto flex items-center justify-between md:justify-start gap-3 px-3 py-1.5 rounded-lg bg-[#0D1117]/90 border border-slate-700/45 w-full md:w-auto">
          <div className="flex items-center gap-2.5">
            <span className="text-[11px] font-medium text-slate-300 whitespace-nowrap">
              Dash [Space]
            </span>
            <div className="w-20 sm:w-24 h-2 rounded-full bg-slate-800 overflow-hidden">
              <div
                ref={dashBarRef}
                className="h-full bg-emerald-400 origin-left"
                style={{ transform: `scaleX(${hud.dashReadyRatio})` }}
              />
            </div>
          </div>
          <span className="text-xs text-slate-400 font-mono-num whitespace-nowrap">
            Shards {hud.shardsCollected}/{hud.totalShards}
          </span>
        </div>

        {hud.warningText && (
          <div className="self-center md:self-auto px-3 py-1.5 rounded-md bg-rose-950/90 border border-rose-500/50 text-xs font-semibold text-rose-200">
            {hud.warningText}
          </div>
        )}

        {/* Touch D-Pad for narrow / mobile screens */}
        <div className="md:hidden pointer-events-auto flex items-center justify-between gap-2 w-full">
          <div className="grid grid-cols-3 gap-1 w-28">
            <div />
            <button
              type="button"
              aria-label="Move Up"
              onPointerDown={() => onTouchDir(0, -1)}
              onPointerUp={() => onTouchDir(0, 0)}
              onPointerLeave={() => onTouchDir(0, 0)}
              className="h-9 rounded bg-slate-800/90 border border-slate-600 text-slate-100 text-xs font-bold"
            >
              ↑
            </button>
            <div />
            <button
              type="button"
              aria-label="Move Left"
              onPointerDown={() => onTouchDir(-1, 0)}
              onPointerUp={() => onTouchDir(0, 0)}
              onPointerLeave={() => onTouchDir(0, 0)}
              className="h-9 rounded bg-slate-800/90 border border-slate-600 text-slate-100 text-xs font-bold"
            >
              ←
            </button>
            <button
              type="button"
              aria-label="Move Down"
              onPointerDown={() => onTouchDir(0, 1)}
              onPointerUp={() => onTouchDir(0, 0)}
              onPointerLeave={() => onTouchDir(0, 0)}
              className="h-9 rounded bg-slate-800/90 border border-slate-600 text-slate-100 text-xs font-bold"
            >
              ↓
            </button>
            <button
              type="button"
              aria-label="Move Right"
              onPointerDown={() => onTouchDir(1, 0)}
              onPointerUp={() => onTouchDir(0, 0)}
              onPointerLeave={() => onTouchDir(0, 0)}
              className="h-9 rounded bg-slate-800/90 border border-slate-600 text-slate-100 text-xs font-bold"
            >
              →
            </button>
          </div>
          <button
            type="button"
            onClick={onTouchDash}
            className="px-4 py-3 rounded-lg bg-emerald-500 text-slate-950 font-bold text-xs"
          >
            Dash
          </button>
        </div>
      </div>
    </div>
  );
};
