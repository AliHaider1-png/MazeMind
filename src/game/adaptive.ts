import { AdaptiveProfile, AdaptiveRunRecord, EnemyArchetype, LevelParams, MazeAlgorithm } from './types';

export function createInitialAdaptiveProfile(): AdaptiveProfile {
  return {
    threatRating: 2.5,
    level: 1,
    consecutiveFastClears: 0,
    recentFailures: 0,
    totalClears: 0,
    history: [],
  };
}

export function getTierLabel(threatRating: number): string {
  if (threatRating < 2.2) return 'Forgiving';
  if (threatRating < 4.0) return 'Balanced';
  if (threatRating < 6.2) return 'Pressured';
  if (threatRating < 8.2) return 'Relentless';
  return 'Apex Labyrinth';
}

export function getLevelParams(profile: AdaptiveProfile): LevelParams {
  const t = Math.max(1.0, Math.min(10.0, profile.threatRating));
  const norm = (t - 1.0) / 9.0; // 0.0 .. 1.0

  // Grid scales from 13x11 up to 27x21 (always odd)
  const rawCols = Math.round(13 + norm * 14);
  const rawRows = Math.round(11 + norm * 10);
  const cols = rawCols % 2 === 0 ? rawCols + 1 : rawCols;
  const rows = rawRows % 2 === 0 ? rawRows + 1 : rawRows;

  // Algorithm shifts based on threat & level parity
  let algorithm: MazeAlgorithm = 'braided';
  if (t >= 6.5) {
    algorithm = profile.level % 2 === 0 ? 'prim' : 'backtracker';
  } else if (t >= 3.5) {
    algorithm = profile.level % 3 === 0 ? 'prim' : 'braided';
  }

  // Lower braid factor at high threat creates tighter dead-end traps
  const braidFactor = Number((0.46 - norm * 0.28).toFixed(2));

  // Enemy roster unlocks dynamically with threatRating
  const enemies: EnemyArchetype[] = ['stalker'];
  if (t >= 2.8) enemies.push('interceptor');
  if (t >= 4.8) enemies.push('warden');
  if (t >= 7.2) enemies.push('stalker');
  if (t >= 9.0) enemies.push('interceptor');

  // Enemy speed scales cleanly from 0.72x to 1.12x player base speed
  const enemySpeedRatio = Number((0.72 + norm * 0.4).toFixed(2));

  // Hazards and shards
  const hazardCount = Math.round(2 + norm * 12);
  const shardCount = Math.round(3 + norm * 4);

  // Par & timer scale with grid size, compressed by threat
  const areaFactor = (cols * rows) / (13 * 11);
  const parTimeSec = Math.round(22 * Math.sqrt(areaFactor) * (1.1 - norm * 0.22));
  const timeLimitSec = Math.round(parTimeSec * (1.95 - norm * 0.45));

  return {
    cols,
    rows,
    algorithm,
    braidFactor,
    enemies,
    enemySpeedRatio,
    hazardCount,
    shardCount,
    timeLimitSec: Math.max(25, timeLimitSec),
    parTimeSec: Math.max(12, parTimeSec),
    tierLabel: getTierLabel(t),
  };
}

export interface RunOutcomeInput {
  clearTimeSec: number;
  parTimeSec: number;
  hitsTaken: number;
  outcome: 'clear' | 'fail';
}

export function adaptDifficulty(
  profile: AdaptiveProfile,
  input: RunOutcomeInput
): { nextProfile: AdaptiveProfile; record: AdaptiveRunRecord } {
  const before = profile.threatRating;
  let delta = 0;
  let consecutiveFastClears = profile.consecutiveFastClears;
  let recentFailures = profile.recentFailures;
  let totalClears = profile.totalClears;
  let nextLevel = profile.level;
  let deltaReason = '';

  const timeRatio = input.parTimeSec > 0 ? input.clearTimeSec / input.parTimeSec : 1;

  if (input.outcome === 'clear') {
    totalClears += 1;
    recentFailures = 0;
    nextLevel += 1;

    if (timeRatio <= 0.65 && input.hitsTaken === 0) {
      consecutiveFastClears += 1;
      delta = 0.9 + Math.min(0.45, consecutiveFastClears * 0.15);
      const pctFast = Math.round((1 - timeRatio) * 100);
      deltaReason = `Mastery clear (${pctFast}% under par, 0 hits) — Threat surged +${delta.toFixed(2)}`;
    } else if (timeRatio <= 0.95) {
      consecutiveFastClears += timeRatio <= 0.8 ? 1 : 0;
      delta = input.hitsTaken === 0 ? 0.55 : 0.3;
      deltaReason =
        input.hitsTaken === 0
          ? `Clean clear under par — Threat raised +${delta.toFixed(2)}`
          : `Steady clear (${input.hitsTaken} hit${input.hitsTaken > 1 ? 's' : ''}) — Threat nudged +${delta.toFixed(2)}`;
    } else if (timeRatio <= 1.25 && input.hitsTaken <= 1) {
      consecutiveFastClears = 0;
      delta = 0.1;
      deltaReason = 'Balanced pace — Difficulty held steady';
    } else {
      consecutiveFastClears = 0;
      delta = -0.35;
      deltaReason = `High pressure clear (${input.hitsTaken} hits) — Threat eased ${delta.toFixed(2)}`;
    }
  } else {
    consecutiveFastClears = 0;
    recentFailures += 1;
    delta = -(0.65 + Math.min(0.6, (recentFailures - 1) * 0.25));
    deltaReason = `Sector failure — Threat lowered ${delta.toFixed(2)} (slower hunters, more time)`;
  }

  const threatAfter = Number(Math.max(1.0, Math.min(10.0, before + delta)).toFixed(2));

  const record: AdaptiveRunRecord = {
    level: profile.level,
    clearTimeSec: Number(input.clearTimeSec.toFixed(1)),
    parTimeSec: input.parTimeSec,
    hitsTaken: input.hitsTaken,
    outcome: input.outcome,
    threatBefore: before,
    threatAfter,
    deltaReason,
  };

  const nextProfile: AdaptiveProfile = {
    threatRating: threatAfter,
    level: nextLevel,
    consecutiveFastClears,
    recentFailures,
    totalClears,
    history: [...profile.history.slice(-9), record],
  };

  return { nextProfile, record };
}

export function calculateLevelScore(params: {
  level: number;
  clearTimeSec: number;
  timeLimitSec: number;
  hitsTaken: number;
  shardsCollected: number;
  threatRating: number;
}): number {
  const base = 400 + params.level * 150;
  const remainingSec = Math.max(0, params.timeLimitSec - params.clearTimeSec);
  const timeBonus = Math.round(remainingSec * 12);
  const shardBonus = params.shardsCollected * 150;
  const flawlessBonus = params.hitsTaken === 0 ? 250 : 0;
  const threatMultiplier = 1 + (params.threatRating - 1) * 0.12;
  return Math.round((base + timeBonus + shardBonus + flawlessBonus) * threatMultiplier);
}
