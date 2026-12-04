import React, { useState } from 'react';
import { AdaptiveRunRecord, GamePhase, LevelParams, PlayMode } from '../game/types';

interface GameModalsProps {
  phase: GamePhase;
  mode: PlayMode;
  level: number;
  score: number;
  clearTimeSec: number;
  hitsTaken: number;
  failReason: 'caught' | 'timeout' | null;
  winnerMessage: string | null;
  lastRecord: AdaptiveRunRecord | null;
  nextParams: LevelParams | null;
  onResume: () => void;
  onNextLevel: () => void;
  onRestart: () => void;
  onReturnTitle: () => void;
}

export const GameModals: React.FC<GameModalsProps> = ({
  phase,
  mode,
  level,
  score,
  clearTimeSec,
  hitsTaken,
  failReason,
  winnerMessage,
  lastRecord,
  nextParams,
  onResume,
  onNextLevel,
  onRestart,
  onReturnTitle,
}) => {
  const [playerName, setPlayerName] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitState, setSubmitState] = useState<'idle' | 'saved' | 'error'>('idle');
  const [submitError, setSubmitError] = useState('');

  if (phase === 'title' || phase === 'playing') return null;

  const handleSaveScore = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = playerName.trim();
    if (!trimmed) {
      setSubmitState('error');
      setSubmitError('Enter a name to save your score.');
      return;
    }

    setSubmitting(true);
    setSubmitError('');
    try {
      const res = await fetch('/api/leaderboard', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          playerName: trimmed,
          score,
          levelReached: level,
          threatRating: lastRecord?.threatAfter ?? 2.5,
          clearTimeSec,
          mode: mode === 'custom' ? 'custom' : mode === 'adaptive' ? 'adaptive' : 'multiplayer',
        }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || 'Could not save score.');
      }
      setSubmitState('saved');
    } catch (err) {
      setSubmitState('error');
      setSubmitError(err instanceof Error ? err.message : 'Save failed.');
    } finally {
      setSubmitting(false);
    }
  };

  if (phase === 'paused') {
    return (
      <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/75 p-4">
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="pause-heading"
          className="w-full max-w-sm rounded-xl bg-[#121821] border border-slate-700/70 p-6 shadow-2xl"
        >
          <h2 id="pause-heading" className="font-display text-2xl font-bold text-slate-50">
            Labyrinth Paused
          </h2>
          <p className="mt-1 text-sm text-slate-400">
            Sector {level} · Score <span className="font-mono-num text-slate-200">{score}</span>
          </p>

          <div className="mt-6 flex flex-col gap-2.5">
            <button
              type="button"
              onClick={onResume}
              className="w-full px-5 py-2.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-sm transition-colors cursor-pointer"
            >
              Resume
            </button>
            <button
              type="button"
              onClick={onRestart}
              className="w-full px-5 py-2.5 rounded-lg bg-[#1A222E] hover:bg-[#232E3E] border border-slate-700 text-slate-200 font-medium text-sm transition-colors cursor-pointer"
            >
              Restart Sector
            </button>
            <button
              type="button"
              onClick={onReturnTitle}
              className="w-full px-5 py-2.5 rounded-lg bg-transparent hover:bg-slate-800/60 text-slate-400 hover:text-slate-200 font-medium text-sm transition-colors cursor-pointer"
            >
              Return to Title
            </button>
          </div>
        </div>
      </div>
    );
  }

  const isVictory = phase === 'victory';

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/78 p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="outcome-heading"
        className="w-full max-w-md rounded-xl bg-[#121821] border border-slate-700/70 p-6 shadow-2xl"
      >
        <h2
          id="outcome-heading"
          className={`font-display text-2xl font-bold ${
            isVictory ? 'text-amber-300' : 'text-rose-400'
          }`}
        >
          {isVictory
            ? winnerMessage || `Sector ${level} Cleared`
            : failReason === 'timeout'
              ? 'Time Expired'
              : 'Caught by the Labyrinth'}
        </h2>

        {/* Key Run Metrics */}
        <div className="mt-4 grid grid-cols-3 gap-3 py-3 border-y border-slate-800">
          <div>
            <div className="text-xs text-slate-400">Time</div>
            <div className="font-mono-num text-lg font-bold text-slate-100">
              {clearTimeSec.toFixed(1)}s
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-400">Score</div>
            <div className="font-mono-num text-lg font-bold text-emerald-400">
              {Math.round(score)}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-400">Hits Taken</div>
            <div className="font-mono-num text-lg font-bold text-slate-100">{hitsTaken}</div>
          </div>
        </div>

        {/* Adaptive Difficulty Breakdown */}
        {mode === 'adaptive' && lastRecord && nextParams && (
          <div className="mt-4 rounded-lg bg-[#0D1117] border border-slate-800 p-3.5">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>Adaptive AI Calibration</span>
              <span className="font-mono-num text-slate-200">
                Threat {lastRecord.threatBefore.toFixed(1)} → {lastRecord.threatAfter.toFixed(1)}
              </span>
            </div>
            <p className="mt-1.5 text-xs text-slate-300 leading-relaxed">
              {lastRecord.deltaReason}
            </p>
            <div className="mt-2.5 pt-2 border-t border-slate-800/80 text-xs text-slate-400 font-mono-num">
              Next: {nextParams.cols}×{nextParams.rows} · {nextParams.enemies.length}{' '}
              {nextParams.enemies.length === 1 ? 'Hunter' : 'Hunters'} ·{' '}
              {Math.round(nextParams.enemySpeedRatio * 100)}% Speed · {nextParams.timeLimitSec}s
            </div>
          </div>
        )}

        {/* Score Submission on Game Over or Custom/Multi Victory */}
        {(!isVictory || mode !== 'adaptive') && (
          <form onSubmit={handleSaveScore} className="mt-4">
            <label htmlFor="lb-name" className="block text-xs text-slate-400 mb-1.5">
              Record Run to Online Leaderboard
            </label>
            <div className="flex gap-2">
              <input
                id="lb-name"
                type="text"
                maxLength={24}
                value={playerName}
                onChange={(e) => setPlayerName(e.target.value)}
                placeholder="Explorer name"
                disabled={submitState === 'saved'}
                className="flex-1 px-3 py-2 rounded-lg bg-[#0D1117] border border-slate-700 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-emerald-400"
              />
              <button
                type="submit"
                disabled={submitting || submitState === 'saved'}
                className="px-4 py-2 rounded-lg bg-[#1A222E] hover:bg-[#232E3E] border border-slate-700 text-slate-100 text-xs font-semibold whitespace-nowrap cursor-pointer disabled:opacity-60"
              >
                {submitState === 'saved' ? 'Saved' : submitting ? 'Saving...' : 'Save Score'}
              </button>
            </div>
            {submitState === 'error' && (
              <p className="mt-1.5 text-xs text-rose-400">{submitError}</p>
            )}
          </form>
        )}

        <div className="mt-5 flex flex-col sm:flex-row gap-2.5">
          {isVictory && mode === 'adaptive' ? (
            <button
              type="button"
              data-start="true"
              onClick={onNextLevel}
              className="flex-1 px-5 py-2.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-sm transition-colors cursor-pointer"
            >
              Next Sector
            </button>
          ) : (
            <button
              type="button"
              data-start="true"
              onClick={onRestart}
              className="flex-1 px-5 py-2.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-sm transition-colors cursor-pointer"
            >
              Play Again
            </button>
          )}

          <button
            type="button"
            onClick={onReturnTitle}
            className="px-5 py-2.5 rounded-lg bg-[#1A222E] hover:bg-[#232E3E] border border-slate-700 text-slate-200 font-medium text-sm transition-colors cursor-pointer"
          >
            Title
          </button>
        </div>
      </div>
    </div>
  );
};
