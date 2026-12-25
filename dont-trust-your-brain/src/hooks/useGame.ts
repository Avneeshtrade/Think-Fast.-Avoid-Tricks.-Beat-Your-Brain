import { useCallback, useEffect, useMemo, useState } from 'react';
import type {
  AnswerFeedback,
  AnswerSubmission,
  Category,
  DailyChallengeRecord,
  GameCompletion,
  GameLaunchOptions,
  GameMode,
  PlayerStats,
  Profile,
  PublicUser,
  Settings,
  UnlockedAchievements,
} from '../game/types/game.types';
import { audioService } from '../services/audioService';
import { ApiError, api } from '../services/apiClient';
import * as storage from '../services/storageService';
import { toDateKey } from '../utils/helpers';

export type ResultSummary = GameCompletion;

export interface GameController {
  settings: Settings;
  /** Categories used for classic rounds ; null = all of them. */
  categories: Category[] | null;
  stats: PlayerStats;
  bestScore: number;
  achievements: UnlockedAchievements;
  daily: DailyChallengeRecord | null;
  todayKey: string;
  isDailyCompletedToday: boolean;
  profileLoading: boolean;
  launch: GameLaunchOptions | null;
  launchKey: number;
  starting: boolean;
  lastSummary: ResultSummary | null;
  /** Asks the backend for a new round. Resolves false and sets `error` on failure.
   *  Passing `categories` remembers them for this and later classic rounds. Exam mode needs an `examId`. */
  startGame: (mode: GameMode, categories?: Category[] | null, examId?: string) => Promise<boolean>;
  submitAnswer: (submission: AnswerSubmission) => Promise<AnswerFeedback>;
  completeGame: () => Promise<ResultSummary>;
  abandonGame: () => void;
  updateSettings: (patch: Partial<Settings>) => void;
  resetProgress: () => Promise<void>;
  error: string | null;
  clearError: () => void;
}

function describeError(error: unknown): string {
  if (error instanceof ApiError) return error.message;
  if (error instanceof Error) return error.message;
  return 'Something went wrong.';
}

/**
 * Application-level game state. The backend (PostgreSQL) is the source of truth
 * for questions, scores, stats and achievements; LocalStorage keeps a cached copy
 * so the home screen renders instantly and settings work before signing in.
 */
