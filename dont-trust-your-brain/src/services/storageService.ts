import type {
  AchievementId,
  DailyChallengeRecord,
  Difficulty,
  PlayerStats,
  Settings,
  UnlockedAchievements,
} from '../game/types/game.types';
import { isNonNegativeInteger, isRecord } from '../utils/helpers';

/**
 * All LocalStorage access goes through this service.
 * - Separate keys per concern (spec section 14).
 * - Every read is validated; missing or corrupted data falls back to defaults.
 * - Storage being unavailable (private mode, quota, disabled) never crashes the game.
 */

const ACCOUNT_KEYS = {
  bestScore: 'dtby_best_score',
  playerStats: 'dtby_player_stats',
  achievements: 'dtby_achievements',
  settings: 'dtby_settings',
  dailyChallenge: 'dtby_daily_challenge',
};

/**
 * Two progress namespaces:
 *  - 'account': a local cache of the logged-in player's server profile,
 *  - 'guest':   the real progress of a player who is not logged in (kept only on this device).
 * Keeping them apart means a logged-in player (or another person on the same device)
 * never overwrites a guest's progress. Settings are a device preference and are shared.
 */
export type StorageNamespace = 'account' | 'guest';

export const STORAGE_KEYS = { ...ACCOUNT_KEYS };

export function setStorageNamespace(namespace: StorageNamespace): void {
  const prefix = namespace === 'guest' ? 'dtby_guest_' : 'dtby_';
  STORAGE_KEYS.bestScore = `${prefix}best_score`;
  STORAGE_KEYS.playerStats = `${prefix}player_stats`;
  STORAGE_KEYS.achievements = `${prefix}achievements`;
  STORAGE_KEYS.dailyChallenge = `${prefix}daily_challenge`;
}

const DIFFICULTIES: readonly Difficulty[] = ['easy', 'medium', 'hard'];
const ACHIEVEMENT_IDS: readonly AchievementId[] = [
  'first_game',
  'perfect_score',
  'speed_master',
  'brain_champion',
  'three_wins',
  'hundred_questions',
  'daily_devotee',
];

export const DEFAULT_STATS: Readonly<PlayerStats> = {
  gamesPlayed: 0,
  highestScore: 0,
  totalCorrect: 0,
  totalAnswered: 0,
  totalQuestionsPlayed: 0,
  bestStreak: 0,
  consecutiveWins: 0,
  totalAchievements: 0,
};

export function getDefaultSettings(): Settings {
  const prefersReducedMotion =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  return {
    soundEnabled: true,
    musicEnabled: false,
    animationsEnabled: !prefersReducedMotion,
    difficulty: 'medium',
  };
}

// ---------------------------------------------------------------------------
// Low-level safe access
// ---------------------------------------------------------------------------

function getStorage(): Storage | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    return window.localStorage;
  } catch {
    return null;
  }
}

function readJson(key: string): unknown {
  const storage = getStorage();
  if (!storage) return null;
  try {
    const raw = storage.getItem(key);
    if (raw === null) return null;
    return JSON.parse(raw) as unknown;
  } catch {
    // Corrupted JSON: drop it so the next save starts clean.
    try {
      storage.removeItem(key);
    } catch {
      /* ignore */
    }
    return null;
  }
}

function writeJson(key: string, value: unknown): boolean {
  const storage = getStorage();
  if (!storage) return false;
  try {
    storage.setItem(key, JSON.stringify(value));
    return true;
  } catch (error) {
    console.warn(`[storage] Could not save "${key}".`, error);
    return false;
  }
}

function removeKey(key: string): void {
  const storage = getStorage();
  if (!storage) return;
  try {
    storage.removeItem(key);
  } catch {
    /* ignore */
  }
}

// ---------------------------------------------------------------------------
// Settings
// ---------------------------------------------------------------------------

