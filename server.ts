import express from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { WebSocket, WebSocketServer } from 'ws';
import { generateMaze } from './src/game/maze.ts';
import { randomSeedString } from './src/game/rng.ts';
import { LeaderboardEntry, MazeData } from './src/game/types.ts';
import { buildProjectZipBuffer } from './src/server/zip.ts';

const PORT = Number(process.env.PORT) || 3000;
const DATA_DIR = path.resolve(process.cwd(), 'data');
const LEADERBOARD_FILE = path.join(DATA_DIR, 'leaderboard.json');

const SEED_LEADERBOARD: LeaderboardEntry[] = [
  {
    id: 'seed-1',
    playerName: 'KaelenV',
    score: 6420,
    levelReached: 6,
    threatRating: 7.4,
    clearTimeSec: 18.4,
    mode: 'adaptive',
    createdAt: '2026-12-01T14:20:00.000Z',
  },
  {
    id: 'seed-2',
    playerName: 'SoraLin',
    score: 5180,
    levelReached: 5,
    threatRating: 6.1,
    clearTimeSec: 21.2,
    mode: 'adaptive',
    createdAt: '2026-12-01T18:05:00.000Z',
  },
  {
    id: 'seed-3',
    playerName: 'Tariq_M',
    score: 4390,
    levelReached: 4,
    threatRating: 5.2,
    clearTimeSec: 24.8,
    mode: 'multiplayer',
    createdAt: '2026-12-02T09:42:00.000Z',
  },
  {
    id: 'seed-4',
    playerName: 'NadiaR',
    score: 3640,
    levelReached: 4,
    threatRating: 4.3,
    clearTimeSec: 27.5,
    mode: 'adaptive',
    createdAt: '2026-12-02T15:18:00.000Z',
  },
  {
    id: 'seed-5',
    playerName: 'DevonK',
    score: 2890,
    levelReached: 3,
    threatRating: 3.6,
    clearTimeSec: 22.9,
    mode: 'custom',
    createdAt: '2026-12-02T20:11:00.000Z',
  },
  {
    id: 'seed-6',
    playerName: 'AriaChen',
    score: 2150,
    levelReached: 2,
    threatRating: 3.1,
    clearTimeSec: 19.6,
    mode: 'adaptive',
    createdAt: '2026-12-03T02:30:00.000Z',
  },
];

function ensureLeaderboard(): LeaderboardEntry[] {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    if (!fs.existsSync(LEADERBOARD_FILE)) {
      fs.writeFileSync(LEADERBOARD_FILE, JSON.stringify(SEED_LEADERBOARD, null, 2), 'utf-8');
      return [...SEED_LEADERBOARD];
    }
    const raw = fs.readFileSync(LEADERBOARD_FILE, 'utf-8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [...SEED_LEADERBOARD];
  } catch {
    return [...SEED_LEADERBOARD];
  }
}

function saveLeaderboard(entries: LeaderboardEntry[]): void {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    fs.writeFileSync(LEADERBOARD_FILE, JSON.stringify(entries, null, 2), 'utf-8');
  } catch {
    // Ignore disk write failure in read-only edge environments
  }
}

interface RoomPlayer {
  id: string;
  slot: 1 | 2;
  name: string;
  ws: WebSocket;
  x: number;
  y: number;
  vx: number;
  vy: number;
  hp: number;
  shards: number;
  finished: boolean;
  finishTimeSec: number | null;
}

interface MultiplayerRoom {
  code: string;
  status: 'waiting' | 'playing' | 'finished';
  gridSize: 'small' | 'medium' | 'large';
  players: RoomPlayer[];
  maze: MazeData | null;
  startedAt: number | null;
  winnerSlot: number | null;
}

const rooms = new Map<string, MultiplayerRoom>();

function generateRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  do {
    code = '';
    for (let i = 0; i < 4; i++) {
      code += chars[Math.floor(Math.random() * chars.length)];
    }
  } while (rooms.has(code));
  return code;
}

