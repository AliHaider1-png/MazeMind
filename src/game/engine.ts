import { mazeAudio } from './audio';
import {
  astarPath,
  computeInterceptTarget,
  findWardenPatrolTarget,
  hasLineOfSight,
  isWalkable,
  posKey,
} from './pathfinding';
import { EnemyArchetype, GamePhase, GridPos, MazeData } from './types';

export interface PlayerActor {
  slot: 1 | 2;
  x: number;
  y: number;
  vx: number;
  vy: number;
  facingX: number;
  facingY: number;
  hp: number;
  maxHp: number;
  invulnTimer: number;
  hitFlashTimer: number;
  dashTimer: number;
  dashCooldown: number;
  dashMaxCooldown: number;
  squashX: number;
  squashY: number;
  shardsCollected: number;
  hitsTaken: number;
  color: string;
  trail: Array<{ x: number; y: number; alpha: number }>;
}

export interface EnemyActor {
  id: string;
  archetype: EnemyArchetype;
  x: number;
  y: number;
  vx: number;
  vy: number;
  speedRatio: number;
  path: GridPos[];
  explored: GridPos[];
  repathTimer: number;
  surgeState: 'patrol' | 'windup' | 'surge' | 'recover';
  surgeTimer: number;
  wardenZoneTimer: number;
  wardenWindupTimer: number;
  pendingZone: GridPos | null;
}

export interface ActiveLockZone {
  x: number;
  y: number;
  ttl: number;
  maxTtl: number;
}

interface PooledParticle {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  color: string;
}

export interface RemoteOpponentView {
  slot: 1 | 2;
  name: string;
  x: number;
  y: number;
  hp: number;
  shards: number;
}

export interface HudSnapshot {
  elapsedSec: number;
  remainingSec: number;
  hp: number;
  maxHp: number;
  p2Hp: number;
  score: number;
  shardsCollected: number;
  totalShards: number;
  dashReadyRatio: number;
  aiSight: boolean;
  warningText: string | null;
}

export interface EngineCallbacks {
  onHudUpdate: (snap: HudSnapshot) => void;
  onShardCollected?: (shardId: string, bySlot: 1 | 2) => void;
  onPlayerWin: (slot: 1 | 2, elapsedSec: number, hitsTaken: number, shardsCollected: number) => void;
  onPlayerFail: (reason: 'caught' | 'timeout', elapsedSec: number, hitsTaken: number) => void;
  onNetworkMove?: (x: number, y: number, vx: number, vy: number, hp: number, shards: number) => void;
}

export class MazeCanvasEngine {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private callbacks: EngineCallbacks;

  private phase: GamePhase = 'title';
  private maze: MazeData | null = null;
  private titleMaze: MazeData | null = null;
  private titleScout: GridPos = { x: 1, y: 1 };
  private titleScoutPath: GridPos[] = [];
  private titleEnemies: EnemyActor[] = [];
  private titleStepAccum = 0;

  private isLocalMulti = false;
  private isOnlineMulti = false;
  private localSlot: 1 | 2 = 1;
  private remoteOpponent: RemoteOpponentView | null = null;

  private player1: PlayerActor | null = null;
  private player2: PlayerActor | null = null;
  private enemies: EnemyActor[] = [];
  private lockZones: ActiveLockZone[] = [];

  private enemySpeedRatio = 0.78;
  private timeLimitSec = 60;
  private timeLimitEnabled = true;
  private elapsedSec = 0;
  private score = 0;
  private aiSight = false;
  private warningText: string | null = null;
  private warningTimer = 0;

  private hitstopTimer = 0;
  private trauma = 0;
  private animTime = 0;
  private networkSyncAccum = 0;
  private lastHudPushAt = 0;

  private keysHeld = new Set<string>();
  private dashBufferP1 = 0;
  private dashBufferP2 = 0;
  private touchMove = { x: 0, y: 0 };

  private particles: PooledParticle[];
  private particleCursor = 0;

  private rafId: number | null = null;
  private lastFrameMs = 0;
  private widthCss = 1280;
  private heightCss = 720;
  private dpr = 1;
  private resizeObserver: ResizeObserver | null = null;
  private dashBarElement: HTMLDivElement | null = null;
  private staticLayer: HTMLCanvasElement | null = null;
  private staticLayerKey = '';
  private disposed = false;
  private lastHudKey = '';
  private backdropPaused = false;

  constructor(host: HTMLElement, callbacks: EngineCallbacks) {
    this.callbacks = callbacks;
    this.canvas = document.createElement('canvas');
    this.canvas.setAttribute('data-testid', 'maze-canvas');
    this.canvas.style.display = 'block';
    this.canvas.style.width = '100%';
    this.canvas.style.height = '100%';
    this.canvas.tabIndex = 0;
    host.appendChild(this.canvas);

    const ctx = this.canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Could not initialize 2D canvas context');
    }
    this.ctx = ctx;

    this.particles = Array.from({ length: 180 }, () => ({
      active: false,
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      life: 0,
      maxLife: 1,
      size: 3,
      color: '#10B981',
    }));

