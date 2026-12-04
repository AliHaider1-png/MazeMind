import test from 'node:test';
import assert from 'node:assert/strict';
import {
  adaptDifficulty,
  calculateLevelScore,
  createInitialAdaptiveProfile,
  getLevelParams,
} from './adaptive';
import { generateMaze } from './maze';
import {
  astarPath,
  bfsDistanceField,
  bfsPath,
  computeInterceptTarget,
  findWardenPatrolTarget,
  posKey,
} from './pathfinding';

test('generateMaze produces deterministic, solvable mazes with safe spawns', () => {
  const opts = {
    cols: 16, // even should normalize to odd 17
    rows: 12, // even should normalize to odd 13
    seed: 'LAB-42',
    algorithm: 'braided' as const,
    enemies: ['stalker', 'interceptor'] as const,
    hazardCount: 4,
    shardCount: 3,
  };

  const mazeA = generateMaze({ ...opts, enemies: [...opts.enemies] });
  const mazeB = generateMaze({ ...opts, enemies: [...opts.enemies] });

  assert.equal(mazeA.width, 17);
  assert.equal(mazeA.height, 13);
  assert.deepEqual(mazeA.grid, mazeB.grid);
  assert.deepEqual(mazeA.exit, mazeB.exit);

  // Start, start2, and exit must be walkable
  assert.equal(mazeA.grid[mazeA.start.y][mazeA.start.x], 0);
  assert.equal(mazeA.grid[mazeA.start2.y][mazeA.start2.x], 0);
  assert.equal(mazeA.grid[mazeA.exit.y][mazeA.exit.x], 0);

  // Exit must be reachable from start
  const path = bfsPath(mazeA.grid, mazeA.start, mazeA.exit);
  assert.ok(path.length > 5);
  assert.equal(path[path.length - 1].x, mazeA.exit.x);
  assert.equal(path[path.length - 1].y, mazeA.exit.y);

  // Enemies must not spawn close to the player
  const dist = bfsDistanceField(mazeA.grid, [mazeA.start]);
  for (const enemy of mazeA.enemySpawns) {
    assert.ok(dist[enemy.y][enemy.x] >= 5, `Enemy spawned too close at dist=${dist[enemy.y][enemy.x]}`);
  }
});

test('generateMaze supports Prim and Recursive Backtracker algorithms', () => {
  const primMaze = generateMaze({
    cols: 15,
    rows: 11,
    seed: 'PRIM-99',
    algorithm: 'prim',
    enemies: ['stalker'],
    hazardCount: 2,
    shardCount: 2,
  });
  const btMaze = generateMaze({
    cols: 15,
    rows: 11,
    seed: 'BT-99',
    algorithm: 'backtracker',
    enemies: ['warden'],
    hazardCount: 2,
    shardCount: 2,
  });

  assert.ok(bfsPath(primMaze.grid, primMaze.start, primMaze.exit).length > 4);
  assert.ok(bfsPath(btMaze.grid, btMaze.start, btMaze.exit).length > 4);
});

test('astarPath matches BFS shortest length and respects penaltyMap avoidance', () => {
  // Open 5x5 corridor with a center pillar
  const grid = [
    [1, 1, 1, 1, 1, 1, 1],
    [1, 0, 0, 0, 0, 0, 1],
    [1, 0, 1, 1, 1, 0, 1],
    [1, 0, 0, 0, 0, 0, 1],
    [1, 1, 1, 1, 1, 1, 1],
  ];

  const start = { x: 1, y: 1 };
  const goal = { x: 5, y: 3 };
  const bfs = bfsPath(grid, start, goal);
  const astar = astarPath(grid, start, goal);

  assert.equal(astar.path.length, bfs.length);
  assert.ok(astar.explored.length > 0);

  // Penalize the top corridor (2,1) so A* routes via bottom corridor (1,2)
  const penaltyMap = new Map<string, number>([[posKey(2, 1), 20]]);
  const flanked = astarPath(grid, start, goal, { penaltyMap });
  assert.ok(flanked.path.some((p) => p.x === 1 && p.y === 2));
});

test('computeInterceptTarget projects ahead and findWardenPatrolTarget guards mid-route', () => {
  const maze = generateMaze({
    cols: 15,
    rows: 11,
    seed: 'AI-POLICY',
    algorithm: 'braided',
    enemies: ['stalker', 'interceptor', 'warden'],
    hazardCount: 0,
    shardCount: 0,
  });

  const target = computeInterceptTarget(maze.grid, maze.start, { x: 1, y: 0 }, { x: 13, y: 9 }, 4);
  assert.equal(maze.grid[target.y][target.x], 0);

  const patrol = findWardenPatrolTarget(maze.grid, maze.start, maze.exit, { x: 13, y: 9 });
  assert.equal(maze.grid[patrol.y][patrol.x], 0);
});

test('adaptive difficulty raises threat on fast flawless clears and lowers on failures', () => {
  const initial = createInitialAdaptiveProfile();
  const paramsInitial = getLevelParams(initial);

  // Fast flawless clear
  const { nextProfile: boosted } = adaptDifficulty(initial, {
    clearTimeSec: Math.round(paramsInitial.parTimeSec * 0.5),
    parTimeSec: paramsInitial.parTimeSec,
    hitsTaken: 0,
    outcome: 'clear',
  });
  assert.ok(boosted.threatRating > initial.threatRating);
  assert.equal(boosted.level, 2);

  // Second fast clear should scale up arena or enemies
  const paramsBoosted = getLevelParams(boosted);
  assert.ok(
    paramsBoosted.cols >= paramsInitial.cols &&
      paramsBoosted.enemySpeedRatio > paramsInitial.enemySpeedRatio
  );

  // Failure should lower threat and ease parameters
  const { nextProfile: eased } = adaptDifficulty(boosted, {
    clearTimeSec: 40,
    parTimeSec: paramsBoosted.parTimeSec,
    hitsTaken: 3,
    outcome: 'fail',
  });
  assert.ok(eased.threatRating < boosted.threatRating);
  assert.equal(eased.level, boosted.level);
});

test('calculateLevelScore awards higher points for speed, shards, and zero hits', () => {
  const fastScore = calculateLevelScore({
    level: 2,
    clearTimeSec: 12,
    timeLimitSec: 45,
    hitsTaken: 0,
    shardsCollected: 2,
    threatRating: 4.5,
  });
  const slowHitScore = calculateLevelScore({
    level: 2,
    clearTimeSec: 38,
    timeLimitSec: 45,
    hitsTaken: 2,
    shardsCollected: 0,
    threatRating: 4.5,
  });

  assert.ok(fastScore > slowHitScore);
});
