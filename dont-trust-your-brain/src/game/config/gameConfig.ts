import type { ColorName } from '../types/game.types';

export {
  GAME_RULES,
  DIFFICULTY_PLAN,
  DIFFICULTY_ORDER,
  DAILY_DIFFICULTY,
  TIMING_LIMITS,
  CATEGORIES,
  PLAY_CATEGORIES,
  CATEGORY_LABELS,
  DIFFICULTY_LABELS,
} from '../../../shared/rules';

/** Logical canvas size; Phaser scales it to fit the container (FIT mode). */
export const CANVAS = {
  width: 720,
  height: 1100,
} as const;

/** Neon palette shared by Phaser drawing code (numbers) and CSS (strings). */
export const PALETTE = {
  background: 0x0b0618,
  panel: 0x1a1033,
  panelHover: 0x251646,
  purple: 0xa855f7,
  cyan: 0x22d3ee,
  pink: 0xec4899,
  success: 0x10b981,
  danger: 0xef4444,
  warning: 0xf59e0b,
  text: 0xf5f3ff,
  muted: 0x9d8fc4,
} as const;

export const COLOR_VALUES: Record<ColorName, number> = {
  red: 0xef4444,
  blue: 0x3b82f6,
  green: 0x22c55e,
  yellow: 0xfacc15,
  purple: 0xa855f7,
  orange: 0xf97316,
  cyan: 0x22d3ee,
  white: 0xf8fafc,
  pink: 0xf472b6,
};

export const FONT_FAMILY = '"Space Grotesk Variable", "Segoe UI", system-ui, -apple-system, sans-serif';

/** Phaser registry keys used to pass data from React into the game. */
export const REGISTRY_KEYS = {
  callbacks: 'dtby:callbacks',
  launchOptions: 'dtby:launchOptions',
} as const;

export const SCENE_KEYS = {
  boot: 'BootScene',
  menu: 'MenuScene',
  play: 'PlayScene',
} as const;