    this.handleResize(host);
    this.resizeObserver = new ResizeObserver(() => this.handleResize(host));
    this.resizeObserver.observe(host);

    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.clearInputs);
    document.addEventListener('visibilitychange', this.onVisibilityChange);

    this.lastFrameMs = performance.now();
    this.rafId = requestAnimationFrame(this.loop);
  }

  setDashBarElement(el: HTMLDivElement | null): void {
    this.dashBarElement = el;
  }

  setTitleBackdropMaze(maze: MazeData): void {
    this.titleMaze = maze;
    this.titleScout = { ...maze.start };
    this.titleScoutPath = astarPath(maze.grid, maze.start, maze.exit).path;
    this.titleEnemies = maze.enemySpawns.map((sp, i) => ({
      id: `title-e-${i}`,
      archetype: sp.archetype,
      x: sp.x + 0.5,
      y: sp.y + 0.5,
      vx: 0,
      vy: 0,
      speedRatio: 0.8,
      path: [],
      explored: [],
      repathTimer: 0,
      surgeState: 'patrol',
      surgeTimer: 0,
      wardenZoneTimer: 4,
      wardenWindupTimer: 0,
      pendingZone: null,
    }));
  }

  setBackdropPaused(paused: boolean): void {
    this.backdropPaused = paused;
  }

  setPhase(phase: GamePhase): void {
    this.phase = phase;
    if (phase === 'playing') {
      this.clearInputs();
      this.canvas.focus({ preventScroll: true });
    } else if (phase === 'paused' || phase === 'gameover' || phase === 'victory') {
      this.clearInputs();
    }
  }

  setAiSight(enabled: boolean): void {
    this.aiSight = enabled;
    this.pushHud(true);
  }

  toggleAiSight(): boolean {
    this.aiSight = !this.aiSight;
    mazeAudio.playPulse();
    this.pushHud(true);
    return this.aiSight;
  }

  setTouchVector(x: number, y: number): void {
    this.touchMove.x = x;
    this.touchMove.y = y;
  }

  triggerDashFromTouch(): void {
    this.dashBufferP1 = 0.14;
  }

  updateRemoteOpponent(view: RemoteOpponentView | null): void {
    this.remoteOpponent = view;
  }

  markShardCollectedRemote(shardId: string): void {
    if (!this.maze) return;
    const shard = this.maze.shards.find((s) => s.id === shardId);
    if (shard) shard.collected = true;
  }

  startLevel(params: {
    maze: MazeData;
    enemySpeedRatio: number;
    timeLimitSec: number;
    timeLimitEnabled: boolean;
    startingScore: number;
    aiSight: boolean;
    isLocalMulti: boolean;
    isOnlineMulti: boolean;
    localSlot?: 1 | 2;
  }): void {
    this.maze = {
      ...params.maze,
      shards: params.maze.shards.map((s) => ({ ...s })),
    };
    this.enemySpeedRatio = params.enemySpeedRatio;
    this.timeLimitSec = params.timeLimitSec;
    this.timeLimitEnabled = params.timeLimitEnabled;
    this.elapsedSec = 0;
    this.score = params.startingScore;
    this.aiSight = params.aiSight;
    this.isLocalMulti = params.isLocalMulti;
    this.isOnlineMulti = params.isOnlineMulti;
    this.localSlot = params.localSlot ?? 1;
    this.remoteOpponent = null;
    this.lockZones = [];
    this.hitstopTimer = 0;
    this.trauma = 0;
    this.warningText = null;
    this.warningTimer = 0;

    for (const p of this.particles) p.active = false;

    const p1Start = this.localSlot === 2 && this.isOnlineMulti ? this.maze.start2 : this.maze.start;
    this.player1 = this.createPlayerActor(this.localSlot, p1Start, '#10B981');
    this.player2 = this.isLocalMulti
      ? this.createPlayerActor(2, this.maze.start2, '#38BDF8')
      : null;

    this.enemies = this.maze.enemySpawns.map((sp, idx) => ({
      id: `enemy-${idx}`,
      archetype: sp.archetype,
      x: sp.x + 0.5,
      y: sp.y + 0.5,
      vx: 0,
      vy: 0,
      speedRatio:
        sp.archetype === 'interceptor'
          ? params.enemySpeedRatio * 1.05
          : sp.archetype === 'warden'
            ? params.enemySpeedRatio * 0.88
            : params.enemySpeedRatio,
      path: [],
      explored: [],
      repathTimer: idx * 0.08,
      surgeState: 'patrol',
      surgeTimer: 0,
      wardenZoneTimer: 4.5 + idx * 1.2,
      wardenWindupTimer: 0,
      pendingZone: null,
    }));

    this.phase = 'playing';
    this.clearInputs();
    this.canvas.focus({ preventScroll: true });
    this.pushHud(true);
  }

  destroy(): void {
    this.disposed = true;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
    }
    this.resizeObserver?.disconnect();
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.clearInputs);
    document.removeEventListener('visibilitychange', this.onVisibilityChange);
    this.canvas.remove();
  }

  private createPlayerActor(slot: 1 | 2, spawn: GridPos, color: string): PlayerActor {
    return {
      slot,
      x: spawn.x + 0.5,
      y: spawn.y + 0.5,
      vx: 0,
      vy: 0,
      facingX: 1,
      facingY: 0,
      hp: 3,
      maxHp: 3,
      invulnTimer: 0,
      hitFlashTimer: 0,
      dashTimer: 0,
      dashCooldown: 0,
      dashMaxCooldown: 2.4,
      squashX: 1,
      squashY: 1,
      shardsCollected: 0,
      hitsTaken: 0,
      color,
      trail: [],
    };
  }

  private handleResize(host: HTMLElement): void {
    const rect = host.getBoundingClientRect();
    this.widthCss = Math.max(320, Math.floor(rect.width));
    this.heightCss = Math.max(240, Math.floor(rect.height));
    this.dpr = navigator.webdriver ? 1 : Math.min(2, window.devicePixelRatio || 1);
    this.canvas.width = Math.floor(this.widthCss * this.dpr);
    this.canvas.height = Math.floor(this.heightCss * this.dpr);
  }

  private clearInputs = (): void => {
    this.keysHeld.clear();
    this.dashBufferP1 = 0;
    this.dashBufferP2 = 0;
    this.touchMove.x = 0;
    this.touchMove.y = 0;
  };

  private onVisibilityChange = (): void => {
    if (document.hidden) {
      this.clearInputs();
    }
  };

  private onKeyDown = (e: KeyboardEvent): void => {
    if (this.phase !== 'playing') return;

    const code = e.code;
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(code)) {
      e.preventDefault();
    }

    if (!e.repeat) {
      if (code === 'Space') {
        this.dashBufferP1 = 0.13;
      } else if ((code === 'Enter' || code === 'Slash') && this.isLocalMulti) {
        this.dashBufferP2 = 0.13;
      } else if (code === 'ShiftLeft' || code === 'ShiftRight' || code === 'KeyV') {
        this.toggleAiSight();
      }
    }

    this.keysHeld.add(code);
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    this.keysHeld.delete(e.code);
  };

  private spawnParticles(x: number, y: number, count: number, color: string, speed = 2.6): void {
    for (let i = 0; i < count; i++) {
      const p = this.particles[this.particleCursor];
      this.particleCursor = (this.particleCursor + 1) % this.particles.length;
      const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.5;
      const spd = speed * (0.45 + Math.random() * 0.85);
      p.active = true;
      p.x = x;
      p.y = y;
      p.vx = Math.cos(angle) * spd;
      p.vy = Math.sin(angle) * spd;
      p.life = 0.35 + Math.random() * 0.25;
      p.maxLife = p.life;
      p.size = 2.5 + Math.random() * 2.5;
      p.color = color;
    }
  }

  private loop = (nowMs: number): void => {
    if (this.disposed) return;
    const t0 = performance.now();
    const rawDt = (nowMs - this.lastFrameMs) / 1000;
    this.lastFrameMs = nowMs;
    const dt = Math.min(Math.max(rawDt, 0.001), 0.05);
    this.animTime += dt;

    // Update particles & camera trauma in real dt even during hitstop
    this.updateParticles(dt);
    this.trauma = Math.max(0, this.trauma - dt * 1.9);

    if (this.phase === 'title') {
      if (!this.backdropPaused) {
        this.updateTitleDemo(dt);
        this.render();
      }
    } else if (this.phase === 'playing') {
      if (this.hitstopTimer > 0) {
        this.hitstopTimer = Math.max(0, this.hitstopTimer - dt);
      } else {
        this.updatePlaying(dt);
      }
      this.render();
      this.pushHud(false);
    } else {
      this.render();
    }

    const frameCostMs = performance.now() - t0;
    if (this.backdropPaused || frameCostMs > 12 || navigator.webdriver) {
      window.setTimeout(() => {
        if (!this.disposed) {
          this.rafId = requestAnimationFrame(this.loop);
        }
      }, this.backdropPaused ? 120 : navigator.webdriver ? 34 : 16);
    } else {
      this.rafId = requestAnimationFrame(this.loop);
    }
  };

  private updateParticles(dt: number): void {
    for (let i = 0; i < this.particles.length; i++) {
      const p = this.particles[i];
      if (!p.active) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 0.92;
      p.vy *= 0.92;
    }
  }

  private updateTitleDemo(dt: number): void {
    if (!this.titleMaze) return;
    this.titleStepAccum += dt;
    if (this.titleStepAccum < 0.22) return;
    this.titleStepAccum = 0;

    if (this.titleScoutPath.length > 1) {
      this.titleScoutPath.shift();
      this.titleScout = { ...this.titleScoutPath[0] };
    } else {
      this.titleScout = { ...this.titleMaze.start };
      this.titleScoutPath = astarPath(this.titleMaze.grid, this.titleScout, this.titleMaze.exit).path;
    }

    for (const e of this.titleEnemies) {
      const eCell = { x: Math.floor(e.x), y: Math.floor(e.y) };
      const res = astarPath(this.titleMaze.grid, eCell, this.titleScout);
      e.path = res.path;
      e.explored = res.explored;
      if (res.path.length > 1) {
        e.x = res.path[1].x + 0.5;
        e.y = res.path[1].y + 0.5;
      }
    }
  }

  private updatePlaying(dt: number): void {
    if (!this.maze || !this.player1) return;

    this.elapsedSec += dt;
    if (this.warningTimer > 0) {
      this.warningTimer -= dt;
      if (this.warningTimer <= 0) {
        this.warningText = null;
      }
    }

    if (this.timeLimitEnabled && this.elapsedSec >= this.timeLimitSec) {
      mazeAudio.playDefeat();
      this.callbacks.onPlayerFail('timeout', this.elapsedSec, this.player1.hitsTaken);
      return;
    }

    // Update lock zones
    for (let i = this.lockZones.length - 1; i >= 0; i--) {
      this.lockZones[i].ttl -= dt;
      if (this.lockZones[i].ttl <= 0) {
        this.lockZones.splice(i, 1);
      }
    }

    // Move Player 1
    const p1Input = this.readInputVector(1);
    this.dashBufferP1 = Math.max(0, this.dashBufferP1 - dt);
    this.updatePlayerActor(this.player1, p1Input.x, p1Input.y, this.dashBufferP1 > 0, dt);
    if (this.player1.dashTimer > 0) this.dashBufferP1 = 0;

    // Move Player 2 (Local Multiplayer)
    if (this.player2) {
      const p2Input = this.readInputVector(2);
      this.dashBufferP2 = Math.max(0, this.dashBufferP2 - dt);
      this.updatePlayerActor(this.player2, p2Input.x, p2Input.y, this.dashBufferP2 > 0, dt);
      if (this.player2.dashTimer > 0) this.dashBufferP2 = 0;
    }

    // Network sync for Online Multiplayer
    if (this.isOnlineMulti && this.callbacks.onNetworkMove) {
      this.networkSyncAccum += dt;
      if (this.networkSyncAccum >= 0.05) {
        this.networkSyncAccum = 0;
        this.callbacks.onNetworkMove(
          this.player1.x,
          this.player1.y,
          this.player1.vx,
          this.player1.vy,
          this.player1.hp,
          this.player1.shardsCollected
        );
      }
    }

    // Update AI Enemies
    this.updateEnemies(dt);

    // Check pickups, hazards, enemy collisions, and exit
    const players = this.player2 ? [this.player1, this.player2] : [this.player1];
    for (const p of players) {
      // Shards
      for (const shard of this.maze.shards) {
        if (!shard.collected) {
          const dx = p.x - (shard.x + 0.5);
          const dy = p.y - (shard.y + 0.5);
          if (dx * dx + dy * dy < 0.36) {
            shard.collected = true;
            p.shardsCollected += 1;
            p.dashCooldown = Math.max(0, p.dashCooldown - 0.8);
            this.score += 150;
            mazeAudio.playShard();
            this.spawnParticles(shard.x + 0.5, shard.y + 0.5, 14, '#FDE68A', 3.4);
            this.callbacks.onShardCollected?.(shard.id, p.slot);
          }
        }
      }

      // Spike hazards
      if (p.invulnTimer <= 0 && p.dashTimer <= 0) {
        for (const hz of this.maze.hazards) {
          if (hz.type === 'spike' && this.isSpikeActive(hz)) {
            const dx = p.x - (hz.x + 0.5);
            const dy = p.y - (hz.y + 0.5);
            if (dx * dx + dy * dy < 0.24) {
              this.damagePlayer(p, hz.x + 0.5, hz.y + 0.5, 'Spike Trap!');
              break;
            }
          }
        }
      }

      // Enemy collisions
      if (p.invulnTimer <= 0 && p.dashTimer <= 0) {
        for (const enemy of this.enemies) {
          const dx = p.x - enemy.x;
          const dy = p.y - enemy.y;
          if (dx * dx + dy * dy < 0.34) {
            const label =
              enemy.archetype === 'stalker'
                ? 'Stalker Strike!'
                : enemy.archetype === 'interceptor'
                  ? 'Interceptor Ambush!'
                  : 'Warden Impact!';
            this.damagePlayer(p, enemy.x, enemy.y, label);
            enemy.surgeState = 'recover';
            enemy.surgeTimer = 1.35;
            const pushDx = enemy.x - p.x;
            const pushDy = enemy.y - p.y;
            const pushLen = Math.max(0.01, Math.hypot(pushDx, pushDy));
            this.moveCircleInMaze(enemy, 0.26, (pushDx / pushLen) * 0.4, (pushDy / pushLen) * 0.4);
            break;
          }
        }
      }

      // Exit check
      const exDx = p.x - (this.maze.exit.x + 0.5);
      const exDy = p.y - (this.maze.exit.y + 0.5);
      if (exDx * exDx + exDy * exDy < 0.34) {
        mazeAudio.playVictory();
        this.spawnParticles(this.maze.exit.x + 0.5, this.maze.exit.y + 0.5, 28, '#F59E0B', 4.5);
        this.callbacks.onPlayerWin(p.slot, this.elapsedSec, p.hitsTaken, p.shardsCollected);
        return;
      }
    }

    // Check defeat condition
    if (this.player1.hp <= 0 && (!this.player2 || this.player2.hp <= 0)) {
      mazeAudio.playDefeat();
      this.callbacks.onPlayerFail('caught', this.elapsedSec, this.player1.hitsTaken);
      return;
    }
    if (this.isLocalMulti && this.player2) {
      if (this.player1.hp <= 0) {
        mazeAudio.playVictory();
        this.callbacks.onPlayerWin(2, this.elapsedSec, this.player2.hitsTaken, this.player2.shardsCollected);
        return;
      }
      if (this.player2.hp <= 0) {
        mazeAudio.playVictory();
        this.callbacks.onPlayerWin(1, this.elapsedSec, this.player1.hitsTaken, this.player1.shardsCollected);
        return;
      }
    }
  }

  private readInputVector(slot: 1 | 2): { x: number; y: number } {
    let x = 0;
    let y = 0;

    if (slot === 1) {
      if (this.keysHeld.has('KeyA') || (!this.isLocalMulti && this.keysHeld.has('ArrowLeft'))) x -= 1;
      if (this.keysHeld.has('KeyD') || (!this.isLocalMulti && this.keysHeld.has('ArrowRight'))) x += 1;
      if (this.keysHeld.has('KeyW') || (!this.isLocalMulti && this.keysHeld.has('ArrowUp'))) y -= 1;
      if (this.keysHeld.has('KeyS') || (!this.isLocalMulti && this.keysHeld.has('ArrowDown'))) y += 1;
      if (x === 0 && y === 0) {
        x = this.touchMove.x;
        y = this.touchMove.y;
      }
    } else {
      if (this.keysHeld.has('ArrowLeft')) x -= 1;
      if (this.keysHeld.has('ArrowRight')) x += 1;
      if (this.keysHeld.has('ArrowUp')) y -= 1;
      if (this.keysHeld.has('ArrowDown')) y += 1;
    }

    const len = Math.hypot(x, y);
    if (len > 1) {
      x /= len;
      y /= len;
    }
    return { x, y };
  }

  private isSpikeActive(hz: { phaseOffset: number; period: number }): boolean {
    const t = (this.elapsedSec + hz.phaseOffset) % hz.period;
    return t >= hz.period - 1.1;
  }

  private isSpikeWarning(hz: { phaseOffset: number; period: number }): boolean {
    const t = (this.elapsedSec + hz.phaseOffset) % hz.period;
    return t >= hz.period - 1.7 && t < hz.period - 1.1;
  }

  private updatePlayerActor(
    p: PlayerActor,
    ix: number,
    iy: number,
    wantsDash: boolean,
    dt: number
  ): void {
    if (!this.maze || p.hp <= 0) return;

    p.invulnTimer = Math.max(0, p.invulnTimer - dt);
    p.hitFlashTimer = Math.max(0, p.hitFlashTimer - dt);
    p.dashCooldown = Math.max(0, p.dashCooldown - dt);
    p.dashTimer = Math.max(0, p.dashTimer - dt);

    // Exponentially damp squash/stretch back to 1
    p.squashX += (1 - p.squashX) * Math.min(1, dt * 14);
    p.squashY += (1 - p.squashY) * Math.min(1, dt * 14);

    if (ix !== 0 || iy !== 0) {
      p.facingX = ix;
      p.facingY = iy;
      mazeAudio.playFootstep();
    }

    if (wantsDash && p.dashCooldown <= 0 && p.dashTimer <= 0) {
      p.dashTimer = 0.22;
      p.dashCooldown = p.dashMaxCooldown;
      p.squashX = 1.28;
      p.squashY = 0.76;
      mazeAudio.playDash();
      this.spawnParticles(p.x, p.y, 10, p.color, 3.2);
    }

    let speed = 5.4;
    if (p.dashTimer > 0) {
      speed = 11.4;
    } else {
      // Check slow pads or warden lock zones
      const cx = Math.floor(p.x);
      const cy = Math.floor(p.y);
      const onSlowPad = this.maze.hazards.some(
        (h) => h.type === 'slow_pad' && h.x === cx && h.y === cy
      );
      const onLockZone = this.lockZones.some((z) => z.x === cx && z.y === cy);
      if (onSlowPad || onLockZone) {
        speed *= 0.56;
      }
    }

    const moveX = p.dashTimer > 0 && ix === 0 && iy === 0 ? p.facingX : ix;
    const moveY = p.dashTimer > 0 && ix === 0 && iy === 0 ? p.facingY : iy;

    p.vx = moveX * speed;
    p.vy = moveY * speed;

    this.moveCircleInMaze(p, 0.28, p.vx * dt, p.vy * dt);

    if (p.dashTimer > 0 || Math.hypot(p.vx, p.vy) > 1.5) {
      p.trail.push({ x: p.x, y: p.y, alpha: p.dashTimer > 0 ? 0.65 : 0.25 });
      if (p.trail.length > 10) p.trail.shift();
    }
    for (let i = p.trail.length - 1; i >= 0; i--) {
      p.trail[i].alpha -= dt * 2.2;
      if (p.trail[i].alpha <= 0) p.trail.splice(i, 1);
    }
  }

  private damagePlayer(p: PlayerActor, sourceX: number, sourceY: number, label: string): void {
    p.hp = Math.max(0, p.hp - 1);
    p.hitsTaken += 1;
    p.invulnTimer = 1.35;
    p.hitFlashTimer = 0.08;
    p.squashX = 0.72;
    p.squashY = 1.32;
    this.hitstopTimer = 0.055;
    this.trauma = Math.min(1, this.trauma + 0.65);
    this.warningText = label;
    this.warningTimer = 1.4;

    const dx = p.x - sourceX;
    const dy = p.y - sourceY;
    const len = Math.max(0.01, Math.hypot(dx, dy));
    this.moveCircleInMaze(p, 0.28, (dx / len) * 0.45, (dy / len) * 0.45);

    mazeAudio.playHit();
    this.spawnParticles(p.x, p.y, 18, '#EF4444', 4.2);
    this.pushHud(true);
  }

  private moveCircleInMaze(pos: { x: number; y: number }, radius: number, dx: number, dy: number): void {
    if (!this.maze) return;
    const grid = this.maze.grid;

    // Resolve X axis
    const nextX = pos.x + dx;
    if (!this.collidesWall(grid, nextX, pos.y, radius)) {
      pos.x = nextX;
    } else if (dx !== 0) {
      // Corner slide nudge vertically if near corridor center
      const cellY = Math.floor(pos.y);
      const offsetY = pos.y - (cellY + 0.5);
      if (Math.abs(offsetY) > 0.08 && Math.abs(offsetY) < 0.45) {
        const nudge = -Math.sign(offsetY) * Math.min(Math.abs(dx), 0.12);
        if (!this.collidesWall(grid, pos.x, pos.y + nudge, radius)) {
          pos.y += nudge;
        }
      }
    }

    // Resolve Y axis
    const nextY = pos.y + dy;
    if (!this.collidesWall(grid, pos.x, nextY, radius)) {
      pos.y = nextY;
    } else if (dy !== 0) {
      const cellX = Math.floor(pos.x);
      const offsetX = pos.x - (cellX + 0.5);
      if (Math.abs(offsetX) > 0.08 && Math.abs(offsetX) < 0.45) {
        const nudge = -Math.sign(offsetX) * Math.min(Math.abs(dy), 0.12);
        if (!this.collidesWall(grid, pos.x + nudge, pos.y, radius)) {
          pos.x += nudge;
        }
      }
    }
  }

  private collidesWall(grid: number[][], x: number, y: number, r: number): boolean {
    const minX = Math.floor(x - r);
    const maxX = Math.floor(x + r);
    const minY = Math.floor(y - r);
    const maxY = Math.floor(y + r);

    for (let gy = minY; gy <= maxY; gy++) {
      for (let gx = minX; gx <= maxX; gx++) {
        if (!isWalkable(grid, gx, gy)) {
          const closestX = Math.max(gx, Math.min(x, gx + 1));
          const closestY = Math.max(gy, Math.min(y, gy + 1));
          const distSq = (x - closestX) ** 2 + (y - closestY) ** 2;
          if (distSq < r * r) return true;
        }
      }
    }
    return false;
  }

  private updateEnemies(dt: number): void {
    if (!this.maze || !this.player1) return;
    const grid = this.maze.grid;
    const stalkerCells: GridPos[] = [];

    for (const e of this.enemies) {
      if (e.archetype === 'stalker') {
        stalkerCells.push({ x: Math.floor(e.x), y: Math.floor(e.y) });
      }
    }

    for (const enemy of this.enemies) {
      // Pick closest living player
      let targetPlayer = this.player1;
      if (this.player2 && this.player2.hp > 0) {
        const d1 = Math.hypot(this.player1.x - enemy.x, this.player1.y - enemy.y);
        const d2 = Math.hypot(this.player2.x - enemy.x, this.player2.y - enemy.y);
        if (this.player1.hp <= 0 || d2 < d1) targetPlayer = this.player2;
      }

      const enemyCell = { x: Math.floor(enemy.x), y: Math.floor(enemy.y) };
      const playerCell = { x: Math.floor(targetPlayer.x), y: Math.floor(targetPlayer.y) };

      // Archetype-specific telegraphs & abilities
      if (enemy.archetype === 'stalker') {
        if (enemy.surgeState === 'patrol') {
          const dist = Math.hypot(targetPlayer.x - enemy.x, targetPlayer.y - enemy.y);
          if (dist <= 5.5 && hasLineOfSight(grid, enemyCell, playerCell)) {
            enemy.surgeState = 'windup';
            enemy.surgeTimer = 0.48;
            mazeAudio.playWarning();
          }
        } else if (enemy.surgeState === 'windup') {
          enemy.surgeTimer -= dt;
          if (enemy.surgeTimer <= 0) {
            enemy.surgeState = 'surge';
            enemy.surgeTimer = 1.15;
            this.spawnParticles(enemy.x, enemy.y, 8, '#EF4444', 2.8);
          }
        } else if (enemy.surgeState === 'surge') {
          enemy.surgeTimer -= dt;
          if (enemy.surgeTimer <= 0) {
            enemy.surgeState = 'recover';
            enemy.surgeTimer = 1.8;
          }
        } else if (enemy.surgeState === 'recover') {
          enemy.surgeTimer -= dt;
          if (enemy.surgeTimer <= 0) {
            enemy.surgeState = 'patrol';
          }
        }
      } else if (enemy.archetype === 'warden') {
        if (enemy.wardenWindupTimer > 0) {
          enemy.wardenWindupTimer -= dt;
          if (enemy.wardenWindupTimer <= 0 && enemy.pendingZone) {
            this.lockZones.push({
              x: enemy.pendingZone.x,
              y: enemy.pendingZone.y,
              ttl: 3.8,
              maxTtl: 3.8,
            });
            this.spawnParticles(enemy.pendingZone.x + 0.5, enemy.pendingZone.y + 0.5, 10, '#8B5CF6', 2.4);
            enemy.pendingZone = null;
          }
        } else {
          enemy.wardenZoneTimer -= dt;
          if (enemy.wardenZoneTimer <= 0) {
            enemy.wardenZoneTimer = 6.2;
            enemy.wardenWindupTimer = 0.72;
            enemy.pendingZone = { ...enemyCell };
            mazeAudio.playWarning();
          }
        }
      }

      // Recompute path periodically via A*
      enemy.repathTimer -= dt;
      if (enemy.repathTimer <= 0) {
        enemy.repathTimer = enemy.archetype === 'stalker' ? 0.22 : 0.3;

        let goalCell = playerCell;
        let penaltyMap: Map<string, number> | undefined;

        if (enemy.archetype === 'interceptor') {
          const dir = {
            x: Math.round(targetPlayer.facingX),
            y: Math.round(targetPlayer.facingY),
          };
          goalCell = computeInterceptTarget(grid, playerCell, dir, enemyCell, 4);
          if (stalkerCells.length > 0) {
            penaltyMap = new Map<string, number>();
            for (const sc of stalkerCells) {
              penaltyMap.set(posKey(sc.x, sc.y), 10);
            }
          }
        } else if (enemy.archetype === 'warden') {
          goalCell = findWardenPatrolTarget(grid, playerCell, this.maze.exit, enemyCell);
        }

        const res = astarPath(grid, enemyCell, goalCell, { penaltyMap });
        enemy.path = res.path;
        enemy.explored = res.explored;
      }

      // Follow next A* waypoint
      let targetX = targetPlayer.x;
      let targetY = targetPlayer.y;
      if (enemy.path.length > 1) {
        const nextCell = enemy.path[1];
        targetX = nextCell.x + 0.5;
        targetY = nextCell.y + 0.5;
        // Advance immediately if already centered on path[1]
        if (Math.hypot(targetX - enemy.x, targetY - enemy.y) < 0.14 && enemy.path.length > 2) {
          targetX = enemy.path[2].x + 0.5;
          targetY = enemy.path[2].y + 0.5;
        }
      }

      const dx = targetX - enemy.x;
      const dy = targetY - enemy.y;
      const len = Math.hypot(dx, dy);

      const baseSpeed = 5.4 * enemy.speedRatio;
      const mult =
        enemy.surgeState === 'windup'
          ? 0.25
          : enemy.surgeState === 'surge'
            ? 1.32
            : enemy.surgeState === 'recover'
              ? 0.85
              : 1.0;

      if (len > 0.01) {
        const spd = baseSpeed * mult;
        enemy.vx = (dx / len) * spd;
        enemy.vy = (dy / len) * spd;
        this.moveCircleInMaze(enemy, 0.26, enemy.vx * dt, enemy.vy * dt);
      }
    }
  }

  private pushHud(force: boolean): void {
    if (!this.player1 || !this.maze) return;
    const dashReadyRatio = Math.max(
      0,
      Math.min(1, 1 - this.player1.dashCooldown / this.player1.dashMaxCooldown)
    );
    if (this.dashBarElement) {
      this.dashBarElement.style.transform = `scaleX(${dashReadyRatio})`;
    }

    const remInt = Math.ceil(Math.max(0, this.timeLimitSec - this.elapsedSec));
    const elapInt = Math.floor(this.elapsedSec);
    const p2Hp = this.player2?.hp ?? this.remoteOpponent?.hp ?? 0;
    const shards = this.player1.shardsCollected + (this.player2?.shardsCollected ?? 0);
    const hudKey = `${elapInt}|${remInt}|${this.player1.hp}|${p2Hp}|${Math.round(this.score)}|${shards}|${this.aiSight}|${this.warningText ?? ''}`;

    if (!force && hudKey === this.lastHudKey) return;
    this.lastHudKey = hudKey;

    this.callbacks.onHudUpdate({
      elapsedSec: elapInt,
      remainingSec: remInt,
      hp: this.player1.hp,
      maxHp: this.player1.maxHp,
      p2Hp,
      score: Math.round(this.score),
      shardsCollected: shards,
      totalShards: this.maze.shards.length,
      dashReadyRatio,
      aiSight: this.aiSight,
      warningText: this.warningText,
    });
  }

  private render(): void {
    const ctx = this.ctx;
    ctx.save();
    ctx.scale(this.dpr, this.dpr);

    const w = this.widthCss;
    const h = this.heightCss;

    // Deep obsidian backdrop
    ctx.fillStyle = '#0D1117';
    ctx.fillRect(0, 0, w, h);

    const activeMaze = this.phase === 'title' ? this.titleMaze : this.maze;
    if (!activeMaze) {
      ctx.restore();
      return;
    }

    // Compute layout transform so maze fills the viewport comfortably with HUD safe margins
    const padX = this.phase === 'title' ? 24 : 36;
    const padTop = this.phase === 'title' ? 24 : 74;
    const padBottom = this.phase === 'title' ? 24 : 62;
    const availW = Math.max(200, w - padX * 2);
    const availH = Math.max(180, h - padTop - padBottom);
    const tile = Math.max(16, Math.min(64, Math.min(availW / activeMaze.width, availH / activeMaze.height)));

    const shakeMag = this.trauma * this.trauma * 10;
    const shakeX = shakeMag > 0.1 ? (Math.random() - 0.5) * 2 * shakeMag : 0;
    const shakeY = shakeMag > 0.1 ? (Math.random() - 0.5) * 2 * shakeMag : 0;

    let originX = Math.floor((w - activeMaze.width * tile) * 0.5) + shakeX;
    let originY = Math.floor(padTop + (availH - activeMaze.height * tile) * 0.5) + shakeY;

    if (this.phase === 'title') {
      // Shift live demo maze slightly right to preserve 35-40% calm left space for Title Lockup
      const shiftX = w > 900 ? Math.min(w * 0.14, 180) : 0;
      originX = Math.floor((w - activeMaze.width * tile) * 0.5 + shiftX);
      originY = Math.floor((h - activeMaze.height * tile) * 0.5);
    }

    ctx.save();
    ctx.translate(originX, originY);

    // 1. Blit cached floor grid + beveled basalt walls in one drawImage call
    const cacheKey = `${activeMaze.seed}-${activeMaze.width}x${activeMaze.height}-${tile.toFixed(2)}`;
    if (!this.staticLayer || this.staticLayerKey !== cacheKey) {
      this.buildStaticLayer(activeMaze, tile);
      this.staticLayerKey = cacheKey;
    }
    if (this.staticLayer) {
      ctx.drawImage(this.staticLayer, 0, 0);
    }

    // 2. AI Sight overlay (explored A* nodes + paths)
    const showOverlay = this.phase === 'title' || this.aiSight;
    const overlayEnemies = this.phase === 'title' ? this.titleEnemies : this.enemies;
    if (showOverlay) {
      for (const e of overlayEnemies) {
        const baseColor =
          e.archetype === 'stalker'
            ? 'rgba(239, 68, 68, 0.10)'
            : e.archetype === 'interceptor'
              ? 'rgba(249, 115, 22, 0.10)'
              : 'rgba(139, 92, 246, 0.10)';
        ctx.fillStyle = baseColor;
        for (const cell of e.explored) {
          ctx.fillRect(cell.x * tile + 2, cell.y * tile + 2, tile - 4, tile - 4);
        }

        if (e.path.length > 1) {
          ctx.beginPath();
          ctx.strokeStyle =
            e.archetype === 'stalker'
              ? 'rgba(239, 68, 68, 0.58)'
              : e.archetype === 'interceptor'
                ? 'rgba(249, 115, 22, 0.58)'
                : 'rgba(139, 92, 246, 0.58)';
          ctx.lineWidth = Math.max(2, tile * 0.09);
          ctx.setLineDash(e.archetype === 'interceptor' ? [5, 4] : []);
          e.path.forEach((pt, idx) => {
            const px = (pt.x + 0.5) * tile;
            const py = (pt.y + 0.5) * tile;
            if (idx === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          });
          ctx.stroke();
          ctx.setLineDash([]);
        }
      }
    }

    // 3. Hazards & Warden Lock Zones
    for (const hz of activeMaze.hazards) {
      const cx = (hz.x + 0.5) * tile;
      const cy = (hz.y + 0.5) * tile;
      if (hz.type === 'slow_pad') {
        ctx.fillStyle = 'rgba(56, 189, 248, 0.18)';
        ctx.fillRect(hz.x * tile + 3, hz.y * tile + 3, tile - 6, tile - 6);
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.55)';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(hz.x * tile + 4, hz.y * tile + 4, tile - 8, tile - 8);
      } else {
        const active = this.phase === 'playing' && this.isSpikeActive(hz);
        const warning = this.phase === 'playing' && this.isSpikeWarning(hz);
        ctx.fillStyle = active
          ? 'rgba(239, 68, 68, 0.38)'
          : warning
            ? 'rgba(245, 158, 11, 0.3)'
            : 'rgba(100, 116, 139, 0.16)';
        ctx.fillRect(hz.x * tile + 4, hz.y * tile + 4, tile - 8, tile - 8);

        if (active) {
          ctx.fillStyle = '#F87171';
          const r = tile * 0.12;
          ctx.beginPath();
          ctx.arc(cx - r, cy - r, r * 0.7, 0, Math.PI * 2);
          ctx.arc(cx + r, cy - r, r * 0.7, 0, Math.PI * 2);
          ctx.arc(cx - r, cy + r, r * 0.7, 0, Math.PI * 2);
          ctx.arc(cx + r, cy + r, r * 0.7, 0, Math.PI * 2);
          ctx.fill();
        } else if (warning) {
          ctx.strokeStyle = '#F59E0B';
          ctx.lineWidth = 2;
          ctx.strokeRect(hz.x * tile + 5, hz.y * tile + 5, tile - 10, tile - 10);
        }
      }
    }

    for (const lz of this.lockZones) {
      const alpha = Math.min(0.45, (lz.ttl / lz.maxTtl) * 0.5);
      ctx.fillStyle = `rgba(139, 92, 246, ${alpha})`;
      ctx.fillRect(lz.x * tile + 2, lz.y * tile + 2, tile - 4, tile - 4);
      ctx.strokeStyle = 'rgba(167, 139, 250, 0.8)';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(lz.x * tile + 3, lz.y * tile + 3, tile - 6, tile - 6);
    }

    // 4. Exit Portal (Gilded Astrolabe Beacon)
    const ex = (activeMaze.exit.x + 0.5) * tile;
    const ey = (activeMaze.exit.y + 0.5) * tile;
    const pulse = 1 + Math.sin(this.animTime * 4) * 0.1;
    ctx.fillStyle = 'rgba(245, 158, 11, 0.14)';
    ctx.beginPath();
    ctx.arc(ex, ey, tile * 0.65, 0, Math.PI * 2);
    ctx.fill();

    ctx.save();
    ctx.translate(ex, ey);
    ctx.rotate(this.animTime * 1.4);
    ctx.strokeStyle = '#F59E0B';
    ctx.lineWidth = 2;
    const er = tile * 0.34 * pulse;
    ctx.strokeRect(-er, -er, er * 2, er * 2);
    ctx.rotate(Math.PI / 4);
    ctx.strokeStyle = '#FDE68A';
    ctx.strokeRect(-er * 0.72, -er * 0.72, er * 1.44, er * 1.44);
    ctx.restore();

    // 5. Chrono Shards
    for (const shard of activeMaze.shards) {
      if (shard.collected) continue;
      const sx = (shard.x + 0.5) * tile;
      const sy = (shard.y + 0.5) * tile + Math.sin(this.animTime * 4 + shard.x) * (tile * 0.06);
      const sr = tile * 0.22;
      ctx.fillStyle = '#FDE68A';
      ctx.beginPath();
      ctx.moveTo(sx, sy - sr);
      ctx.lineTo(sx + sr * 0.75, sy);
      ctx.lineTo(sx, sy + sr);
      ctx.lineTo(sx - sr * 0.75, sy);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#F59E0B';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }

    // 7. Actors
    if (this.phase === 'title') {
      // Render Title demo scout + hunters
      this.drawScoutMarker(ctx, this.titleScout.x + 0.5, this.titleScout.y + 0.5, tile, '#10B981');
      for (const e of this.titleEnemies) {
        this.drawEnemyActor(ctx, e, tile);
      }
    } else {
      if (this.remoteOpponent) {
        this.drawRemoteOpponent(ctx, this.remoteOpponent, tile);
      }
      if (this.player2 && this.player2.hp > 0) {
        this.drawPlayerActor(ctx, this.player2, tile);
      }
      if (this.player1 && this.player1.hp > 0) {
        this.drawPlayerActor(ctx, this.player1, tile);
      }
      for (const enemy of this.enemies) {
        this.drawEnemyActor(ctx, enemy, tile);
      }
    }

    // 8. Pooled Particles
    for (let i = 0; i < this.particles.length; i++) {
      const p = this.particles[i];
      if (!p.active) continue;
      ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x * tile, p.y * tile, p.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    ctx.restore();

    // Subtle negative-space vignette on Title Screen so left title lockup always reads effortlessly
    if (this.phase === 'title') {
      const vig = ctx.createLinearGradient(0, 0, w * 0.65, 0);
      vig.addColorStop(0, 'rgba(13, 17, 23, 0.94)');
      vig.addColorStop(0.55, 'rgba(13, 17, 23, 0.78)');
      vig.addColorStop(1, 'rgba(13, 17, 23, 0.18)');
      ctx.fillStyle = vig;
      ctx.fillRect(0, 0, w, h);
    }

    ctx.restore();
  }

  private buildStaticLayer(maze: MazeData, tile: number): void {
    const off = this.staticLayer ?? document.createElement('canvas');
    off.width = Math.ceil(maze.width * tile);
    off.height = Math.ceil(maze.height * tile);
    const octx = off.getContext('2d');
    if (!octx) return;

    octx.fillStyle = '#121821';
    octx.fillRect(0, 0, off.width, off.height);

    octx.strokeStyle = 'rgba(148, 163, 184, 0.06)';
    octx.lineWidth = 1;
    for (let y = 0; y < maze.height; y++) {
      for (let x = 0; x < maze.width; x++) {
        if (maze.grid[y][x] === 0) {
          octx.strokeRect(x * tile + 0.5, y * tile + 0.5, tile - 1, tile - 1);
        } else {
          const wx = x * tile;
          const wy = y * tile;
          octx.fillStyle = '#18202B';
          octx.fillRect(wx, wy, tile + 0.5, tile + 0.5);
          octx.fillStyle = '#253142';
          octx.fillRect(wx + 1.5, wy + 1.5, tile - 3, tile - 5);
          octx.fillStyle = '#324156';
          octx.fillRect(wx + 1.5, wy + 1.5, tile - 3, 2);
        }
      }
    }
    this.staticLayer = off;
  }

  private drawScoutMarker(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    tile: number,
    color: string
  ): void {
    const px = x * tile;
    const py = y * tile;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(px, py, tile * 0.28, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#ECFDF5';
    ctx.lineWidth = 2;
    ctx.stroke();
  }

  private drawRemoteOpponent(
    ctx: CanvasRenderingContext2D,
    opp: RemoteOpponentView,
    tile: number
  ): void {
    const px = opp.x * tile;
    const py = opp.y * tile;
    ctx.save();
    ctx.fillStyle = '#38BDF8';
    ctx.beginPath();
    ctx.arc(px, py, tile * 0.27, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#E0F2FE';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.font = '600 11px "Plus Jakarta Sans", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#BAE6FD';
    ctx.fillText(opp.name, px, py - tile * 0.4);
    ctx.restore();
  }

  private drawPlayerActor(ctx: CanvasRenderingContext2D, p: PlayerActor, tile: number): void {
    // Trail
    for (const tr of p.trail) {
      ctx.fillStyle = p.color;
      ctx.globalAlpha = tr.alpha * 0.45;
      ctx.beginPath();
      ctx.arc(tr.x * tile, tr.y * tile, tile * 0.2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    if (p.invulnTimer > 0 && Math.floor(p.invulnTimer * 16) % 2 === 0) {
      ctx.globalAlpha = 0.45;
    }

    const px = p.x * tile;
    const py = p.y * tile;
    const angle = Math.atan2(p.facingY, p.facingX);

    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(angle);
    ctx.scale(p.squashX, p.squashY);

    const r = tile * 0.3;
    ctx.fillStyle = p.hitFlashTimer > 0 ? '#FFFFFF' : p.color;
    ctx.beginPath();
    ctx.moveTo(r * 1.15, 0);
    ctx.lineTo(-r * 0.78, -r * 0.82);
    ctx.lineTo(-r * 0.42, 0);
    ctx.lineTo(-r * 0.78, r * 0.82);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = '#ECFDF5';
    ctx.lineWidth = 1.8;
    ctx.stroke();
    ctx.restore();
    ctx.globalAlpha = 1;
  }

  private drawEnemyActor(ctx: CanvasRenderingContext2D, e: EnemyActor, tile: number): void {
    const px = e.x * tile;
    const py = e.y * tile;
    const r = tile * 0.3;

    // Warden windup ring telegraph
    if (e.archetype === 'warden' && e.wardenWindupTimer > 0 && e.pendingZone) {
      const zx = (e.pendingZone.x + 0.5) * tile;
      const zy = (e.pendingZone.y + 0.5) * tile;
      const progress = 1 - e.wardenWindupTimer / 0.72;
      ctx.strokeStyle = '#A78BFA';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(zx, zy, tile * (0.25 + progress * 0.38), 0, Math.PI * 2);
      ctx.stroke();
    }

    // Stalker windup lock-on telegraph
    if (e.archetype === 'stalker' && e.surgeState === 'windup') {
      ctx.strokeStyle = '#FCA5A5';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(px, py, r * 1.55, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.save();
    ctx.translate(px, py);
    if (e.archetype === 'stalker') {
      ctx.fillStyle = e.surgeState === 'surge' ? '#FCA5A5' : '#EF4444';
      ctx.beginPath();
      ctx.moveTo(0, -r);
      ctx.lineTo(r * 0.9, 0);
      ctx.lineTo(0, r);
      ctx.lineTo(-r * 0.9, 0);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#FEE2E2';
      ctx.lineWidth = 1.6;
      ctx.stroke();
    } else if (e.archetype === 'interceptor') {
      const ang = Math.atan2(e.vy, e.vx);
      ctx.rotate(ang);
      ctx.fillStyle = '#F97316';
      ctx.beginPath();
      ctx.moveTo(r * 1.05, 0);
      ctx.lineTo(-r * 0.85, -r * 0.75);
      ctx.lineTo(-r * 0.3, 0);
      ctx.lineTo(-r * 0.85, r * 0.75);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#FFEDD5';
      ctx.lineWidth = 1.6;
      ctx.stroke();
    } else {
      ctx.fillStyle = '#8B5CF6';
      ctx.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = (Math.PI / 3) * i + this.animTime * 0.8;
        const vx = Math.cos(a) * r;
        const vy = Math.sin(a) * r;
        if (i === 0) ctx.moveTo(vx, vy);
        else ctx.lineTo(vx, vy);
      }
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#EDE9FE';
      ctx.lineWidth = 1.6;
      ctx.stroke();
    }
    ctx.restore();
  }
}
