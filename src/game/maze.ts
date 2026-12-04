import { bfsDistanceField, bfsPath, posKey } from './pathfinding';
import { createRng } from './rng';
import { EnemyArchetype, EnemySpawn, GridPos, HazardNode, MazeAlgorithm, MazeData, ShardNode } from './types';

export interface GenerateMazeOptions {
  cols: number;
  rows: number;
  seed: string;
  algorithm: MazeAlgorithm;
  braidFactor?: number;
  enemies: EnemyArchetype[];
  hazardCount: number;
  shardCount: number;
}

const STEP_DIRS: readonly GridPos[] = [
  { x: 0, y: -2 },
  { x: 2, y: 0 },
  { x: 0, y: 2 },
  { x: -2, y: 0 },
];

const CARDINALS: readonly GridPos[] = [
  { x: 0, y: -1 },
  { x: 1, y: 0 },
  { x: 0, y: 1 },
  { x: -1, y: 0 },
];

function ensureOdd(n: number, min = 9): number {
  const clamped = Math.max(min, Math.floor(n));
  return clamped % 2 === 0 ? clamped + 1 : clamped;
}

function shuffle<T>(arr: T[], rng: () => number): T[] {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

function countOpenNeighbors(grid: number[][], x: number, y: number): number {
  let count = 0;
  for (const d of CARDINALS) {
    const nx = x + d.x;
    const ny = y + d.y;
    if (ny >= 0 && ny < grid.length && nx >= 0 && nx < grid[0].length && grid[ny][nx] === 0) {
      count++;
    }
  }
  return count;
}

export function generateMaze(options: GenerateMazeOptions): MazeData {
  const width = ensureOdd(options.cols, 11);
  const height = ensureOdd(options.rows, 9);
  const rng = createRng(options.seed);
  const grid: number[][] = Array.from({ length: height }, () => Array(width).fill(1));

  const start: GridPos = { x: 1, y: 1 };
  grid[start.y][start.x] = 0;

  if (options.algorithm === 'prim') {
    const frontier: Array<{ x: number; y: number; px: number; py: number }> = [];
    const inFrontier = new Set<string>();

    const addFrontier = (cx: number, cy: number) => {
      for (const d of STEP_DIRS) {
        const nx = cx + d.x;
        const ny = cy + d.y;
        if (nx > 0 && nx < width - 1 && ny > 0 && ny < height - 1 && grid[ny][nx] === 1) {
          const key = `${nx},${ny}`;
          if (!inFrontier.has(key)) {
            inFrontier.add(key);
            frontier.push({ x: nx, y: ny, px: cx, py: cy });
          }
        }
      }
    };

    addFrontier(start.x, start.y);
    while (frontier.length > 0) {
      const pickIdx = Math.floor(rng() * frontier.length);
      const cell = frontier.splice(pickIdx, 1)[0];
      if (grid[cell.y][cell.x] === 1) {
        // Connect to a random already-carved neighbor
        const carvedNeighbors: GridPos[] = [];
        for (const d of STEP_DIRS) {
          const nx = cell.x + d.x;
          const ny = cell.y + d.y;
          if (nx > 0 && nx < width - 1 && ny > 0 && ny < height - 1 && grid[ny][nx] === 0) {
            carvedNeighbors.push({ x: nx, y: ny });
          }
        }
        if (carvedNeighbors.length > 0) {
          const link = carvedNeighbors[Math.floor(rng() * carvedNeighbors.length)];
          grid[cell.y][cell.x] = 0;
          grid[(cell.y + link.y) >> 1][(cell.x + link.x) >> 1] = 0;
          addFrontier(cell.x, cell.y);
        }
      }
    }
  } else {
    // Iterative recursive backtracker
    const stack: GridPos[] = [{ x: start.x, y: start.y }];
    while (stack.length > 0) {
      const curr = stack[stack.length - 1];
      const dirs = shuffle([...STEP_DIRS], rng);
      let carved = false;
      for (const d of dirs) {
        const nx = curr.x + d.x;
        const ny = curr.y + d.y;
        if (nx > 0 && nx < width - 1 && ny > 0 && ny < height - 1 && grid[ny][nx] === 1) {
          grid[curr.y + (d.y >> 1)][curr.x + (d.x >> 1)] = 0;
          grid[ny][nx] = 0;
          stack.push({ x: nx, y: ny });
          carved = true;
          break;
        }
      }
      if (!carved) {
        stack.pop();
      }
    }
  }

  // Braid dead-ends to create tactical loops
  const braidFactor =
    options.braidFactor !== undefined
      ? options.braidFactor
      : options.algorithm === 'braided'
        ? 0.48
        : 0.22;

  if (braidFactor > 0) {
    for (let y = 1; y < height - 1; y += 2) {
      for (let x = 1; x < width - 1; x += 2) {
        if (grid[y][x] !== 0) continue;
        if (countOpenNeighbors(grid, x, y) === 1 && rng() < braidFactor) {
          const wallCandidates: Array<{ wx: number; wy: number; nx: number; ny: number }> = [];
          for (const d of CARDINALS) {
            const wx = x + d.x;
            const wy = y + d.y;
            const nx = x + d.x * 2;
            const ny = y + d.y * 2;
            if (nx > 0 && nx < width - 1 && ny > 0 && ny < height - 1 && grid[wy][wx] === 1 && grid[ny][nx] === 0) {
              wallCandidates.push({ wx, wy, nx, ny });
            }
          }
          if (wallCandidates.length > 0) {
            const chosen = wallCandidates[Math.floor(rng() * wallCandidates.length)];
            grid[chosen.wy][chosen.wx] = 0;
          }
        }
      }
    }
  }

  // Ensure open starting alcove (>= 2 open routes near start)
  grid[1][2] = 0;
  grid[2][1] = 0;
  const start2: GridPos = { x: 2, y: 1 };

  // Find farthest reachable cell for exit using BFS
  const distFromStart = bfsDistanceField(grid, [start]);
  let exit: GridPos = { x: width - 2, y: height - 2 };
  let maxDist = -1;

  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      if (grid[y][x] === 0 && Number.isFinite(distFromStart[y][x])) {
        if (distFromStart[y][x] > maxDist) {
          maxDist = distFromStart[y][x];
          exit = { x, y };
        }
      }
    }
  }

  const optimalPath = bfsPath(grid, start, exit);
  const optimalPathLength = Math.max(1, optimalPath.length - 1);

  // Gather candidate floor cells sorted by distance from start
  const floorCells: Array<{ x: number; y: number; dist: number; neighbors: number }> = [];
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      if (grid[y][x] === 0 && !(x === start.x && y === start.y) && !(x === exit.x && y === exit.y)) {
        const d = distFromStart[y][x];
        if (Number.isFinite(d)) {
          floorCells.push({ x, y, dist: d, neighbors: countOpenNeighbors(grid, x, y) });
        }
      }
    }
  }

  const minEnemyDist = Math.max(6, Math.floor(optimalPathLength * 0.42));
  const enemyCandidates = shuffle(
    floorCells.filter((c) => c.dist >= minEnemyDist && (Math.abs(c.x - exit.x) + Math.abs(c.y - exit.y) >= 2)),
    rng
  );
  const fallbackEnemyCandidates = shuffle(
    floorCells.filter((c) => c.dist >= 5),
    rng
  );

  const occupied = new Set<string>([
    posKey(start.x, start.y),
    posKey(start2.x, start2.y),
    posKey(exit.x, exit.y),
  ]);

  const enemySpawns: EnemySpawn[] = [];
  const spawnPool = enemyCandidates.length >= options.enemies.length ? enemyCandidates : fallbackEnemyCandidates;
  for (let i = 0; i < options.enemies.length; i++) {
    const candidate = spawnPool.find((c) => !occupied.has(posKey(c.x, c.y))) ?? {
      x: exit.x,
      y: exit.y,
    };
    occupied.add(posKey(candidate.x, candidate.y));
    enemySpawns.push({ x: candidate.x, y: candidate.y, archetype: options.enemies[i] });
  }

  // Place hazards on corridors away from immediate start zone
  const hazardCandidates = shuffle(
    floorCells.filter((c) => c.dist >= 4 && !occupied.has(posKey(c.x, c.y))),
    rng
  );
  const hazards: HazardNode[] = [];
  for (let i = 0; i < Math.min(options.hazardCount, hazardCandidates.length); i++) {
    const cell = hazardCandidates[i];
    occupied.add(posKey(cell.x, cell.y));
    hazards.push({
      id: `hz-${i}`,
      x: cell.x,
      y: cell.y,
      type: i % 3 === 1 ? 'slow_pad' : 'spike',
      phaseOffset: rng() * 3.5,
      period: 3.2 + rng() * 1.4,
    });
  }

  // Place Chrono Shards preferentially in dead-ends or side alcoves
  const optimalSet = new Set(optimalPath.map((p) => posKey(p.x, p.y)));
  const deadEndCandidates = shuffle(
    floorCells.filter(
      (c) => c.dist >= 3 && !occupied.has(posKey(c.x, c.y)) && (c.neighbors === 1 || !optimalSet.has(posKey(c.x, c.y)))
    ),
    rng
  );
  const shards: ShardNode[] = [];
  for (let i = 0; i < Math.min(options.shardCount, deadEndCandidates.length); i++) {
    const cell = deadEndCandidates[i];
    occupied.add(posKey(cell.x, cell.y));
    shards.push({
      id: `sh-${i}`,
      x: cell.x,
      y: cell.y,
      collected: false,
    });
  }

  return {
    width,
    height,
    grid,
    start,
    start2,
    exit,
    enemySpawns,
    hazards,
    shards,
    optimalPathLength,
    seed: options.seed,
    algorithm: options.algorithm,
  };
}
