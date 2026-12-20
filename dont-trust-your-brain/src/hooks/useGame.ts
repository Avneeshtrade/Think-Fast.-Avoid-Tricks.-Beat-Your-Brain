import { useCallback, useEffect, useMemo, useState } from 'react';
import type {
  AnswerFeedback,
  AnswerSubmission,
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
import { applyGameResult, evaluateAchievements, updateDailyRecord } from '../services/progressService';
import { toDateKey } from '../utils/helpers';

export type ResultSummary = GameCompletion;

export interface GameController {
  settings: Settings;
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
  /** Asks the backend for a new round. Resolves false and sets `error` on failure. */
  startGame: (mode: GameMode) => Promise<boolean>;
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
export function useGame(
  user: PublicUser | null,
  authStatus: 'loading' | 'authenticated' | 'anonymous',
  allowGuestPlay = false,
): GameController {
  const [settings, setSettings] = useState<Settings>(() => storage.loadSettings());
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
    if (!userId && allowGuestPlay) {
      // Guest: progress lives only on this device, in its own storage namespace.
      storage.setStorageNamespace('guest');
      setStats(storage.loadStats());
      setBestScore(storage.loadBestScore());
      setAchievements(storage.loadAchievements());
      setDaily(storage.loadDailyChallenge());
      setLastSummary(null);
      return undefined;
    }
    storage.setStorageNamespace('account');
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
  }, [userId, authStatus, applyProfile, allowGuestPlay]);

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
    async (mode: GameMode): Promise<boolean> => {
      setStarting(true);
      setError(null);
      try {
        const dateKey = toDateKey();
        setTodayKey(dateKey);
        const session = await api.startGame(mode, settings.difficulty, dateKey);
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
    [settings.difficulty, settings.animationsEnabled],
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
    if (completion.profile) {
      applyProfile(completion.profile, false);
      setLastSummary(completion);
      return completion;
    }
    // Guest round: the server scored it; apply the same progress rules locally.
    const { result } = completion;
    const previousBest = storage.loadBestScore();
    const currentAchievements = storage.loadAchievements();
    const nextStats = applyGameResult(storage.loadStats(), result);
    const newAchievements = evaluateAchievements(nextStats, result, currentAchievements);
    const now = Date.now();
    const nextAchievements = { ...currentAchievements };
    for (const id of newAchievements) nextAchievements[id] = now;
    nextStats.totalAchievements = Object.keys(nextAchievements).length;
    const nextBest = Math.max(previousBest, result.score);
    storage.saveStats(nextStats);
    storage.saveBestScore(nextBest);
    storage.saveAchievements(nextAchievements);
    setStats(nextStats);
    setBestScore(nextBest);
    setAchievements(nextAchievements);
    if (result.mode === 'daily' && result.dateKey) {
      const nextDaily = updateDailyRecord(storage.loadDailyChallenge(), result, result.dateKey);
      storage.saveDailyChallenge(nextDaily);
      setDaily(nextDaily);
    }
    const summary: ResultSummary = { ...completion, newAchievements, previousBest, isNewBest: result.score > previousBest };
    setLastSummary(summary);
    return summary;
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
    if (!userId) {
      storage.resetProgress();
      setStats(storage.loadStats());
      setBestScore(0);
      setAchievements({});
      setDaily(null);
      setLastSummary(null);
      return;
    }
    const profile = await api.resetProgress();
    applyProfile(profile, false);
    setLastSummary(null);
  }, [applyProfile, userId]);

  const clearError = useCallback(() => setError(null), []);

  const isDailyCompletedToday = daily !== null && daily.dateKey === todayKey && daily.completed;

  return useMemo(
    () => ({
      settings,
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