export function useGame(user: PublicUser | null, authStatus: 'loading' | 'authenticated' | 'anonymous'): GameController {
  const [settings, setSettings] = useState<Settings>(() => storage.loadSettings());
  const [categories, setCategories] = useState<Category[] | null>(() => storage.loadCategories());
  const [stats, setStats] = useState<PlayerStats>(() => storage.loadStats());
  const [bestScore, setBestScore] = useState<number>(() => storage.loadBestScore());
  const [achievements, setAchievements] = useState<UnlockedAchievements>(() => storage.loadAchievements());
  const [daily, setDaily] = useState<DailyChallengeRecord | null>(() => storage.loadDailyChallenge());
  const [profileLoading, setProfileLoading] = useState(false);
  const [launch, setLaunch] = useState<GameLaunchOptions | null>(null);
  const [launchKey, setLaunchKey] = useState(0);
  const [starting, setStarting] = useState(false);
  const [lastSummary, setLastSummary] = useState<ResultSummary | null>(null);
  const [todayKey, setTodayKey] = useState(() => toDateKey());
  const [error, setError] = useState<string | null>(null);

  /** Applies a profile from the server and caches it locally. */
  const applyProfile = useCallback((profile: Profile, includeSettings: boolean) => {
    setStats(profile.stats);
    setBestScore(profile.bestScore);
    setAchievements(profile.achievements);
    setDaily(profile.daily);
    storage.saveStats(profile.stats);
    storage.saveBestScore(profile.bestScore);
    storage.saveAchievements(profile.achievements);
    if (profile.daily) storage.saveDailyChallenge(profile.daily);
    if (includeSettings) {
      setSettings(profile.settings);
      storage.saveSettings(profile.settings);
    }
  }, []);

  // Load the profile whenever a user signs in; clear cached progress on sign-out.
  const userId = user?.id ?? null;
  useEffect(() => {
    if (authStatus === 'loading') return undefined;
    if (!userId) {
      storage.resetProgress();
      setStats(storage.loadStats());
      setBestScore(0);
      setAchievements({});
      setDaily(null);
      setLastSummary(null);
      setLaunch(null);
      return undefined;
    }
    let cancelled = false;
    setProfileLoading(true);
    api
      .getProfile()
      .then((profile) => {
        if (!cancelled) applyProfile(profile, true);
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(describeError(err));
      })
      .finally(() => {
        if (!cancelled) setProfileLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [userId, authStatus, applyProfile]);

  useEffect(() => {
    audioService.setSoundEnabled(settings.soundEnabled);
    audioService.setMusicEnabled(settings.musicEnabled);
  }, [settings.soundEnabled, settings.musicEnabled]);

  useEffect(() => {
    document.documentElement.classList.toggle('no-anim', !settings.animationsEnabled);
  }, [settings.animationsEnabled]);

  useEffect(() => {
    const id = window.setInterval(() => setTodayKey(toDateKey()), 60_000);
    return () => window.clearInterval(id);
  }, []);

  const startGame = useCallback(
    async (mode: GameMode, picked?: Category[] | null, examId?: string): Promise<boolean> => {
      setStarting(true);
      setError(null);
      const chosen = picked === undefined ? categories : picked;
      if (picked !== undefined) {
        setCategories(picked);
        storage.saveCategories(picked);
      }
      try {
        const dateKey = toDateKey();
        setTodayKey(dateKey);
        // The daily challenge is the same for everyone, so categories only apply to classic rounds.
        const session = await api.startGame(mode, settings.difficulty, dateKey, mode === 'classic' && chosen ? chosen : undefined, examId);
        setLaunch({ session, animationsEnabled: settings.animationsEnabled });
        setLaunchKey((key) => key + 1);
        return true;
      } catch (err) {
        setError(describeError(err));
        return false;
      } finally {
        setStarting(false);
      }
    },
    [settings.difficulty, settings.animationsEnabled, categories],
  );

  const sessionId = launch?.session.sessionId ?? null;

  const submitAnswer = useCallback(
    async (submission: AnswerSubmission): Promise<AnswerFeedback> => {
      if (!sessionId) throw new Error('No active game.');
      try {
        return await api.submitAnswer(sessionId, submission);
      } catch (err) {
        // One automatic retry for flaky mobile connections.
        if (err instanceof ApiError && err.isNetworkError) return api.submitAnswer(sessionId, submission);
        throw err;
      }
    },
    [sessionId],
  );

  const completeGame = useCallback(async (): Promise<ResultSummary> => {
    if (!sessionId) throw new Error('No active game.');
    const completion = await api.completeGame(sessionId);
    applyProfile(completion.profile, false);
    setLastSummary(completion);
    return completion;
  }, [sessionId, applyProfile]);

  const abandonGame = useCallback(() => {
    if (sessionId) void api.abandonGame(sessionId).catch(() => undefined);
  }, [sessionId]);

  const updateSettings = useCallback(
    (patch: Partial<Settings>) => {
      setSettings((current) => {
        const next = { ...current, ...patch };
        storage.saveSettings(next);
        if (userId) void api.saveSettings(next).catch(() => undefined);
        return next;
      });
    },
    [userId],
  );

  const resetProgress = useCallback(async () => {
    const profile = await api.resetProgress();
    applyProfile(profile, false);
    setLastSummary(null);
  }, [applyProfile]);

  const clearError = useCallback(() => setError(null), []);

  const isDailyCompletedToday = daily !== null && daily.dateKey === todayKey && daily.completed;

  return useMemo(
    () => ({
      settings,
      categories,
      stats,
      bestScore,
      achievements,
      daily,
      todayKey,
      isDailyCompletedToday,
      profileLoading,
      launch,
      launchKey,
      starting,
      lastSummary,
      startGame,
      submitAnswer,
      completeGame,
      abandonGame,
      updateSettings,
      resetProgress,
      error,
      clearError,
    }),
    [
      settings,
      categories,
      stats,
      bestScore,
      achievements,
      daily,
      todayKey,
      isDailyCompletedToday,
      profileLoading,
      launch,
      launchKey,
      starting,
      lastSummary,
      startGame,
      submitAnswer,
      completeGame,
      abandonGame,
      updateSettings,
      resetProgress,
      error,
      clearError,
    ],
  );
}
