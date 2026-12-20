export interface TimerCallbacks {
  /** Fired whenever the whole-second value shown to the player changes. */
  onSecond?: (secondsLeft: number) => void;
  /** Fired exactly once when the countdown reaches zero. */
  onExpire?: () => void;
}

/**
 * Frame-driven countdown. It owns no setInterval/setTimeout: the Phaser scene
 * calls `tick(delta)` from `update()`, so the timer automatically stops when
 * the scene is paused or destroyed and can never leak.
 */
export class TimerManager {
  private durationMs = 0;
  private remainingMs = 0;
  private running = false;
  private lastSecond = -1;
  private callbacks: TimerCallbacks = {};

  start(durationMs: number, callbacks: TimerCallbacks = {}): void {
    this.durationMs = durationMs;
    this.remainingMs = durationMs;
    this.callbacks = callbacks;
    this.running = true;
    this.lastSecond = Math.ceil(durationMs / 1000);
    this.callbacks.onSecond?.(this.lastSecond);
  }

  /** Advances the timer. Large deltas (e.g. after a tab switch) are capped to keep it fair. */
  tick(deltaMs: number): void {
    if (!this.running) return;
    const safeDelta = Math.min(Math.max(deltaMs, 0), 250);
    this.remainingMs = Math.max(0, this.remainingMs - safeDelta);

    const second = Math.ceil(this.remainingMs / 1000);
    if (second !== this.lastSecond) {
      this.lastSecond = second;
      this.callbacks.onSecond?.(second);
    }

    if (this.remainingMs <= 0) {
      this.running = false;
      const { onExpire } = this.callbacks;
      this.callbacks = {};
      onExpire?.();
    }
  }

  stop(): void {
    this.running = false;
    this.callbacks = {};
  }

  isRunning(): boolean {
    return this.running;
  }

  getRemainingMs(): number {
    return this.remainingMs;
  }

  getElapsedMs(): number {
    return this.durationMs - this.remainingMs;
  }

  /** 1 → full, 0 → empty. */
  getProgress(): number {
    return this.durationMs === 0 ? 0 : this.remainingMs / this.durationMs;
  }
}
