import { useCallback, useEffect, useRef, useState } from 'react';
import { CustomMazeModal } from './components/CustomMazeModal';
import { GameHud } from './components/GameHud';
import { GameModals } from './components/GameModals';
import { LeaderboardModal } from './components/LeaderboardModal';
import { MultiplayerModal } from './components/MultiplayerModal';
import { TitleOverlay } from './components/TitleOverlay';
import {
  adaptDifficulty,
  calculateLevelScore,
  createInitialAdaptiveProfile,
  getLevelParams,
  getTierLabel,
} from './game/adaptive';
import { mazeAudio } from './game/audio';
import { HudSnapshot, MazeCanvasEngine } from './game/engine';
import { generateMaze } from './game/maze';
import { OnlineMultiplayerClient, OnlineRoomState } from './game/multiplayer';
import { randomSeedString } from './game/rng';
import {
  AdaptiveProfile,
  AdaptiveRunRecord,
  CustomMazeConfig,
  GamePhase,
  LevelParams,
  MazeData,
  PlayMode,
} from './game/types';

const INITIAL_HUD: HudSnapshot = {
  elapsedSec: 0,
  remainingSec: 45,
  hp: 3,
  maxHp: 3,
  p2Hp: 0,
  score: 0,
  shardsCollected: 0,
  totalShards: 0,
  dashReadyRatio: 1,
  aiSight: false,
  warningText: null,
};

