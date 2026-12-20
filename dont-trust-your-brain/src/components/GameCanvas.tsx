import { memo, useEffect, useRef, useState } from 'react';
import type Phaser from 'phaser';
import { createGame } from '../game/createGame';
import { SCENE_KEYS } from '../game/config/gameConfig';
import type { GameCallbacks, GameLaunchOptions } from '../game/types/game.types';

interface GameCanvasProps {
  options: GameLaunchOptions;
  /** Changing this key destroys the current Phaser game and starts a fresh one. */
  launchKey: number;
  paused: boolean;
  callbacks: GameCallbacks;
}

/**
 * Hosts the Phaser game inside React.
 *
 * - The game is created in useEffect and destroyed in its cleanup, so
 *   navigation, Play Again and React StrictMode never leave a game running.
 * - Callbacks are read through a ref, so re-renders never recreate the game.
 * - Each game gets its own child element; it is removed immediately on cleanup
 *   because Phaser removes its canvas asynchronously.
 */
function GameCanvasComponent({ options, launchKey, paused, callbacks }: GameCanvasProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const gameRef = useRef<Phaser.Game | null>(null);
  const callbacksRef = useRef(callbacks);
  const optionsRef = useRef(options);
  const [loading, setLoading] = useState(true);

  callbacksRef.current = callbacks;
  optionsRef.current = options;

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return undefined;

    setLoading(true);
    const host = document.createElement('div');
    host.className = 'game-canvas__host';
    container.appendChild(host);

    // Stable proxy: Phaser keeps this object; it always forwards to the latest props.
    const proxy: GameCallbacks = {
      onReady: () => {
        setLoading(false);
        callbacksRef.current.onReady();
      },
      onHudUpdate: (hud) => callbacksRef.current.onHudUpdate(hud),
      onTimerTick: (s, total) => callbacksRef.current.onTimerTick(s, total),
      onSound: (effect) => callbacksRef.current.onSound(effect),
      submitAnswer: (submission) => callbacksRef.current.submitAnswer(submission),
      onComplete: () => callbacksRef.current.onComplete(),
      onError: (message) => callbacksRef.current.onError(message),
    };

    let game: Phaser.Game | null = null;
    try {
      game = createGame(host, optionsRef.current, proxy);
      gameRef.current = game;
    } catch (error) {
      setLoading(false);
      callbacksRef.current.onError(error instanceof Error ? error.message : 'Failed to start the game engine.');
    }

    return () => {
      gameRef.current = null;
      if (game) game.destroy(true);
      host.remove();
    };
  }, [launchKey]);

  // Pause / resume the active gameplay scenes (e.g. while a confirm dialog is open).
  useEffect(() => {
    const game = gameRef.current;
    if (!game) return;
    for (const key of [SCENE_KEYS.menu, SCENE_KEYS.play]) {
      const scene = game.scene.getScene(key);
      if (!scene || (!scene.sys.isActive() && !scene.sys.isPaused())) continue;
      if (paused && scene.sys.isActive()) game.scene.pause(key);
      if (!paused && scene.sys.isPaused()) game.scene.resume(key);
    }
  }, [paused]);

  return (
    <div className="game-canvas" ref={containerRef} aria-label="Game board" role="application">
      {loading && (
        <div className="game-canvas__loading" role="status">
          <span className="spinner" aria-hidden="true" />
          <span>Warming up your brain…</span>
        </div>
      )}
    </div>
  );
}

export const GameCanvas = memo(GameCanvasComponent);
