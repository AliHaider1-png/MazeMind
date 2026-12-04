import { GridPos } from './types';

const DIRS: readonly GridPos[] = [
  { x: 0, y: -1 },
  { x: 1, y: 0 },
  { x: 0, y: 1 },
  { x: -1, y: 0 },
];

export interface AStarOptions {
  penaltyMap?: Map<string, number>;
  maxExpansions?: number;
}

export interface PathResult {
  path: GridPos[];
  explored: GridPos[];
  cost: number;
}

export function posKey(x: number, y: number): string {
  return `${x},${y}`;
}

export function isWalkable(grid: number[][], x: number, y: number): boolean {
  if (y < 0 || y >= grid.length || x < 0 || x >= grid[0].length) {
    return false;
  }
  return grid[y][x] === 0;
}

export function bfsDistanceField(grid: number[][], sources: GridPos[]): number[][] {
  const height = grid.length;
  const width = grid[0].length;
  const dist: number[][] = Array.from({ length: height }, () => Array(width).fill(Infinity));
  const queue: GridPos[] = [];
  let head = 0;

  for (const s of sources) {
    if (isWalkable(grid, s.x, s.y)) {
      dist[s.y][s.x] = 0;
      queue.push({ x: s.x, y: s.y });
    }
  }

  while (head < queue.length) {
    const curr = queue[head++];
    const nextDist = dist[curr.y][curr.x] + 1;

    for (const d of DIRS) {
      const nx = curr.x + d.x;
      const ny = curr.y + d.y;
      if (isWalkable(grid, nx, ny) && dist[ny][nx] > nextDist) {
        dist[ny][nx] = nextDist;
        queue.push({ x: nx, y: ny });
      }
    }
  }

  return dist;
}

export function bfsPath(grid: number[][], start: GridPos, goal: GridPos): GridPos[] {
  if (!isWalkable(grid, start.x, start.y) || !isWalkable(grid, goal.x, goal.y)) {
    return [];
  }
  if (start.x === goal.x && start.y === goal.y) {
    return [{ x: start.x, y: start.y }];
  }

  const height = grid.length;
  const width = grid[0].length;
  const visited = Array.from({ length: height }, () => Array(width).fill(false));
  const parent = new Map<string, GridPos>();
  const queue: GridPos[] = [{ x: start.x, y: start.y }];
  visited[start.y][start.x] = true;

  let head = 0;
  let found = false;

  while (head < queue.length) {
    const curr = queue[head++];
    if (curr.x === goal.x && curr.y === goal.y) {
      found = true;
      break;
    }

    for (const d of DIRS) {
      const nx = curr.x + d.x;
      const ny = curr.y + d.y;
      if (isWalkable(grid, nx, ny) && !visited[ny][nx]) {
        visited[ny][nx] = true;
        parent.set(posKey(nx, ny), curr);
        queue.push({ x: nx, y: ny });
      }
    }
  }

  if (!found) {
    return [];
  }

  const path: GridPos[] = [];
  let curr: GridPos | undefined = { x: goal.x, y: goal.y };
  while (curr) {
    path.push(curr);
    if (curr.x === start.x && curr.y === start.y) break;
    curr = parent.get(posKey(curr.x, curr.y));
  }
  path.reverse();
  return path;
}

interface HeapNode {
  x: number;
  y: number;
  g: number;
  f: number;
}

class MinHeap {
  private data: HeapNode[] = [];

  get size(): number {
    return this.data.length;
  }

  push(node: HeapNode): void {
    this.data.push(node);
    let idx = this.data.length - 1;
    while (idx > 0) {
      const parent = (idx - 1) >> 1;
      if (this.data[parent].f <= this.data[idx].f) break;
      const tmp = this.data[parent];
      this.data[parent] = this.data[idx];
      this.data[idx] = tmp;
      idx = parent;
    }
  }

  pop(): HeapNode | undefined {
    if (this.data.length === 0) return undefined;
    const top = this.data[0];
    const last = this.data.pop()!;
    if (this.data.length > 0) {
      this.data[0] = last;
      let idx = 0;
      const len = this.data.length;
      while (true) {
        const left = idx * 2 + 1;
        const right = idx * 2 + 2;
        let smallest = idx;
        if (left < len && this.data[left].f < this.data[smallest].f) smallest = left;
        if (right < len && this.data[right].f < this.data[smallest].f) smallest = right;
        if (smallest === idx) break;
        const tmp = this.data[idx];
        this.data[idx] = this.data[smallest];
        this.data[smallest] = tmp;
        idx = smallest;
      }
    }
    return top;
  }
}

