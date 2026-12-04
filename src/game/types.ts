export type MazeAlgorithm = 'backtracker' | 'prim' | 'braided';

export type EnemyArchetype = 'stalker' | 'interceptor' | 'warden';

export type HazardType = 'spike' | 'slow_pad';

export type GamePhase = 'title' | 'playing' | 'paused' | 'victory' | 'gameover';

export type PlayMode = 'adaptive' | 'custom' | 'local_multi' | 'online_multi';

export interface GridPos {
  x: number;
  y: number;
}

export interface HazardNode {
  id: string;
  x: number;
  y: number;
  type: HazardType;
  phaseOffset: number;
  period: number;
}

export interface ShardNode {
  id: string;
  x: number;
  y: number;
  collected: boolean;
}

export interface EnemySpawn {
  x: number;
  y: number;
  archetype: EnemyArchetype;
}

export interface MazeData {
  width: number;
  height: number;
  grid: number[][]; // 1 = wall, 0 = walkable floor
  start: GridPos;
  start2: GridPos;
  exit: GridPos;
  enemySpawns: EnemySpawn[];
  hazards: HazardNode[];
  shards: ShardNode[];
  optimalPathLength: number;
  seed: string;
  algorithm: MazeAlgorithm;
}

export interface AdaptiveRunRecord {
  level: number;
  clearTimeSec: number;
  parTimeSec: number;
  hitsTaken: number;
  outcome: 'clear' | 'fail';
  threatBefore: number;
  threatAfter: number;
  deltaReason: string;
}

export interface AdaptiveProfile {
  threatRating: number; // 1.0 .. 10.0
  level: number;
  consecutiveFastClears: number;
  recentFailures: number;
  totalClears: number;
  history: AdaptiveRunRecord[];
}

export interface LevelParams {
  cols: number;
  rows: number;
  algorithm: MazeAlgorithm;
  braidFactor: number;
  enemies: EnemyArchetype[];
  enemySpeedRatio: number;
  hazardCount: number;
  shardCount: number;
  timeLimitSec: number;
  parTimeSec: number;
  tierLabel: string;
}

export interface CustomMazeConfig {
  seed: string;
  cols: number;
  rows: number;
  algorithm: MazeAlgorithm;
  braidFactor: number;
  enemyCount: number;
  archetypes: EnemyArchetype[];
  hazardDensity: 'low' | 'medium' | 'high';
  timeLimitEnabled: boolean;
  timeLimitSec: number;
  showAiPaths: boolean;
}

export interface LeaderboardEntry {
  id: string;
  playerName: string;
  score: number;
  levelReached: number;
  threatRating: number;
  clearTimeSec: number;
  mode: 'adaptive' | 'custom' | 'multiplayer';
  createdAt: string;
}