export function loadSettings(): Settings {
  const defaults = getDefaultSettings();
  const data = readJson(STORAGE_KEYS.settings);
  if (!isRecord(data)) return defaults;
  // Validate field by field so one bad value does not reset everything.
  return {
    soundEnabled: typeof data.soundEnabled === 'boolean' ? data.soundEnabled : defaults.soundEnabled,
    musicEnabled: typeof data.musicEnabled === 'boolean' ? data.musicEnabled : defaults.musicEnabled,
    animationsEnabled: typeof data.animationsEnabled === 'boolean' ? data.animationsEnabled : defaults.animationsEnabled,
    difficulty: DIFFICULTIES.includes(data.difficulty as Difficulty) ? (data.difficulty as Difficulty) : defaults.difficulty,
  };
}

export function saveSettings(settings: Settings): boolean {
  return writeJson(STORAGE_KEYS.settings, settings);
}

// ---------------------------------------------------------------------------
// Best score
// ---------------------------------------------------------------------------

export function loadBestScore(): number {
  const data = readJson(STORAGE_KEYS.bestScore);
  return isNonNegativeInteger(data) ? data : 0;
}

export function saveBestScore(score: number): boolean {
  return writeJson(STORAGE_KEYS.bestScore, Math.max(0, Math.floor(score)));
}

// ---------------------------------------------------------------------------
// Player statistics
// ---------------------------------------------------------------------------

export function loadStats(): PlayerStats {
  const data = readJson(STORAGE_KEYS.playerStats);
  if (!isRecord(data)) return { ...DEFAULT_STATS };
  const stats = { ...DEFAULT_STATS };
  for (const key of Object.keys(DEFAULT_STATS) as (keyof PlayerStats)[]) {
    const value = data[key];
    if (isNonNegativeInteger(value)) stats[key] = value;
  }
  return stats;
}

export function saveStats(stats: PlayerStats): boolean {
  return writeJson(STORAGE_KEYS.playerStats, stats);
}

// ---------------------------------------------------------------------------
// Achievements
// ---------------------------------------------------------------------------

export function loadAchievements(): UnlockedAchievements {
  const data = readJson(STORAGE_KEYS.achievements);
  if (!isRecord(data)) return {};
  const unlocked: UnlockedAchievements = {};
  for (const id of ACHIEVEMENT_IDS) {
    const value = data[id];
    if (typeof value === 'number' && Number.isFinite(value) && value > 0) unlocked[id] = value;
  }
  return unlocked;
}

export function saveAchievements(achievements: UnlockedAchievements): boolean {
  return writeJson(STORAGE_KEYS.achievements, achievements);
}

// ---------------------------------------------------------------------------
// Daily challenge
// ---------------------------------------------------------------------------

export function loadDailyChallenge(): DailyChallengeRecord | null {
  const data = readJson(STORAGE_KEYS.dailyChallenge);
  if (!isRecord(data)) return null;
  if (
    typeof data.dateKey !== 'string' ||
    !/^\d{4}-\d{2}-\d{2}$/.test(data.dateKey) ||
    typeof data.completed !== 'boolean' ||
    !isNonNegativeInteger(data.bestScore) ||
    !isNonNegativeInteger(data.lastScore) ||
    !isNonNegativeInteger(data.attempts)
  ) {
    return null;
  }
  return {
    dateKey: data.dateKey,
    completed: data.completed,
    bestScore: data.bestScore,
    lastScore: data.lastScore,
    attempts: data.attempts,
  };
}

export function saveDailyChallenge(record: DailyChallengeRecord): boolean {
  return writeJson(STORAGE_KEYS.dailyChallenge, record);
}

// ---------------------------------------------------------------------------
// Reset
// ---------------------------------------------------------------------------

/** Clears all progress. Settings are kept so the player's preferences survive. */
export function resetProgress(): void {
  removeKey(STORAGE_KEYS.bestScore);
  removeKey(STORAGE_KEYS.playerStats);
  removeKey(STORAGE_KEYS.achievements);
  removeKey(STORAGE_KEYS.dailyChallenge);
}