export default function App() {
  const canvasHostRef = useRef<HTMLDivElement | null>(null);
  const dashBarRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<MazeCanvasEngine | null>(null);
  const mpClientRef = useRef<OnlineMultiplayerClient | null>(null);

  const [phase, setPhase] = useState<GamePhase>('title');
  const [mode, setMode] = useState<PlayMode>('adaptive');
  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [muted, setMuted] = useState(false);

  const [profile, setProfile] = useState<AdaptiveProfile>(() => createInitialAdaptiveProfile());
  const [currentParams, setCurrentParams] = useState<LevelParams>(() =>
    getLevelParams(createInitialAdaptiveProfile())
  );
  const [lastRecord, setLastRecord] = useState<AdaptiveRunRecord | null>(null);
  const [totalScore, setTotalScore] = useState(0);
  const [clearTimeSec, setClearTimeSec] = useState(0);
  const [hitsTaken, setHitsTaken] = useState(0);
  const [failReason, setFailReason] = useState<'caught' | 'timeout' | null>(null);
  const [winnerMessage, setWinnerMessage] = useState<string | null>(null);
  const [timeLimitEnabled, setTimeLimitEnabled] = useState(true);

  const [lastCustomConfig, setLastCustomConfig] = useState<CustomMazeConfig | null>(null);
  const [lastLocalSize, setLastLocalSize] = useState<'small' | 'medium' | 'large'>('medium');

  const [customOpen, setCustomOpen] = useState(false);
  const [multiOpen, setMultiOpen] = useState(false);
  const [leaderboardOpen, setLeaderboardOpen] = useState(false);

  const [roomState, setRoomState] = useState<OnlineRoomState | null>(null);
  const [mySlot, setMySlot] = useState<1 | 2 | null>(null);
  const [roomError, setRoomError] = useState<string | null>(null);
  const [connecting, setConnecting] = useState(false);

  // Refs to keep engine callbacks fresh without re-mounting canvas
  const roomStateRef = useRef<OnlineRoomState | null>(null);
  roomStateRef.current = roomState;

  const stateRef = useRef({
    phase,
    mode,
    profile,
    currentParams,
    totalScore,
    mySlot,
  });
  stateRef.current = {
    phase,
    mode,
    profile,
    currentParams,
    totalScore,
    mySlot,
  };

  useEffect(() => {
    document.body.dataset.state =
      phase === 'victory' || phase === 'gameover' ? 'gameover' : phase;
    engineRef.current?.setPhase(phase);
    engineRef.current?.setBackdropPaused(
      phase !== 'playing' && (phase !== 'title' || customOpen || multiOpen || leaderboardOpen)
    );
  }, [phase, customOpen, multiOpen, leaderboardOpen]);

  const launchAdaptiveLevel = useCallback(
    (targetProfile: AdaptiveProfile, carriedScore: number) => {
      const params = getLevelParams(targetProfile);
      const maze = generateMaze({
        cols: params.cols,
        rows: params.rows,
        seed: `ADAPT-${targetProfile.level}-${randomSeedString()}`,
        algorithm: params.algorithm,
        braidFactor: params.braidFactor,
        enemies: params.enemies,
        hazardCount: params.hazardCount,
        shardCount: params.shardCount,
      });

      setCurrentParams(params);
      setTimeLimitEnabled(true);
      setFailReason(null);
      setWinnerMessage(null);
      (document.activeElement as HTMLElement | null)?.blur?.();

      engineRef.current?.startLevel({
        maze,
        enemySpeedRatio: params.enemySpeedRatio,
        timeLimitSec: params.timeLimitSec,
        timeLimitEnabled: true,
        startingScore: carriedScore,
        aiSight: false,
        isLocalMulti: false,
        isOnlineMulti: false,
      });
      setPhase('playing');
    },
    []
  );

  const startAdaptiveRun = useCallback(() => {
    const fresh = createInitialAdaptiveProfile();
    setProfile(fresh);
    setLastRecord(null);
    setTotalScore(0);
    setMode('adaptive');
    setCustomOpen(false);
    setMultiOpen(false);
    setLeaderboardOpen(false);
    launchAdaptiveLevel(fresh, 0);
  }, [launchAdaptiveLevel]);

  const launchCustomMaze = useCallback((cfg: CustomMazeConfig) => {
    const hazardCount =
      cfg.hazardDensity === 'low' ? 2 : cfg.hazardDensity === 'high' ? 10 : 5;
    const maze = generateMaze({
      cols: cfg.cols,
      rows: cfg.rows,
      seed: cfg.seed,
      algorithm: cfg.algorithm,
      braidFactor: cfg.braidFactor,
      enemies: cfg.archetypes,
      hazardCount,
      shardCount: 4,
    });

    setLastCustomConfig(cfg);
    setMode('custom');
    setTotalScore(0);
    setLastRecord(null);
    setTimeLimitEnabled(cfg.timeLimitEnabled);
    setFailReason(null);
    setWinnerMessage(null);
    setCustomOpen(false);
    (document.activeElement as HTMLElement | null)?.blur?.();

    engineRef.current?.startLevel({
      maze,
      enemySpeedRatio: 0.85,
      timeLimitSec: cfg.timeLimitSec,
      timeLimitEnabled: cfg.timeLimitEnabled,
      startingScore: 0,
      aiSight: cfg.showAiPaths,
      isLocalMulti: false,
      isOnlineMulti: false,
    });
    setPhase('playing');
  }, []);

  const launchLocalRace = useCallback((gridSize: 'small' | 'medium' | 'large') => {
    const dims =
      gridSize === 'small'
        ? { cols: 13, rows: 11, enemies: ['stalker'] as const, hazards: 3, time: 55 }
        : gridSize === 'large'
          ? {
              cols: 21,
              rows: 15,
              enemies: ['stalker', 'interceptor', 'warden'] as const,
              hazards: 8,
              time: 85,
            }
          : { cols: 17, rows: 13, enemies: ['stalker', 'interceptor'] as const, hazards: 5, time: 70 };

    const maze = generateMaze({
      cols: dims.cols,
      rows: dims.rows,
      seed: `RACE-${randomSeedString()}`,
      algorithm: 'braided',
      enemies: [...dims.enemies],
      hazardCount: dims.hazards,
      shardCount: 5,
    });

    setLastLocalSize(gridSize);
    setMode('local_multi');
    setTotalScore(0);
    setTimeLimitEnabled(true);
    setFailReason(null);
    setWinnerMessage(null);
    setMultiOpen(false);
    (document.activeElement as HTMLElement | null)?.blur?.();

    engineRef.current?.startLevel({
      maze,
      enemySpeedRatio: 0.82,
      timeLimitSec: dims.time,
      timeLimitEnabled: true,
      startingScore: 0,
      aiSight: false,
      isLocalMulti: true,
      isOnlineMulti: false,
    });
    setPhase('playing');
  }, []);

  const handleEngineWin = useCallback(
    (slot: 1 | 2, elapsed: number, hits: number, shards: number) => {
      const snap = stateRef.current;
      setClearTimeSec(elapsed);
      setHitsTaken(hits);

      if (snap.mode === 'online_multi') {
        mpClientRef.current?.send({ type: 'reached_exit' });
        setWinnerMessage('Escaped! Waiting for match result...');
        setPhase('victory');
        return;
      }

      if (snap.mode === 'local_multi') {
        setTotalScore(Math.round(500 + shards * 150));
        setWinnerMessage(slot === 1 ? 'Player 1 (Jade) Escaped First!' : 'Player 2 (Azure) Escaped First!');
        setPhase('victory');
        return;
      }

      if (snap.mode === 'custom') {
        const earned = calculateLevelScore({
          level: 1,
          clearTimeSec: elapsed,
          timeLimitSec: lastCustomConfig?.timeLimitSec ?? 60,
          hitsTaken: hits,
          shardsCollected: shards,
          threatRating: 3.5,
        });
        setTotalScore(earned);
        setWinnerMessage('Custom Labyrinth Cleared');
        setPhase('victory');
        return;
      }

      // Adaptive mode
      const earned = calculateLevelScore({
        level: snap.profile.level,
        clearTimeSec: elapsed,
        timeLimitSec: snap.currentParams.timeLimitSec,
        hitsTaken: hits,
        shardsCollected: shards,
        threatRating: snap.profile.threatRating,
      });
      const newTotal = snap.totalScore + earned;
      const { nextProfile, record } = adaptDifficulty(snap.profile, {
        clearTimeSec: elapsed,
        parTimeSec: snap.currentParams.parTimeSec,
        hitsTaken: hits,
        outcome: 'clear',
      });

      setTotalScore(newTotal);
      setProfile(nextProfile);
      setLastRecord(record);
      setCurrentParams(getLevelParams(nextProfile));
      setWinnerMessage(`Sector ${snap.profile.level} Cleared`);
      setPhase('victory');
    },
    [lastCustomConfig]
  );

  const handleEngineFail = useCallback(
    (reason: 'caught' | 'timeout', elapsed: number, hits: number) => {
      const snap = stateRef.current;
      setClearTimeSec(elapsed);
      setHitsTaken(hits);
      setFailReason(reason);

      if (snap.mode === 'online_multi') {
        mpClientRef.current?.send({ type: 'player_down' });
        setPhase('gameover');
        return;
      }

      if (snap.mode === 'adaptive') {
        const { nextProfile, record } = adaptDifficulty(snap.profile, {
          clearTimeSec: elapsed,
          parTimeSec: snap.currentParams.parTimeSec,
          hitsTaken: hits,
          outcome: 'fail',
        });
        setProfile(nextProfile);
        setLastRecord(record);
        setCurrentParams(getLevelParams(nextProfile));
      }

      setPhase('gameover');
    },
    []
  );

  // Mount Canvas2D engine once
  useEffect(() => {
    const host = canvasHostRef.current;
    if (!host) return;

    const engine = new MazeCanvasEngine(host, {
      onHudUpdate: (snap) => setHud(snap),
      onShardCollected: (shardId) => {
        if (stateRef.current.mode === 'online_multi') {
          mpClientRef.current?.send({ type: 'shard_collected', shardId });
        }
      },
      onPlayerWin: (slot, elapsed, hits, shards) => handleEngineWin(slot, elapsed, hits, shards),
      onPlayerFail: (reason, elapsed, hits) => handleEngineFail(reason, elapsed, hits),
      onNetworkMove: (x, y, vx, vy, hp, shards) => {
        mpClientRef.current?.send({ type: 'player_state', x, y, vx, vy, hp, shards });
      },
    });
    engine.setDashBarElement(dashBarRef.current);
    engine.setTitleBackdropMaze(
      generateMaze({
        cols: 17,
        rows: 13,
        seed: 'TITLE-DEMO-01',
        algorithm: 'braided',
        enemies: ['stalker', 'interceptor'],
        hazardCount: 4,
        shardCount: 4,
      })
    );
    engineRef.current = engine;

    const urlParams = new URLSearchParams(window.location.search);
    if (urlParams.get('autostart') === '1') {
      const fresh = createInitialAdaptiveProfile();
      const params = getLevelParams(fresh);
      const maze = generateMaze({
        cols: params.cols,
        rows: params.rows,
        seed: `AUTO-${randomSeedString()}`,
        algorithm: params.algorithm,
        braidFactor: params.braidFactor,
        enemies: params.enemies,
        hazardCount: params.hazardCount,
        shardCount: params.shardCount,
      });
      setProfile(fresh);
      setCurrentParams(params);
      engine.startLevel({
        maze,
        enemySpeedRatio: params.enemySpeedRatio,
        timeLimitSec: params.timeLimitSec,
        timeLimitEnabled: true,
        startingScore: 0,
        aiSight: false,
        isLocalMulti: false,
        isOnlineMulti: false,
      });
      setPhase('playing');
    }

    return () => {
      engine.destroy();
      engineRef.current = null;
      mpClientRef.current?.close();
    };
  }, [handleEngineFail, handleEngineWin]);

  useEffect(() => {
    engineRef.current?.setDashBarElement(dashBarRef.current);
  }, [phase]);

  // Global keyboard shortcuts (Title Enter/Space, Pause Esc/P, Mute M)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const typing =
        target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT');
      if (typing) return;

      if (e.code === 'KeyM' && !e.repeat) {
        const nextMuted = mazeAudio.toggleMute();
        setMuted(nextMuted);
        return;
      }

      if (phase === 'title' && !customOpen && !multiOpen && !leaderboardOpen) {
        if ((e.code === 'Enter' || e.code === 'Space') && !e.repeat) {
          e.preventDefault();
          startAdaptiveRun();
        }
        return;
      }

      if ((e.code === 'Escape' || e.code === 'KeyP') && !e.repeat) {
        if (phase === 'playing') {
          setPhase('paused');
        } else if (phase === 'paused') {
          setPhase('playing');
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [phase, customOpen, multiOpen, leaderboardOpen, startAdaptiveRun]);

  // WebSocket Multiplayer Client Setup
  const ensureMpClient = useCallback(async () => {
    if (!mpClientRef.current) {
      mpClientRef.current = new OnlineMultiplayerClient({
        onRoomJoined: (_playerId, slot, room) => {
          setMySlot(slot);
          setRoomState(room);
          setRoomError(null);
        },
        onRoomUpdate: (room) => {
          setRoomState(room);
        },
        onRoomError: (error) => {
          setRoomError(error);
        },
        onMatchStarted: (room, maze: MazeData) => {
          setRoomState(room);
          setMode('online_multi');
          setMultiOpen(false);
          setTimeLimitEnabled(true);
          setFailReason(null);
          setWinnerMessage(null);
          const slot = stateRef.current.mySlot ?? 1;
          engineRef.current?.startLevel({
            maze,
            enemySpeedRatio: 0.82,
            timeLimitSec: 90,
            timeLimitEnabled: true,
            startingScore: 0,
            aiSight: false,
            isLocalMulti: false,
            isOnlineMulti: true,
            localSlot: slot,
          });
          setPhase('playing');
        },
        onRemoteState: (payload) => {
          const opp = roomStateRef.current?.players.find((p) => p.slot === payload.slot);
          engineRef.current?.updateRemoteOpponent({
            slot: payload.slot,
            name: opp?.name ?? `Player ${payload.slot}`,
            x: payload.x,
            y: payload.y,
            hp: payload.hp,
            shards: payload.shards,
          });
        },
        onShardTaken: (shardId) => {
          engineRef.current?.markShardCollectedRemote(shardId);
        },
        onMatchFinished: (_winnerSlot, winnerName, finishTimeSec) => {
          setClearTimeSec(finishTimeSec);
          setTotalScore(1200);
          setWinnerMessage(`${winnerName} Wins the Labyrinth!`);
          setPhase('victory');
        },
        onDisconnect: () => {
          setRoomState(null);
          setMySlot(null);
        },
      });
    }
    setConnecting(true);
    try {
      await mpClientRef.current.connect();
    } finally {
      setConnecting(false);
    }
  }, []);

  const handleCreateOnlineRoom = async (name: string, gridSize: 'small' | 'medium' | 'large') => {
    setRoomError(null);
    try {
      await ensureMpClient();
      mpClientRef.current?.send({ type: 'create_room', name, gridSize });
    } catch {
      setRoomError('Could not connect to multiplayer server.');
    }
  };

  const handleJoinOnlineRoom = async (name: string, code: string) => {
    setRoomError(null);
    try {
      await ensureMpClient();
      mpClientRef.current?.send({ type: 'join_room', name, code });
    } catch {
      setRoomError('Could not connect to multiplayer server.');
    }
  };

  const handleRestartSector = () => {
    if (mode === 'custom' && lastCustomConfig) {
      launchCustomMaze(lastCustomConfig);
    } else if (mode === 'local_multi') {
      launchLocalRace(lastLocalSize);
    } else if (mode === 'online_multi') {
      mpClientRef.current?.send({ type: 'start_match' });
    } else {
      launchAdaptiveLevel(profile, totalScore);
    }
  };

  const handleReturnTitle = () => {
    mpClientRef.current?.close();
    mpClientRef.current = null;
    setRoomState(null);
    setMySlot(null);
    setPhase('title');
  };

  return (
    <main className="relative w-screen h-screen overflow-hidden bg-[#0D1117]">
      {/* Isolated Canvas2D Mount */}
      <div ref={canvasHostRef} className="absolute inset-0 w-full h-full" />

      {phase === 'title' && (
        <TitleOverlay
          onStartAdaptive={startAdaptiveRun}
          onOpenCustom={() => setCustomOpen(true)}
          onOpenMultiplayer={() => setMultiOpen(true)}
          onOpenLeaderboard={() => setLeaderboardOpen(true)}
        />
      )}

      {(phase === 'playing' || phase === 'paused') && (
        <GameHud
          hud={hud}
          level={mode === 'adaptive' ? profile.level : 1}
          threatRating={profile.threatRating}
          tierLabel={getTierLabel(profile.threatRating)}
          mode={mode}
          timeLimitEnabled={timeLimitEnabled}
          muted={muted}
          dashBarRef={dashBarRef}
          onToggleAiSight={() => engineRef.current?.toggleAiSight()}
          onToggleMute={() => setMuted(mazeAudio.toggleMute())}
          onPause={() => setPhase(phase === 'paused' ? 'playing' : 'paused')}
          onTouchDir={(x, y) => engineRef.current?.setTouchVector(x, y)}
          onTouchDash={() => engineRef.current?.triggerDashFromTouch()}
        />
      )}

      <GameModals
        phase={phase}
        mode={mode}
        level={mode === 'adaptive' ? profile.level : 1}
        score={totalScore || hud.score}
        clearTimeSec={clearTimeSec}
        hitsTaken={hitsTaken}
        failReason={failReason}
        winnerMessage={winnerMessage}
        lastRecord={lastRecord}
        nextParams={currentParams}
        onResume={() => setPhase('playing')}
        onNextLevel={() => launchAdaptiveLevel(profile, totalScore)}
        onRestart={handleRestartSector}
        onReturnTitle={handleReturnTitle}
      />

      <CustomMazeModal
        open={customOpen}
        onClose={() => setCustomOpen(false)}
        onLaunch={launchCustomMaze}
      />

      <MultiplayerModal
        open={multiOpen}
        roomState={roomState}
        mySlot={mySlot}
        roomError={roomError}
        connecting={connecting}
        onClose={() => setMultiOpen(false)}
        onStartLocalRace={launchLocalRace}
        onCreateOnlineRoom={handleCreateOnlineRoom}
        onJoinOnlineRoom={handleJoinOnlineRoom}
        onStartOnlineMatch={() => mpClientRef.current?.send({ type: 'start_match' })}
        onLeaveOnlineRoom={() => {
          mpClientRef.current?.close();
          mpClientRef.current = null;
          setRoomState(null);
          setMySlot(null);
        }}
      />

      <LeaderboardModal open={leaderboardOpen} onClose={() => setLeaderboardOpen(false)} />
    </main>
  );
}
