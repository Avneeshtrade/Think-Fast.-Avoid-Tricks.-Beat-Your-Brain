import Phaser from 'phaser';
import { CANVAS, REGISTRY_KEYS } from './config/gameConfig';
import { BootScene } from './scenes/BootScene';
import { MenuScene } from './scenes/MenuScene';
import { PlayScene } from './scenes/PlayScene';
import type { GameCallbacks, GameLaunchOptions } from './types/game.types';

/**
 * Creates a Phaser game inside `parent`. React passes launch options and
 * callbacks through the registry before any scene boots (preBoot), so scenes
 * can read them synchronously in create().
 */
export function createGame(parent: HTMLElement, options: GameLaunchOptions, callbacks: GameCallbacks): Phaser.Game {
  return new Phaser.Game({
    type: Phaser.AUTO,
    parent,
    width: CANVAS.width,
    height: CANVAS.height,
    transparent: true,
    banner: false,
    audio: { noAudio: true },
    scale: {
      mode: Phaser.Scale.FIT,
      autoCenter: Phaser.Scale.CENTER_BOTH,
    },
    render: {
      antialias: true,
      powerPreference: 'high-performance',
    },
    input: {
      activePointers: 1,
    },
    disableContextMenu: true,
    scene: [BootScene, MenuScene, PlayScene],
    callbacks: {
      preBoot: (game) => {
        game.registry.set(REGISTRY_KEYS.callbacks, callbacks);
        game.registry.set(REGISTRY_KEYS.launchOptions, options);
      },
    },
  });
}
