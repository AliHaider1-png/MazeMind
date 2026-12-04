import React, { useState } from 'react';
import { OnlineRoomState } from '../game/multiplayer';

interface MultiplayerModalProps {
  open: boolean;
  roomState: OnlineRoomState | null;
  mySlot: 1 | 2 | null;
  roomError: string | null;
  connecting: boolean;
  onClose: () => void;
  onStartLocalRace: (gridSize: 'small' | 'medium' | 'large') => void;
  onCreateOnlineRoom: (name: string, gridSize: 'small' | 'medium' | 'large') => void;
  onJoinOnlineRoom: (name: string, code: string) => void;
  onStartOnlineMatch: () => void;
  onLeaveOnlineRoom: () => void;
}

export const MultiplayerModal: React.FC<MultiplayerModalProps> = ({
  open,
  roomState,
  mySlot,
  roomError,
  connecting,
  onClose,
  onStartLocalRace,
  onCreateOnlineRoom,
  onJoinOnlineRoom,
  onStartOnlineMatch,
  onLeaveOnlineRoom,
}) => {
  const [tab, setTab] = useState<'local' | 'online'>('local');
  const [gridSize, setGridSize] = useState<'small' | 'medium' | 'large'>('medium');
  const [playerName, setPlayerName] = useState('Explorer');
  const [joinCode, setJoinCode] = useState('');

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/78 p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="multiplayer-heading"
        className="w-full max-w-lg rounded-xl bg-[#121821] border border-slate-700/70 p-6 shadow-2xl"
      >
        <div className="flex items-center justify-between">
          <h2 id="multiplayer-heading" className="font-display text-2xl font-bold text-slate-50">
            Multiplayer Labyrinth
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Multiplayer"
            className="p-1.5 rounded-md text-slate-400 hover:text-slate-100 hover:bg-slate-800 cursor-pointer"
          >
            ✕
          </button>
        </div>

        {/* Mode Segmented Control */}
        <div className="mt-4 grid grid-cols-2 gap-1 p-1 rounded-lg bg-[#0D1117] border border-slate-800">
          <button
            type="button"
            onClick={() => setTab('local')}
            className={`py-2 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
              tab === 'local' ? 'bg-[#1D2633] text-slate-100' : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Local 2-Player Race
          </button>
          <button
            type="button"
            onClick={() => setTab('online')}
            className={`py-2 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
              tab === 'online' ? 'bg-[#1D2633] text-slate-100' : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Online Room (WebSocket)
          </button>
        </div>

        {tab === 'local' ? (
          <div className="mt-5 space-y-4">
            <p className="text-sm text-slate-300 leading-relaxed">
              Race head-to-head on the same labyrinth while A* hunters stalk both explorers.
            </p>
            <div className="grid grid-cols-2 gap-3 text-xs bg-[#0D1117] border border-slate-800 rounded-lg p-3">
              <div>
                <div className="font-semibold text-emerald-400">Player 1 (Jade)</div>
                <div className="mt-1 text-slate-400">WASD Move · Space Dash</div>
              </div>
              <div>
                <div className="font-semibold text-sky-400">Player 2 (Azure)</div>
                <div className="mt-1 text-slate-400">Arrows Move · Enter Dash</div>
              </div>
            </div>

            <div>
              <div className="text-xs text-slate-400 mb-1.5">Arena Size</div>
              <div className="grid grid-cols-3 gap-2">
                {(['small', 'medium', 'large'] as const).map((sz) => (
                  <button
                    key={sz}
                    type="button"
                    onClick={() => setGridSize(sz)}
                    className={`py-2 rounded-lg border text-xs font-medium capitalize cursor-pointer ${
                      gridSize === sz
                        ? 'bg-emerald-500/20 border-emerald-400/60 text-emerald-200'
                        : 'bg-[#0D1117] border-slate-700 text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {sz}
                  </button>
                ))}
              </div>
            </div>

            <button
              type="button"
              onClick={() => onStartLocalRace(gridSize)}
              className="w-full px-5 py-2.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-sm transition-colors cursor-pointer"
            >
              Start Local 2P Race
            </button>
          </div>
        ) : (
          <div className="mt-5 space-y-4">
            {!roomState ? (
              <>
                <div>
                  <label htmlFor="mp-name" className="block text-xs text-slate-400 mb-1.5">
                    Your Explorer Name
                  </label>
                  <input
                    id="mp-name"
                    type="text"
                    maxLength={18}
                    value={playerName}
                    onChange={(e) => setPlayerName(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg bg-[#0D1117] border border-slate-700 text-sm text-slate-100"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="p-3.5 rounded-lg bg-[#0D1117] border border-slate-800 space-y-3">
                    <div className="text-xs font-semibold text-slate-200">Host New Room</div>
                    <select
                      aria-label="Room Arena Size"
                      value={gridSize}
                      onChange={(e) => setGridSize(e.target.value as 'small' | 'medium' | 'large')}
                      className="w-full px-2.5 py-2 rounded-md bg-[#121821] border border-slate-700 text-xs text-slate-200"
                    >
                      <option value="small">Small (13×11)</option>
                      <option value="medium">Medium (17×13)</option>
                      <option value="large">Large (21×15)</option>
                    </select>
                    <button
                      type="button"
                      disabled={connecting}
                      onClick={() => onCreateOnlineRoom(playerName.trim() || 'Explorer 1', gridSize)}
                      className="w-full px-4 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-xs cursor-pointer disabled:opacity-50"
                    >
                      {connecting ? 'Connecting...' : 'Create Room'}
                    </button>
                  </div>

                  <div className="p-3.5 rounded-lg bg-[#0D1117] border border-slate-800 space-y-3">
                    <div className="text-xs font-semibold text-slate-200">Join Existing Room</div>
                    <input
                      type="text"
                      maxLength={4}
                      placeholder="4-letter code"
                      value={joinCode}
                      onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                      className="w-full px-2.5 py-2 rounded-md bg-[#121821] border border-slate-700 text-xs text-slate-100 font-mono-num uppercase"
                    />
                    <button
                      type="button"
                      disabled={connecting || joinCode.trim().length < 4}
                      onClick={() => onJoinOnlineRoom(playerName.trim() || 'Explorer 2', joinCode)}
                      className="w-full px-4 py-2 rounded-lg bg-[#1A222E] hover:bg-[#232E3E] border border-slate-700 text-slate-100 font-semibold text-xs cursor-pointer disabled:opacity-50"
                    >
                      Join Room
                    </button>
                  </div>
                </div>

                {roomError && <p className="text-xs text-rose-400">{roomError}</p>}
              </>
            ) : (
              <div className="space-y-4">
                <div className="flex items-center justify-between p-3.5 rounded-lg bg-[#0D1117] border border-slate-800">
                  <div>
                    <div className="text-xs text-slate-400">Room Code</div>
                    <div className="font-mono-num text-2xl font-bold tracking-widest text-amber-300">
                      {roomState.code}
                    </div>
                  </div>
                  <div className="text-right text-xs text-slate-400">
                    <div>Size: {roomState.gridSize}</div>
                    <div>{roomState.players.length}/2 Connected</div>
                  </div>
                </div>

                <div className="space-y-2">
                  {roomState.players.map((p) => (
                    <div
                      key={p.id}
                      className="flex items-center justify-between px-3 py-2 rounded-lg bg-[#0D1117] border border-slate-800 text-sm"
                    >
                      <span className="font-medium text-slate-100">
                        {p.name} {p.slot === mySlot ? '(You)' : ''}
                      </span>
                      <span className="text-xs text-slate-400">
                        {p.slot === 1 ? 'Host' : 'Challenger'}
                      </span>
                    </div>
                  ))}
                </div>

                <div className="flex gap-2.5">
                  {mySlot === 1 ? (
                    <button
                      type="button"
                      onClick={onStartOnlineMatch}
                      className="flex-1 px-5 py-2.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-sm cursor-pointer"
                    >
                      Start Match
                    </button>
                  ) : (
                    <div className="flex-1 py-2.5 text-center text-xs text-slate-400">
                      Waiting for Host to launch match...
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={onLeaveOnlineRoom}
                    className="px-4 py-2.5 rounded-lg bg-[#1A222E] border border-slate-700 text-slate-300 text-xs font-medium cursor-pointer"
                  >
                    Leave
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
