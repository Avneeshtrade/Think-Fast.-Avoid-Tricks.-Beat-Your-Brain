import Phaser from 'phaser';
import { REGISTRY_KEYS, SCENE_KEYS } from '../config/gameConfig';
import type { GameCallbacks } from '../types/game.types';

/**
 * Generates the few textures the game needs (no downloads) and waits for the
 * UI font so Phaser text renders with the correct typeface.
 */
export class BootScene extends Phaser.Scene {
  constructor() {
    super(SCENE_KEYS.boot);
  }

  create(): void {
    this.createTextures();

    const callbacks = this.registry.get(REGISTRY_KEYS.callbacks) as GameCallbacks | undefined;
    const proceed = (): void => {
      // The game may have been destroyed while the font was loading.
      if (!this.sys || !this.sys.game || !this.sys.game.isRunning) return;
      callbacks?.onReady();
      this.scene.start(SCENE_KEYS.menu);
    };

    const fontSet = typeof document !== 'undefined' ? document.fonts : undefined;
    if (!fontSet) {
      proceed();
      return;
    }
    // Never block for long: fall back to system fonts after 1.5 s.
    const timeout = new Promise<void>((resolve) => window.setTimeout(resolve, 1500));
    Promise.race([
      Promise.all([
        fontSet.load('700 32px "Space Grotesk Variable"'),
        fontSet.load('500 32px "Space Grotesk Variable"'),
      ]).then(() => undefined),
      timeout,
    ])
      .catch(() => undefined)
      .finally(proceed);
  }

  private createTextures(): void {
    if (!this.textures.exists('spark')) {
      const g = this.make.graphics({ x: 0, y: 0 }, false);
      g.fillStyle(0xffffff, 1);
      g.fillCircle(8, 8, 8);
      g.generateTexture('spark', 16, 16);
      g.destroy();
    }
    if (!this.textures.exists('dot')) {
      const g = this.make.graphics({ x: 0, y: 0 }, false);
      g.fillStyle(0xffffff, 1);
      g.fillCircle(3, 3, 3);
      g.generateTexture('dot', 6, 6);
      g.destroy();
    }
  }
}
