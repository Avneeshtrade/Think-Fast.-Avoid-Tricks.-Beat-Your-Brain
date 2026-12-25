import Phaser from 'phaser';
import { CANVAS, DIFFICULTY_LABELS, PALETTE, REGISTRY_KEYS, SCENE_KEYS } from '../config/gameConfig';
import type { GameCallbacks, GameLaunchOptions } from '../types/game.types';
import { addText, hex } from '../ui/text';

/**
 * Pre-round "get ready" scene: shows the mode and a 3-2-1 countdown.
 * Tap / Enter skips it. With animations disabled it is shortened to a single beat.
 */
export class MenuScene extends Phaser.Scene {
  private started = false;

  constructor() {
    super(SCENE_KEYS.menu);
  }

  init(): void {
    this.started = false;
  }

  create(): void {
    const options = this.registry.get(REGISTRY_KEYS.launchOptions) as GameLaunchOptions;
    const callbacks = this.registry.get(REGISTRY_KEYS.callbacks) as GameCallbacks;
    const cx = CANVAS.width / 2;
    const cy = CANVAS.height / 2;

    const { session } = options;
    const modeLabel = session.mode === 'daily' ? 'DAILY CHALLENGE' : session.mode === 'exam' ? 'EXAM PRACTICE' : `CLASSIC • ${DIFFICULTY_LABELS[session.difficulty].toUpperCase()}`;
    addText(this, cx, cy - 220, modeLabel, {
      fontSize: '30px',
      fontStyle: '700',
      color: hex(PALETTE.cyan),
    }).setOrigin(0.5);

    addText(this, cx, cy - 160, 'GET READY', {
      fontSize: '54px',
      fontStyle: '800',
      color: hex(PALETTE.text),
    }).setOrigin(0.5);

    addText(this, cx, cy + 220, 'Tap to skip', { fontSize: '22px', color: hex(PALETTE.muted) }).setOrigin(0.5);

    const counter = addText(this, cx, cy + 20, '', {
      fontSize: '180px',
      fontStyle: '800',
      color: hex(PALETTE.purple),
    }).setOrigin(0.5);

    const steps = options.animationsEnabled ? ['3', '2', '1', 'GO!'] : ['GO!'];
    const stepMs = options.animationsEnabled ? 650 : 350;

    steps.forEach((label, index) => {
      this.time.delayedCall(index * stepMs, () => {
        counter.setText(label);
        counter.setColor(label === 'GO!' ? hex(PALETTE.cyan) : hex(PALETTE.purple));
        callbacks.onSound(label === 'GO!' ? 'start' : 'tick');
        if (options.animationsEnabled) {
          counter.setScale(1.6).setAlpha(0);
          this.tweens.add({ targets: counter, scale: 1, alpha: 1, duration: 260, ease: 'Back.Out' });
        }
      });
    });
    this.time.delayedCall(steps.length * stepMs, () => this.begin());

    this.input.once(Phaser.Input.Events.POINTER_DOWN, () => this.begin());
    this.input.keyboard?.once('keydown-ENTER', () => this.begin());
    this.input.keyboard?.once('keydown-SPACE', () => this.begin());
  }

  private begin(): void {
    if (this.started) return;
    this.started = true;
    this.scene.start(SCENE_KEYS.play);
  }
}
