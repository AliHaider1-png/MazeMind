class MazeAudioEngine {
  private ctx: AudioContext | null = null;
  private muted = false;
  private lastStepAt = 0;

  isMuted(): boolean {
    return this.muted;
  }

  setMuted(value: boolean): void {
    this.muted = value;
  }

  toggleMute(): boolean {
    this.muted = !this.muted;
    return this.muted;
  }

  private ensureContext(): AudioContext | null {
    if (this.muted || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private playTone(
    freq: number,
    duration: number,
    type: OscillatorType,
    volume: number,
    endFreq?: number,
    delay = 0
  ): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);
    }

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(volume, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  playFootstep(): void {
    const now = performance.now();
    if (now - this.lastStepAt < 190) return;
    this.lastStepAt = now;
    const jitter = 0.92 + Math.random() * 0.16;
    this.playTone(135 * jitter, 0.045, 'triangle', 0.025, 75 * jitter);
  }

  playDash(): void {
    const jitter = 0.94 + Math.random() * 0.12;
    this.playTone(260 * jitter, 0.16, 'sine', 0.11, 620 * jitter);
    this.playTone(180 * jitter, 0.12, 'triangle', 0.06, 420 * jitter, 0.02);
  }

  playShard(): void {
    const jitter = 0.96 + Math.random() * 0.08;
    this.playTone(587.33 * jitter, 0.14, 'sine', 0.11, 880 * jitter);
    this.playTone(880 * jitter, 0.18, 'triangle', 0.08, 1174.66 * jitter, 0.06);
  }

  playPulse(): void {
    this.playTone(440, 0.12, 'sine', 0.07, 660);
  }

  playWarning(): void {
    this.playTone(320, 0.14, 'sawtooth', 0.045, 480);
  }

  playHit(): void {
    this.playTone(150, 0.22, 'sawtooth', 0.16, 48);
    this.playTone(95, 0.25, 'square', 0.1, 38, 0.02);
  }

  playVictory(): void {
    const notes = [440, 554.37, 659.25, 880];
    notes.forEach((n, idx) => {
      this.playTone(n, 0.22, 'triangle', 0.1, n * 1.02, idx * 0.075);
    });
  }

  playDefeat(): void {
    const notes = [330, 277.18, 220, 164.81];
    notes.forEach((n, idx) => {
      this.playTone(n, 0.26, 'sawtooth', 0.07, n * 0.92, idx * 0.09);
    });
  }
}

export const mazeAudio = new MazeAudioEngine();
