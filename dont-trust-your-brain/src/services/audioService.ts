import type { SoundEffect } from '../game/types/game.types';

/**
 * Synthesised audio using the Web Audio API — no sound files to download,
 * so the game works offline and stays tiny.
 *
 * Browsers (especially iOS Safari) only allow audio after a user gesture,
 * so the AudioContext is created lazily by `unlock()` on the first tap/click.
 */

type AudioContextConstructor = typeof AudioContext;

interface Tone {
  frequency: number;
  duration: number;
  type?: OscillatorType;
  delay?: number;
  volume?: number;
  slideTo?: number;
}

const EFFECTS: Record<SoundEffect, Tone[]> = {
  click: [{ frequency: 660, duration: 0.05, type: 'square', volume: 0.05 }],
  correct: [
    { frequency: 660, duration: 0.09, type: 'triangle' },
    { frequency: 990, duration: 0.14, type: 'triangle', delay: 0.08 },
  ],
  bonus: [
    { frequency: 660, duration: 0.08, type: 'triangle' },
    { frequency: 880, duration: 0.08, type: 'triangle', delay: 0.07 },
    { frequency: 1320, duration: 0.2, type: 'triangle', delay: 0.14 },
  ],
  wrong: [{ frequency: 220, duration: 0.28, type: 'sawtooth', volume: 0.07, slideTo: 140 }],
  timeout: [
    { frequency: 330, duration: 0.14, type: 'square', volume: 0.05 },
    { frequency: 247, duration: 0.24, type: 'square', volume: 0.05, delay: 0.14 },
  ],
  tick: [{ frequency: 1200, duration: 0.035, type: 'sine', volume: 0.06 }],
  start: [{ frequency: 520, duration: 0.25, type: 'triangle', slideTo: 1040 }],
  complete: [
    { frequency: 523, duration: 0.12, type: 'triangle' },
    { frequency: 659, duration: 0.12, type: 'triangle', delay: 0.12 },
    { frequency: 784, duration: 0.12, type: 'triangle', delay: 0.24 },
    { frequency: 1047, duration: 0.3, type: 'triangle', delay: 0.36 },
  ],
  achievement: [
    { frequency: 784, duration: 0.1, type: 'sine' },
    { frequency: 1175, duration: 0.1, type: 'sine', delay: 0.1 },
    { frequency: 1568, duration: 0.25, type: 'sine', delay: 0.2 },
  ],
};

// A gentle A-minor arpeggio progression for the background music loop.
const MUSIC_NOTES = [220, 261.63, 329.63, 261.63, 196, 246.94, 293.66, 246.94, 174.61, 220, 261.63, 220, 164.81, 207.65, 246.94, 207.65];
const MUSIC_STEP_SECONDS = 0.32;

class AudioService {
  private context: AudioContext | null = null;
  private master: GainNode | null = null;
  private soundEnabled = true;
  private musicEnabled = false;
  private musicTimer: number | null = null;
  private musicGain: GainNode | null = null;
  private nextNoteTime = 0;
  private noteIndex = 0;

  /** Call from a user gesture. Safe to call repeatedly. */
  unlock(): void {
    if (!this.context) {
      const Ctor: AudioContextConstructor | undefined =
        window.AudioContext ?? (window as unknown as { webkitAudioContext?: AudioContextConstructor }).webkitAudioContext;
      if (!Ctor) return;
      try {
        this.context = new Ctor();
        this.master = this.context.createGain();
        this.master.gain.value = 0.9;
        this.master.connect(this.context.destination);
      } catch {
        this.context = null;
        return;
      }
    }
    if (this.context.state === 'suspended') {
      void this.context.resume().catch(() => undefined);
    }
    if (this.musicEnabled) this.startMusic();
  }

  setSoundEnabled(enabled: boolean): void {
    this.soundEnabled = enabled;
  }

  setMusicEnabled(enabled: boolean): void {
    this.musicEnabled = enabled;
    if (enabled) this.startMusic();
    else this.stopMusic();
  }

  play(effect: SoundEffect): void {
    if (!this.soundEnabled || !this.context || !this.master || this.context.state !== 'running') return;
    const now = this.context.currentTime;
    for (const tone of EFFECTS[effect]) this.playTone(tone, now, this.master);
  }

  private playTone(tone: Tone, now: number, destination: AudioNode): void {
    if (!this.context) return;
    const start = now + (tone.delay ?? 0);
    const end = start + tone.duration;
    const oscillator = this.context.createOscillator();
    const gain = this.context.createGain();
    oscillator.type = tone.type ?? 'sine';
    oscillator.frequency.setValueAtTime(tone.frequency, start);
    if (tone.slideTo) oscillator.frequency.exponentialRampToValueAtTime(tone.slideTo, end);
    const volume = tone.volume ?? 0.08;
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(volume, start + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, end);
    oscillator.connect(gain);
    gain.connect(destination);
    oscillator.start(start);
    oscillator.stop(end + 0.02);
    oscillator.onended = () => {
      oscillator.disconnect();
      gain.disconnect();
    };
  }

  /** Look-ahead scheduler: a 100 ms interval schedules notes slightly ahead for glitch-free timing. */
  private startMusic(): void {
    if (this.musicTimer !== null || !this.context || !this.master) return;
    this.musicGain = this.context.createGain();
    this.musicGain.gain.value = 0.35;
    this.musicGain.connect(this.master);
    this.nextNoteTime = this.context.currentTime + 0.05;
    this.musicTimer = window.setInterval(() => this.scheduleMusic(), 100);
  }

  private scheduleMusic(): void {
    if (!this.context || !this.musicGain) return;
    while (this.nextNoteTime < this.context.currentTime + 0.4) {
      const frequency = MUSIC_NOTES[this.noteIndex % MUSIC_NOTES.length];
      const now = this.context.currentTime;
      this.playTone({ frequency, duration: 0.5, type: 'triangle', volume: 0.05, delay: this.nextNoteTime - now }, now, this.musicGain);
      if (this.noteIndex % 4 === 0) {
        this.playTone({ frequency: frequency / 2, duration: 1.2, type: 'sine', volume: 0.04, delay: this.nextNoteTime - now }, now, this.musicGain);
      }
      this.nextNoteTime += MUSIC_STEP_SECONDS;
      this.noteIndex += 1;
    }
  }

  private stopMusic(): void {
    if (this.musicTimer !== null) {
      window.clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
    if (this.musicGain && this.context) {
      const gain = this.musicGain;
      gain.gain.setTargetAtTime(0.0001, this.context.currentTime, 0.1);
      window.setTimeout(() => gain.disconnect(), 600);
    }
    this.musicGain = null;
  }
}

export const audioService = new AudioService();