function sendJson(ws: WebSocket, payload: unknown): void {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

function broadcastRoom(room: MultiplayerRoom, payload: unknown, excludeId?: string): void {
  for (const p of room.players) {
    if (excludeId && p.id === excludeId) continue;
    sendJson(p.ws, payload);
  }
}

function serializeRoom(room: MultiplayerRoom) {
  return {
    code: room.code,
    status: room.status,
    gridSize: room.gridSize,
    winnerSlot: room.winnerSlot,
    players: room.players.map((p) => ({
      id: p.id,
      slot: p.slot,
      name: p.name,
      x: p.x,
      y: p.y,
      vx: p.vx,
      vy: p.vy,
      hp: p.hp,
      shards: p.shards,
      finished: p.finished,
      finishTimeSec: p.finishTimeSec,
    })),
  };
}

function startRoomMatch(room: MultiplayerRoom): void {
  const dims =
    room.gridSize === 'small'
      ? { cols: 13, rows: 11, enemies: ['stalker'] as const, hazards: 3 }
      : room.gridSize === 'large'
        ? { cols: 21, rows: 15, enemies: ['stalker', 'interceptor', 'warden'] as const, hazards: 8 }
        : { cols: 17, rows: 13, enemies: ['stalker', 'interceptor'] as const, hazards: 5 };

  const maze = generateMaze({
    cols: dims.cols,
    rows: dims.rows,
    seed: `${room.code}-${randomSeedString()}`,
    algorithm: 'braided',
    enemies: [...dims.enemies],
    hazardCount: dims.hazards,
    shardCount: 5,
  });

  room.maze = maze;
  room.status = 'playing';
  room.startedAt = Date.now();
  room.winnerSlot = null;

  for (const p of room.players) {
    const spawn = p.slot === 1 ? maze.start : maze.start2;
    p.x = spawn.x + 0.5;
    p.y = spawn.y + 0.5;
    p.vx = 0;
    p.vy = 0;
    p.hp = 3;
    p.shards = 0;
    p.finished = false;
    p.finishTimeSec = null;
  }

  broadcastRoom(room, {
    type: 'match_started',
    room: serializeRoom(room),
    maze,
  });
}

async function bootstrap() {
  const app = express();
  app.use(express.json({ limit: '64kb' }));

  let leaderboard = ensureLeaderboard();

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, rooms: rooms.size, entries: leaderboard.length });
  });

  app.get('/api/download', (_req, res) => {
    try {
      const zipBuffer = buildProjectZipBuffer(process.cwd());
      res.setHeader('Content-Type', 'application/zip');
      res.setHeader('Content-Disposition', 'attachment; filename="mazemind-project.zip"');
      res.setHeader('Content-Length', String(zipBuffer.length));
      res.send(zipBuffer);
    } catch {
      res.status(500).json({ error: 'Could not package project archive.' });
    }
  });

  app.get('/api/leaderboard', (req, res) => {
    const modeFilter = typeof req.query.mode === 'string' ? req.query.mode : 'all';
    const sorted = [...leaderboard]
      .filter((e) => modeFilter === 'all' || e.mode === modeFilter)
      .sort((a, b) => b.score - a.score || a.clearTimeSec - b.clearTimeSec)
      .slice(0, 25);
    res.json({ entries: sorted });
  });

  app.post('/api/leaderboard', (req, res) => {
    const body = req.body ?? {};
    const playerName = typeof body.playerName === 'string' ? body.playerName.trim() : '';
    const score = Number(body.score);
    const levelReached = Number(body.levelReached);
    const threatRating = Number(body.threatRating);
    const clearTimeSec = Number(body.clearTimeSec);
    const mode = body.mode;

    if (
      playerName.length < 1 ||
      playerName.length > 24 ||
      !Number.isFinite(score) ||
      score < 0 ||
      !Number.isFinite(levelReached) ||
      levelReached < 1 ||
      !Number.isFinite(threatRating) ||
      threatRating < 1 ||
      threatRating > 10 ||
      !Number.isFinite(clearTimeSec) ||
      clearTimeSec < 0 ||
      !['adaptive', 'custom', 'multiplayer'].includes(mode)
    ) {
      res.status(400).json({ error: 'Invalid leaderboard submission.' });
      return;
    }

    const entry: LeaderboardEntry = {
      id: `run-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      playerName,
      score: Math.round(score),
      levelReached: Math.round(levelReached),
      threatRating: Number(threatRating.toFixed(2)),
      clearTimeSec: Number(clearTimeSec.toFixed(1)),
      mode,
      createdAt: new Date().toISOString(),
    };

    leaderboard = [...leaderboard, entry]
      .sort((a, b) => b.score - a.score)
      .slice(0, 100);
    saveLeaderboard(leaderboard);

    res.status(201).json({ entry });
  });

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', (ws) => {
    const playerId = `p-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    let currentRoomCode: string | null = null;

    ws.on('message', (raw) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(raw.toString());
      } catch {
        return;
      }

      const type = msg.type;
      if (type === 'create_room') {
        const name = typeof msg.name === 'string' && msg.name.trim() ? msg.name.trim().slice(0, 18) : 'Explorer 1';
        const gridSize =
          msg.gridSize === 'small' || msg.gridSize === 'large' ? msg.gridSize : 'medium';
        const code = generateRoomCode();
        const player: RoomPlayer = {
          id: playerId,
          slot: 1,
          name,
          ws,
          x: 1.5,
          y: 1.5,
          vx: 0,
          vy: 0,
          hp: 3,
          shards: 0,
          finished: false,
          finishTimeSec: null,
        };
        const room: MultiplayerRoom = {
          code,
          status: 'waiting',
          gridSize,
          players: [player],
          maze: null,
          startedAt: null,
          winnerSlot: null,
        };
        rooms.set(code, room);
        currentRoomCode = code;
        sendJson(ws, { type: 'room_joined', playerId, slot: 1, room: serializeRoom(room) });
        return;
      }

      if (type === 'join_room') {
        const code = typeof msg.code === 'string' ? msg.code.trim().toUpperCase() : '';
        const name = typeof msg.name === 'string' && msg.name.trim() ? msg.name.trim().slice(0, 18) : 'Explorer 2';
        const room = rooms.get(code);
        if (!room) {
          sendJson(ws, { type: 'room_error', error: `Room "${code}" not found.` });
          return;
        }
        if (room.players.length >= 2) {
          sendJson(ws, { type: 'room_error', error: `Room "${code}" is already full.` });
          return;
        }
        const player: RoomPlayer = {
          id: playerId,
          slot: 2,
          name,
          ws,
          x: 2.5,
          y: 1.5,
          vx: 0,
          vy: 0,
          hp: 3,
          shards: 0,
          finished: false,
          finishTimeSec: null,
        };
        room.players.push(player);
        currentRoomCode = code;
        sendJson(ws, { type: 'room_joined', playerId, slot: 2, room: serializeRoom(room) });
        broadcastRoom(room, { type: 'room_update', room: serializeRoom(room) });
        return;
      }

      if (!currentRoomCode) return;
      const room = rooms.get(currentRoomCode);
      if (!room) return;
      const player = room.players.find((p) => p.id === playerId);
      if (!player) return;

      if (type === 'start_match') {
        if (player.slot === 1 && room.players.length >= 1) {
          startRoomMatch(room);
        }
        return;
      }

      if (type === 'player_state' && room.status === 'playing') {
        player.x = Number(msg.x) || player.x;
        player.y = Number(msg.y) || player.y;
        player.vx = Number(msg.vx) || 0;
        player.vy = Number(msg.vy) || 0;
        player.hp = Math.max(0, Math.min(3, Number(msg.hp) ?? player.hp));
        player.shards = Math.max(0, Number(msg.shards) ?? player.shards);

        broadcastRoom(
          room,
          {
            type: 'remote_state',
            playerId: player.id,
            slot: player.slot,
            x: player.x,
            y: player.y,
            vx: player.vx,
            vy: player.vy,
            hp: player.hp,
            shards: player.shards,
          },
          player.id
        );
        return;
      }

      if (type === 'shard_collected' && room.status === 'playing') {
        const shardId = typeof msg.shardId === 'string' ? msg.shardId : '';
        if (room.maze && shardId) {
          const shard = room.maze.shards.find((s) => s.id === shardId);
          if (shard && !shard.collected) {
            shard.collected = true;
            broadcastRoom(room, { type: 'shard_taken', shardId, bySlot: player.slot });
          }
        }
        return;
      }

      if (type === 'reached_exit' && room.status === 'playing') {
        player.finished = true;
        player.finishTimeSec = room.startedAt ? Number(((Date.now() - room.startedAt) / 1000).toFixed(1)) : 0;
        if (room.winnerSlot === null) {
          room.winnerSlot = player.slot;
          room.status = 'finished';
          broadcastRoom(room, {
            type: 'match_finished',
            winnerSlot: player.slot,
            winnerName: player.name,
            finishTimeSec: player.finishTimeSec,
            room: serializeRoom(room),
          });
        }
        return;
      }

      if (type === 'player_down' && room.status === 'playing') {
        player.hp = 0;
        const alive = room.players.filter((p) => p.hp > 0);
        if (alive.length === 1 && room.players.length === 2) {
          room.winnerSlot = alive[0].slot;
          room.status = 'finished';
          broadcastRoom(room, {
            type: 'match_finished',
            winnerSlot: alive[0].slot,
            winnerName: alive[0].name,
            finishTimeSec: room.startedAt ? Number(((Date.now() - room.startedAt) / 1000).toFixed(1)) : 0,
            room: serializeRoom(room),
          });
        } else if (alive.length === 0) {
          room.winnerSlot = 0;
          room.status = 'finished';
          broadcastRoom(room, {
            type: 'match_finished',
            winnerSlot: 0,
            winnerName: 'The Labyrinth',
            finishTimeSec: room.startedAt ? Number(((Date.now() - room.startedAt) / 1000).toFixed(1)) : 0,
            room: serializeRoom(room),
          });
        }
        return;
      }
    });

    ws.on('close', () => {
      if (!currentRoomCode) return;
      const room = rooms.get(currentRoomCode);
      if (!room) return;
      room.players = room.players.filter((p) => p.id !== playerId);
      if (room.players.length === 0) {
        rooms.delete(currentRoomCode);
      } else {
        if (!room.players.some((p) => p.slot === 1)) {
          room.players[0].slot = 1;
        }
        if (room.status === 'playing') {
          room.status = 'waiting';
        }
        broadcastRoom(room, { type: 'room_update', room: serializeRoom(room) });
      }
    });
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`MazeMind server listening on http://0.0.0.0:${PORT}`);
  });
}

bootstrap();
