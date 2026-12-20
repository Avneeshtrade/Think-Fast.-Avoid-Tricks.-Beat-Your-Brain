import { GAME_RULES } from './rules';
import type {
  AchievementId,
  DailyChallengeRecord,
  GameResult,
  PlayerStats,
  UnlockedAchievements,
} from './types';

/**
 * Pure functions that turn a finished round into updated statistics,
 * achievements and daily-challenge records. No storage or React here,
 * which keeps the logic in one place and easy to test.
 */

export interface AchievementDefinition {
  id: AchievementId;
  title: string;
  description: string;
}

export const ACHIEVEMENTS: readonly AchievementDefinition[] = [
  { id: 'first_game', title: 'First Game', description: 'Finish your first round.' },
  { id: 'perfect_score', title: 'Perfect Score', description: 'Answer all 10 questions correctly.' },
  { id: 'speed_master', title: 'Speed Master', description: 'Get 8+ correct with an average answer time under 3 seconds.' },
  { id: 'brain_champion', title: 'Brain Champion', description: 'Score 1,000 points or more in one round.' },
  { id: 'three_wins', title: 'Three Consecutive Wins', description: `Win 3 rounds in a row (${GAME_RULES.winAccuracy}%+ accuracy).` },
  { id: 'hundred_questions', title: '100 Questions Completed', description: 'Play through 100 questions in total.' },
  { id: 'daily_devotee', title: 'Daily Devotee', description: 'Complete a daily challenge.' },
];

export const SPEED_MASTER_MIN_CORRECT = 8;
export const SPEED_MASTER_MAX_AVG_MS = 3000;
export const BRAIN_CHAMPION_SCORE = 1000;

export function isWin(result: GameResult): boolean {
  return result.accuracy >= GAME_RULES.winAccuracy;
}

export function applyGameResult(stats: PlayerStats, result: GameResult): PlayerStats {
  const answered = result.correct + result.incorrect;
  return {
    ...stats,
    gamesPlayed: stats.gamesPlayed + 1,
    highestScore: Math.max(stats.highestScore, result.score),
    totalCorrect: stats.totalCorrect + result.correct,
    totalAnswered: stats.totalAnswered + answered,
    totalQuestionsPlayed: stats.totalQuestionsPlayed + result.totalQuestions,
    bestStreak: Math.max(stats.bestStreak, result.highestStreak),
    consecutiveWins: isWin(result) ? stats.consecutiveWins + 1 : 0,
  };
}

/** Average response time of correct answers only, or null if there were none. */
export function averageCorrectResponseMs(result: GameResult): number | null {
  const times = result.answers
    .filter((answer) => answer.isCorrect && answer.responseTimeMs !== null)
    .map((answer) => answer.responseTimeMs as number);
  if (times.length === 0) return null;
  return times.reduce((sum, t) => sum + t, 0) / times.length;
}

/** Returns achievements newly earned by this result (given stats already updated with it). */
export function evaluateAchievements(
  updatedStats: PlayerStats,
  result: GameResult,
  alreadyUnlocked: UnlockedAchievements,
): AchievementId[] {
  const earned: AchievementId[] = [];
  const check = (id: AchievementId, condition: boolean): void => {
    if (condition && !alreadyUnlocked[id]) earned.push(id);
  };
  const avgCorrect = averageCorrectResponseMs(result);

  check('first_game', updatedStats.gamesPlayed >= 1);
  check('perfect_score', result.totalQuestions > 0 && result.correct === result.totalQuestions);
  check(
    'speed_master',
    result.correct >= SPEED_MASTER_MIN_CORRECT && avgCorrect !== null && avgCorrect < SPEED_MASTER_MAX_AVG_MS,
  );
  check('brain_champion', result.score >= BRAIN_CHAMPION_SCORE);
  check('three_wins', updatedStats.consecutiveWins >= 3);
  check('hundred_questions', updatedStats.totalQuestionsPlayed >= 100);
  check('daily_devotee', result.mode === 'daily');
  return earned;
}

export function updateDailyRecord(
  previous: DailyChallengeRecord | null,
  result: GameResult,
  dateKey: string,
): DailyChallengeRecord {
  const sameDay = previous !== null && previous.dateKey === dateKey;
  return {
    dateKey,
    completed: true,
    bestScore: sameDay ? Math.max(previous.bestScore, result.score) : result.score,
    lastScore: result.score,
    attempts: sameDay ? previous.attempts + 1 : 1,
  };
}

export function getPerformanceMessage(accuracy: number): { title: string; message: string } {
  if (accuracy === 100) return { title: 'Flawless Mind!', message: 'Your brain could not be tricked even once.' };
  if (accuracy >= 80) return { title: 'Brain Champion!', message: 'Sharp, fast and hard to fool. Impressive.' };
  if (accuracy >= GAME_RULES.winAccuracy) return { title: 'Great Thinking!', message: 'You beat your brain this time. Can you go higher?' };
  if (accuracy >= 50) return { title: 'Not Bad!', message: 'Your brain tricked you a few times. Slow down on the sneaky ones.' };
  if (accuracy >= 30) return { title: 'Brain Tricked You!', message: 'Those traps got you. Read every word carefully.' };
  return { title: "Don't Trust Your Brain!", message: 'Warm-up round complete. The next one is yours.' };
}
