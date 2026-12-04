import React, { useState } from 'react';
import { randomSeedString } from '../game/rng';
import { CustomMazeConfig, EnemyArchetype, MazeAlgorithm } from '../game/types';

interface CustomMazeModalProps {
  open: boolean;
  onClose: () => void;
  onLaunch: (config: CustomMazeConfig) => void;
}

const GRID_PRESETS = [
  { label: 'Compact (13×11)', cols: 13, rows: 11 },
  { label: 'Standard (17×13)', cols: 17, rows: 13 },
  { label: 'Large (21×15)', cols: 21, rows: 15 },
  { label: 'Colossal (27×19)', cols: 27, rows: 19 },
];

export const CustomMazeModal: React.FC<CustomMazeModalProps> = ({ open, onClose, onLaunch }) => {
  const [seed, setSeed] = useState(() => randomSeedString());
  const [presetIdx, setPresetIdx] = useState(1);
  const [algorithm, setAlgorithm] = useState<MazeAlgorithm>('braided');
  const [enemyCount, setEnemyCount] = useState(2);
  const [archetypes, setArchetypes] = useState<EnemyArchetype[]>(['stalker', 'interceptor']);
  const [hazardDensity, setHazardDensity] = useState<'low' | 'medium' | 'high'>('medium');
  const [timeLimitEnabled, setTimeLimitEnabled] = useState(true);
  const [showAiPaths, setShowAiPaths] = useState(true);

  if (!open) return null;

  const toggleArchetype = (arch: EnemyArchetype) => {
    setArchetypes((prev) => {
      if (prev.includes(arch)) {
        return prev.length > 1 ? prev.filter((a) => a !== arch) : prev;
      }
      return [...prev, arch];
    });
  };

  const handleLaunch = (e: React.FormEvent) => {
    e.preventDefault();
    const preset = GRID_PRESETS[presetIdx];
    const cleanSeed = seed.trim() || randomSeedString();
    const chosen: EnemyArchetype[] = [];
    for (let i = 0; i < enemyCount; i++) {
      chosen.push(archetypes[i % archetypes.length]);
    }
    onLaunch({
      seed: cleanSeed,
      cols: preset.cols,
      rows: preset.rows,
      algorithm,
      braidFactor: algorithm === 'braided' ? 0.45 : algorithm === 'prim' ? 0.25 : 0.15,
      enemyCount,
      archetypes: chosen,
      hazardDensity,
      timeLimitEnabled,
      timeLimitSec: presetIdx * 18 + 45,
      showAiPaths,
    });
  };

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/78 p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="custom-maze-heading"
        className="w-full max-w-lg rounded-xl bg-[#121821] border border-slate-700/70 p-6 shadow-2xl max-h-[90vh] overflow-y-auto"
      >
        <div className="flex items-center justify-between">
          <h2 id="custom-maze-heading" className="font-display text-2xl font-bold text-slate-50">
            Custom Maze Lab
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Custom Maze Lab"
            className="p-1.5 rounded-md text-slate-400 hover:text-slate-100 hover:bg-slate-800 cursor-pointer"
          >
            ✕
          </button>
        </div>

        <form onSubmit={handleLaunch} className="mt-5 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="custom-seed" className="block text-xs text-slate-400 mb-1.5">
                Labyrinth Seed
              </label>
              <div className="flex gap-1.5">
                <input
                  id="custom-seed"
                  type="text"
                  value={seed}
                  onChange={(e) => setSeed(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-[#0D1117] border border-slate-700 text-sm text-slate-100 font-mono-num"
                />
                <button
                  type="button"
                  onClick={() => setSeed(randomSeedString())}
                  className="px-3 py-2 rounded-lg bg-[#1A222E] border border-slate-700 text-xs text-slate-200 hover:bg-slate-800 cursor-pointer"
                >
                  Roll
                </button>
              </div>
            </div>

            <div>
              <label htmlFor="custom-size" className="block text-xs text-slate-400 mb-1.5">
                Grid Dimensions
              </label>
              <select
                id="custom-size"
                value={presetIdx}
                onChange={(e) => setPresetIdx(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-lg bg-[#0D1117] border border-slate-700 text-sm text-slate-100"
              >
                {GRID_PRESETS.map((p, i) => (
                  <option key={p.label} value={i}>
                    {p.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="custom-algo" className="block text-xs text-slate-400 mb-1.5">
                Generator Algorithm
              </label>
              <select
                id="custom-algo"
                value={algorithm}
                onChange={(e) => setAlgorithm(e.target.value as MazeAlgorithm)}
                className="w-full px-3 py-2 rounded-lg bg-[#0D1117] border border-slate-700 text-sm text-slate-100"
              >
                <option value="braided">Braided Tactical Loops</option>
                <option value="backtracker">Recursive Backtracker</option>
                <option value="prim">Randomized Prim&apos;s</option>
              </select>
            </div>

            <div>
              <label htmlFor="custom-enemies" className="block text-xs text-slate-400 mb-1.5">
                AI Hunters ({enemyCount})
              </label>
              <input
                id="custom-enemies"
                type="range"
                min={1}
                max={4}
                value={enemyCount}
                onChange={(e) => setEnemyCount(Number(e.target.value))}
                className="w-full accent-emerald-500 mt-2"
              />
            </div>
          </div>

          <div>
            <div className="text-xs text-slate-400 mb-1.5">Hunter Archetypes</div>
            <div className="grid grid-cols-3 gap-2">
              {(['stalker', 'interceptor', 'warden'] as const).map((arch) => {
                const active = archetypes.includes(arch);
                return (
                  <button
                    key={arch}
                    type="button"
                    onClick={() => toggleArchetype(arch)}
                    className={`px-3 py-2 rounded-lg border text-xs font-medium capitalize transition-colors cursor-pointer ${
                      active
                        ? 'bg-emerald-500/20 border-emerald-400/60 text-emerald-200'
                        : 'bg-[#0D1117] border-slate-700 text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {arch}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2">
            {(['low', 'medium', 'high'] as const).map((density) => (
              <button
                key={density}
                type="button"
                onClick={() => setHazardDensity(density)}
                className={`px-3 py-2 rounded-lg border text-xs font-medium capitalize cursor-pointer ${
                  hazardDensity === density
                    ? 'bg-amber-500/20 border-amber-400/60 text-amber-200'
                    : 'bg-[#0D1117] border-slate-700 text-slate-400 hover:text-slate-200'
                }`}
              >
                {density} Hazards
              </button>
            ))}
          </div>

          <div className="flex flex-wrap gap-5 pt-1">
            <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={timeLimitEnabled}
                onChange={(e) => setTimeLimitEnabled(e.target.checked)}
                className="accent-emerald-500"
              />
              Enable Countdown Timer
            </label>
            <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={showAiPaths}
                onChange={(e) => setShowAiPaths(e.target.checked)}
                className="accent-emerald-500"
              />
              Show A* Pathfinding Sight
            </label>
          </div>

          <div className="pt-2 flex gap-2.5">
            <button
              type="submit"
              className="flex-1 px-5 py-2.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-sm transition-colors cursor-pointer"
            >
              Launch Custom Maze
            </button>
            <button
              type="button"
              onClick={onClose}
              className="px-5 py-2.5 rounded-lg bg-[#1A222E] hover:bg-[#232E3E] border border-slate-700 text-slate-200 text-sm font-medium cursor-pointer"
            >
              Cancel
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