export function astarPath(
  grid: number[][],
  start: GridPos,
  goal: GridPos,
  options: AStarOptions = {}
): PathResult {
  if (!isWalkable(grid, start.x, start.y) || !isWalkable(grid, goal.x, goal.y)) {
    return { path: [], explored: [], cost: Infinity };
  }
  if (start.x === goal.x && start.y === goal.y) {
    return { path: [{ x: start.x, y: start.y }], explored: [{ x: start.x, y: start.y }], cost: 0 };
  }

  const height = grid.length;
  const width = grid[0].length;
  const gScore: number[][] = Array.from({ length: height }, () => Array(width).fill(Infinity));
  const closed: boolean[][] = Array.from({ length: height }, () => Array(width).fill(false));
  const parent = new Map<string, GridPos>();
  const explored: GridPos[] = [];
  const open = new MinHeap();
  const maxExpansions = options.maxExpansions ?? width * height * 2;
  const penaltyMap = options.penaltyMap;

  const dxStartGoal = start.x - goal.x;
  const dyStartGoal = start.y - goal.y;

  const heuristic = (x: number, y: number): number => {
    const manhattan = Math.abs(x - goal.x) + Math.abs(y - goal.y);
    const dx1 = x - goal.x;
    const dy1 = y - goal.y;
    const cross = Math.abs(dx1 * dyStartGoal - dxStartGoal * dy1);
    return manhattan + cross * 0.001;
  };

  gScore[start.y][start.x] = 0;
  open.push({ x: start.x, y: start.y, g: 0, f: heuristic(start.x, start.y) });

  let expansions = 0;
  let found = false;

  while (open.size > 0 && expansions < maxExpansions) {
    const curr = open.pop()!;
    if (closed[curr.y][curr.x]) continue;
    closed[curr.y][curr.x] = true;
    explored.push({ x: curr.x, y: curr.y });
    expansions++;

    if (curr.x === goal.x && curr.y === goal.y) {
      found = true;
      break;
    }

    for (const d of DIRS) {
      const nx = curr.x + d.x;
      const ny = curr.y + d.y;
      if (!isWalkable(grid, nx, ny) || closed[ny][nx]) continue;

      const stepPenalty = penaltyMap?.get(posKey(nx, ny)) ?? 0;
      const tentativeG = curr.g + 1 + stepPenalty;

      if (tentativeG < gScore[ny][nx]) {
        gScore[ny][nx] = tentativeG;
        parent.set(posKey(nx, ny), { x: curr.x, y: curr.y });
        open.push({ x: nx, y: ny, g: tentativeG, f: tentativeG + heuristic(nx, ny) });
      }
    }
  }

  if (!found) {
    return { path: [], explored, cost: Infinity };
  }

  const path: GridPos[] = [];
  let curr: GridPos | undefined = { x: goal.x, y: goal.y };
  while (curr) {
    path.push(curr);
    if (curr.x === start.x && curr.y === start.y) break;
    curr = parent.get(posKey(curr.x, curr.y));
  }
  path.reverse();
  return { path, explored, cost: gScore[goal.y][goal.x] };
}

export function hasLineOfSight(grid: number[][], a: GridPos, b: GridPos): boolean {
  let x0 = a.x;
  let y0 = a.y;
  const x1 = b.x;
  const y1 = b.y;
  const dx = Math.abs(x1 - x0);
  const dy = Math.abs(y1 - y0);
  const sx = x0 < x1 ? 1 : -1;
  const sy = y0 < y1 ? 1 : -1;
  let err = dx - dy;

  while (true) {
    if (!isWalkable(grid, x0, y0)) return false;
    if (x0 === x1 && y0 === y1) return true;
    const e2 = 2 * err;
    if (e2 > -dy) {
      err -= dy;
      x0 += sx;
    }
    if (e2 < dx) {
      err += dx;
      y0 += sy;
    }
  }
}

export function computeInterceptTarget(
  grid: number[][],
  playerPos: GridPos,
  playerDir: GridPos,
  enemyPos: GridPos,
  lookahead = 4
): GridPos {
  const distToPlayer = Math.abs(playerPos.x - enemyPos.x) + Math.abs(playerPos.y - enemyPos.y);
  if (distToPlayer <= 3) {
    return { x: playerPos.x, y: playerPos.y };
  }

  let best: GridPos = { x: playerPos.x, y: playerPos.y };
  if (playerDir.x !== 0 || playerDir.y !== 0) {
    for (let step = lookahead; step >= 1; step--) {
      const tx = playerPos.x + Math.round(playerDir.x * step);
      const ty = playerPos.y + Math.round(playerDir.y * step);
      if (isWalkable(grid, tx, ty)) {
        best = { x: tx, y: ty };
        break;
      }
      // Search orthogonal adjacent cells around projected point
      for (const d of DIRS) {
        if (isWalkable(grid, tx + d.x, ty + d.y)) {
          best = { x: tx + d.x, y: ty + d.y };
          return best;
        }
      }
    }
  }
  return best;
}

export function findWardenPatrolTarget(
  grid: number[][],
  playerPos: GridPos,
  exitPos: GridPos,
  wardenPos: GridPos
): GridPos {
  const distToPlayer = Math.abs(playerPos.x - wardenPos.x) + Math.abs(playerPos.y - wardenPos.y);
  if (distToPlayer <= 4) {
    return playerPos;
  }

  const optimal = bfsPath(grid, playerPos, exitPos);
  if (optimal.length >= 4) {
    // Intercept near the 55% midpoint between player and exit
    const midIdx = Math.min(optimal.length - 2, Math.max(1, Math.floor(optimal.length * 0.55)));
    return optimal[midIdx];
  }
  return exitPos;
}
