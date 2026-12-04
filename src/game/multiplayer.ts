import { MazeData } from './types';

export interface OnlinePlayerSummary {
  id: string;
  slot: 1 | 2;
  name: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  hp: number;
  shards: number;
  finished: boolean;
  finishTimeSec: number | null;
}

export interface OnlineRoomState {
  code: string;
  status: 'waiting' | 'playing' | 'finished';
  gridSize: 'small' | 'medium' | 'large';
  winnerSlot: number | null;
  players: OnlinePlayerSummary[];
}

export interface MultiplayerHandlers {
  onRoomJoined: (playerId: string, slot: 1 | 2, room: OnlineRoomState) => void;
  onRoomUpdate: (room: OnlineRoomState) => void;
  onRoomError: (error: string) => void;
  onMatchStarted: (room: OnlineRoomState, maze: MazeData) => void;
  onRemoteState: (payload: {
    playerId: string;
    slot: 1 | 2;
    x: number;
    y: number;
    hp: number;
    shards: number;
  }) => void;
  onShardTaken: (shardId: string) => void;
  onMatchFinished: (winnerSlot: number, winnerName: string, finishTimeSec: number) => void;
  onDisconnect: () => void;
}

export class OnlineMultiplayerClient {
  private ws: WebSocket | null = null;
  private handlers: MultiplayerHandlers;

  constructor(handlers: MultiplayerHandlers) {
    this.handlers = handlers;
  }

  connect(): Promise<void> {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      return Promise.resolve();
    }
    return new Promise((resolve, reject) => {
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${proto}//${window.location.host}/ws`);
      this.ws = ws;

      ws.onopen = () => resolve();
      ws.onerror = () => reject(new Error('WebSocket connection failed.'));
      ws.onclose = () => {
        this.ws = null;
        this.handlers.onDisconnect();
      };
      ws.onmessage = (evt) => {
        try {
          const msg = JSON.parse(evt.data);
          if (msg.type === 'room_joined') {
            this.handlers.onRoomJoined(msg.playerId, msg.slot, msg.room);
          } else if (msg.type === 'room_update') {
            this.handlers.onRoomUpdate(msg.room);
          } else if (msg.type === 'room_error') {
            this.handlers.onRoomError(msg.error);
          } else if (msg.type === 'match_started') {
            this.handlers.onMatchStarted(msg.room, msg.maze);
          } else if (msg.type === 'remote_state') {
            this.handlers.onRemoteState(msg);
          } else if (msg.type === 'shard_taken') {
            this.handlers.onShardTaken(msg.shardId);
          } else if (msg.type === 'match_finished') {
            this.handlers.onMatchFinished(msg.winnerSlot, msg.winnerName, msg.finishTimeSec);
          }
        } catch {
          // ignore malformed messages
        }
      };
    });
  }

  send(payload: unknown): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(payload));
    }
  }

  close(): void {
    this.ws?.close();
    this.ws = null;
  }
}
