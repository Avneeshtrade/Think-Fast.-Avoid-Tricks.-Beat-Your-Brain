import { GAME_RULES } from './rules';
import { calculateAccuracy } from './helpers';

export type AnswerOutcome = 'correct' | 'wrong' | 'timeout';

export interface ScoreOutcome {
  pointsAwarded: number;
  basePoints: number;
  bonusPoints: number;
  streak: number;
}

/**
 * Scores one answer given the streak before it.
 * Correct = 100. Every time the streak reaches a multiple of 3 (3, 6, 9 …)
 * a 50-point bonus is added. Wrong answers and timeouts give 0 and reset the streak.
 * The backend uses this to score answers; it is pure so it is easy to test.
 */
export function scoreAnswer(streakBefore: number, outcome: AnswerOutcome): ScoreOutcome {
  if (outcome !== 'correct') {
    const points = outcome === 'wrong' ? GAME_RULES.pointsWrong : GAME_RULES.pointsTimeout;
    return { pointsAwarded: points, basePoints: points, bonusPoints: 0, streak: 0 };
  }
  const streak = streakBefore + 1;
  const bonusPoints = streak % GAME_RULES.streakForBonus === 0 ? GAME_RULES.streakBonus : 0;
  return {
    pointsAwarded: GAME_RULES.pointsCorrect + bonusPoints,
    basePoints: GAME_RULES.pointsCorrect,
    bonusPoints,
    streak,
  };
}

export interface ScoreSnapshot {
  score: number;
  streak: number;
  highestStreak: number;
  correct: number;
  incorrect: number;
  unanswered: number;
  answeredCount: number;
  accuracy: number;
}

/** Accumulates a round's score from a sequence of outcomes. */
export class ScoreManager {
  private score = 0;
  private streak = 0;
  private highestStreak = 0;
  private correct = 0;
  private incorrect = 0;
  private unanswered = 0;
  private readonly totalQuestions: number;

  constructor(totalQuestions: number = GAME_RULES.questionsPerRound) {
    this.totalQuestions = totalQuestions;
  }

  record(outcome: AnswerOutcome): ScoreOutcome {
    const result = scoreAnswer(this.streak, outcome);
    this.streak = result.streak;
    this.highestStreak = Math.max(this.highestStreak, this.streak);
    this.score += result.pointsAwarded;
    if (outcome === 'correct') this.correct += 1;
    else if (outcome === 'wrong') this.incorrect += 1;
    else this.unanswered += 1;
    return result;
  }

  recordCorrect(): ScoreOutcome {
    return this.record('correct');
  }

  recordIncorrect(): ScoreOutcome {
    return this.record('wrong');
  }

  recordTimeout(): ScoreOutcome {
    return this.record('timeout');
  }

  snapshot(): ScoreSnapshot {
    return {
      score: this.score,
      streak: this.streak,
      highestStreak: this.highestStreak,
      correct: this.correct,
      incorrect: this.incorrect,
      unanswered: this.unanswered,
      answeredCount: this.correct + this.incorrect + this.unanswered,
      accuracy: calculateAccuracy(this.correct, this.totalQuestions),
    };
  }
}
