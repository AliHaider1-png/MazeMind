import React, { useEffect, useState } from 'react';
import { LeaderboardEntry } from '../game/types';

interface LeaderboardModalProps {
  open: boolean;
  onClose: () => void;
}

export const LeaderboardModal: React.FC<LeaderboardModalProps> = ({ open, onClose }) => {
  const [filter, setFilter] = useState<'all' | 'adaptive' | 'custom' | 'multiplayer'>('all');
  const [entries, setEntries] = useState<LeaderboardEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setLoading(true);
    setError(null);

    fetch(`/api/leaderboard?mode=${filter}`)
      .then((r) => {
        if (!r.ok) throw new Error('Failed to load leaderboard');
        return r.json();
      })
      .then((data) => {
        if (!cancelled) {
          setEntries(Array.isArray(data.entries) ? data.entries : []);
          setLoading(false);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Unable to fetch leaderboard.');
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [open, filter]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/78 p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="leaderboard-heading"
        className="w-full max-w-2xl rounded-xl bg-[#121821] border border-slate-700/70 p-6 shadow-2xl max-h-[88vh] flex flex-col"
      >
        <div className="flex items-center justify-between">
          <h2 id="leaderboard-heading" className="font-display text-2xl font-bold text-slate-50">
            Online Leaderboard
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Leaderboard"
            className="p-1.5 rounded-md text-slate-400 hover:text-slate-100 hover:bg-slate-800 cursor-pointer"
          >
            ✕
          </button>
        </div>

        <div className="mt-4 flex items-center gap-1 p-1 rounded-lg bg-[#0D1117] border border-slate-800 w-fit">
          {(['all', 'adaptive', 'custom', 'multiplayer'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setFilter(tab)}
              className={`px-3 py-1.5 rounded-md text-xs font-medium capitalize transition-colors cursor-pointer ${
                filter === tab
                  ? 'bg-[#1D2633] text-slate-100'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {tab}
            </button>
          ))}
        </div>

        <div className="mt-4 flex-1 overflow-y-auto">
          {loading ? (
            <div className="py-12 text-center text-sm text-slate-400">Loading rankings...</div>
          ) : error ? (
            <div className="py-12 text-center text-sm text-rose-400">{error}</div>
          ) : entries.length === 0 ? (
            <div className="py-12 text-center text-sm text-slate-400">
              No runs recorded in this category yet.
            </div>
          ) : (
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-800 text-xs text-slate-400">
                  <th className="py-2 pr-3 font-medium">Rank</th>
                  <th className="py-2 px-3 font-medium">Explorer</th>
                  <th className="py-2 px-3 font-medium">Mode</th>
                  <th className="py-2 px-3 font-medium text-right">Sector</th>
                  <th className="py-2 px-3 font-medium text-right">Threat</th>
                  <th className="py-2 pl-3 font-medium text-right">Score</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70 text-sm">
                {entries.map((entry, idx) => (
                  <tr key={entry.id} className="hover:bg-slate-800/30">
                    <td className="py-2.5 pr-3 font-mono-num text-slate-400">#{idx + 1}</td>
                    <td className="py-2.5 px-3 font-medium text-slate-100">{entry.playerName}</td>
                    <td className="py-2.5 px-3 text-xs text-slate-400 capitalize">{entry.mode}</td>
                    <td className="py-2.5 px-3 font-mono-num text-right text-slate-300">
                      {entry.levelReached}
                    </td>
                    <td className="py-2.5 px-3 font-mono-num text-right text-amber-300">
                      {entry.threatRating.toFixed(1)}
                    </td>
                    <td className="py-2.5 pl-3 font-mono-num text-right font-bold text-emerald-400">
                      {entry.score}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
};
