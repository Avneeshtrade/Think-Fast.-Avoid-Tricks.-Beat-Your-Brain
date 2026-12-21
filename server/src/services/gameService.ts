import { withTransaction, type Db, type DbClient } from '../db/pool';
import { badRequest, conflict, notFound } from '../errors';
import { DAILY_DIFFICULTY, GAME_RULES } from '../shared/rules';
import { QuestionManager } from '../shared/questionSelection';
import { scoreAnswer, type AnswerOutcome } from '../shared/scoring';
import { applyGameResult, evaluateAchievements, updateDailyRecord } from '../shared/progress';
import { calculateAccuracy, dailySeed, mulberry32 } from '../shared/helpers';
import type {
  AnswerFeedback,
  AnswerRecord,
  AnswerSubmission,
  DailyChallengeRecord,
  Difficulty,
  GameCompletion,
  GameMode,
  GameResult,
  GameSessionStart,
  Question,
} from '../shared/types';
import { QuestionService, toPublicQuestion } from './questionService';
import { getAchievements, getProfile, statsFromRow, type StatsRow } from './userService';

interface SessionRow {
  id: string;
  /** NULL for a round started by a guest (not logged in). */
  user_id: string | null;
  mode: GameMode;
  difficulty: Difficulty;
  date_key: string | null;
  question_ids: string[];
  served_options: string[][];
  status: 'active' | 'completed' | 'abandoned';
  score: number;
  streak: number;
  highest_streak: number;
  correct: number;
  incorrect: number;
  unanswered: number;
  started_at: Date;
  completed_at: Date | null;
}

interface AnswerRow {
  position: number;
  question_id: string;
  selected: string | null;
  is_correct: boolean;
  response_time_ms: number | null;
  points_awarded: number;
}

const DATE_KEY = /^\d{4}-\d{2}-\d{2}$/;
const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * The daily challenge follows the player's local date, but only within one day of
 * the server's UTC date (covers every timezone, prevents playing future days).
 */
export function resolveDailyDateKey(clientDateKey: string | undefined, now = new Date()): string {
  const serverKey = now.toISOString().slice(0, 10);
  if (!clientDateKey || !DATE_KEY.test(clientDateKey)) return serverKey;
  const client = Date.parse(`${clientDateKey}T00:00:00Z`);
  const server = Date.parse(`${serverKey}T00:00:00Z`);
  if (Number.isNaN(client) || Math.abs(client - server) > DAY_MS) return serverKey;
  return clientDateKey;
}

/** Round timing from the server's environment (QUESTION_SECONDS, MEMORIZE_SECONDS). */
export interface GameTiming {
  questionSeconds: number;
  memorizeSeconds: number;
}

export class GameService {
  private readonly db: Db;
  private readonly questions: QuestionService;
  private readonly timing: GameTiming;

  constructor(db: Db, questions: QuestionService, timing: GameTiming = { questionSeconds: GAME_RULES.secondsPerQuestion, memorizeSeconds: 5 }) {
    this.db = db;
    this.questions = questions;
    this.timing = timing;
  }

  /** Picks the round's questions on the server and stores the session. Answers are never sent. */
  async startSession(
    userId: string | null,
    input: { mode: GameMode; difficulty?: Difficulty; dateKey?: string },
  ): Promise<GameSessionStart> {
    const bank = await this.questions.getActive();
    if (bank.length < GAME_RULES.questionsPerRound) throw new Error('The question bank has too few active questions.');

    let difficulty: Difficulty = input.difficulty ?? 'medium';
    let dateKey: string | null = null;
    let random: () => number = Math.random;
    let avoidIds: string[] = [];

    if (input.mode === 'daily') {
      dateKey = resolveDailyDateKey(input.dateKey);
      difficulty = DAILY_DIFFICULTY;
      random = mulberry32(dailySeed(dateKey));
    } else if (userId) {
      // Avoid repeating the previous classic round's questions.
      const { rows } = await this.db.query<{ question_ids: string[] }>(
        `SELECT question_ids FROM game_sessions WHERE user_id = $1 AND mode = 'classic' ORDER BY started_at DESC LIMIT 1`,
        [userId],
      );
      avoidIds = rows[0]?.question_ids ?? [];
    }

    const selected = new QuestionManager(bank, random).buildSession({ difficulty, avoidIds });
    const { rows } = await this.db.query<{ id: string }>(
      `INSERT INTO game_sessions (user_id, mode, difficulty, date_key, question_ids, served_options)
       VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
      [userId, input.mode, difficulty, dateKey, selected.map((q) => q.id), JSON.stringify(selected.map((q) => q.options))],
    );

    return {
      sessionId: rows[0].id,
      mode: input.mode,
      difficulty,
      dateKey,
      secondsPerQuestion: this.timing.questionSeconds,
      // Every memory question uses the same memorize time (MEMORIZE_SECONDS), whatever is stored per question.
      questions: selected.map((question) => {
        const pub = toPublicQuestion(question);
        return pub.memorize ? { ...pub, memorize: { ...pub.memorize, durationMs: Math.round(this.timing.memorizeSeconds * 1000) } } : pub;
      }),
    };
  }

  /** Validates and scores one answer. Answers must arrive in order, once each. */
  async submitAnswer(userId: string | null, sessionId: string, submission: AnswerSubmission): Promise<AnswerFeedback> {
    return withTransaction(this.db, async (client) => {
      const session = await this.lockSession(client, userId, sessionId);
      if (session.status !== 'active') throw conflict('This game is already finished.');

      const position = session.correct + session.incorrect + session.unanswered;
      if (position >= session.question_ids.length) throw conflict('All questions have already been answered.');
      if (submission.questionId !== session.question_ids[position]) {
        throw conflict('Answer does not match the current question.');
      }

      const question = await this.questions.getById(submission.questionId);
      if (!question) throw notFound('Question not found.');

      const servedOptions = session.served_options[position] ?? question.options;
      if (submission.selected !== null && !servedOptions.includes(submission.selected)) {
        throw badRequest('Selected answer is not one of the options.');
      }

      const timedOut = submission.selected === null;
      const isCorrect = !timedOut && submission.selected === question.correctAnswer;
      const outcome: AnswerOutcome = timedOut ? 'timeout' : isCorrect ? 'correct' : 'wrong';
      const scored = scoreAnswer(session.streak, outcome);
      const maxMs = this.timing.questionSeconds * 1000;
      const responseTimeMs =
        timedOut || submission.responseTimeMs === null ? null : Math.min(Math.max(Math.round(submission.responseTimeMs), 0), maxMs);

      await client.query(
        `INSERT INTO game_answers (session_id, position, question_id, selected, is_correct, response_time_ms, points_awarded, bonus_points)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [sessionId, position, question.id, submission.selected, isCorrect, responseTimeMs, scored.pointsAwarded, scored.bonusPoints],
      );

      const score = session.score + scored.pointsAwarded;
      await client.query(
        `UPDATE game_sessions SET
           score = $2, streak = $3, highest_streak = GREATEST(highest_streak, $3),
           correct = correct + $4, incorrect = incorrect + $5, unanswered = unanswered + $6
         WHERE id = $1`,
        [sessionId, score, scored.streak, outcome === 'correct' ? 1 : 0, outcome === 'wrong' ? 1 : 0, outcome === 'timeout' ? 1 : 0],
      );

      return {
        questionId: question.id,
        isCorrect,
        timedOut,
        correctAnswer: question.correctAnswer,
        explanation: question.explanation,
        pointsAwarded: scored.pointsAwarded,
        basePoints: scored.basePoints,
        bonusPoints: scored.bonusPoints,
        score,
        streak: scored.streak,
      };
    });
  }

  /**
   * Finishes the round: updates stats, achievements, best score and daily record in one transaction.
   * Guests get the scored result only (profile: null); their progress is kept on their device.
   * A guest round finished after the player logged in mid-round is saved to their account.
   */
  async completeSession(userId: string | null, sessionId: string): Promise<GameCompletion> {
    return withTransaction(this.db, async (client) => {
      const session = await this.lockSession(client, userId, sessionId);
      if (session.status === 'abandoned') throw conflict('This game was abandoned.');
      const answers = await this.loadAnswers(client, sessionId);

      if (!userId) {
        if (answers.length < session.question_ids.length && session.status !== 'completed') {
          throw conflict('Answer every question before finishing.');
        }
        if (session.status !== 'completed') {
          const guestResult = await this.buildResult(session, answers);
          await client.query(
            `UPDATE game_sessions SET status = 'completed', accuracy = $2, average_response_ms = $3, completed_at = now() WHERE id = $1`,
            [sessionId, guestResult.accuracy, guestResult.averageResponseMs],
          );
        }
        const done = await client.query<SessionRow>('SELECT * FROM game_sessions WHERE id = $1', [sessionId]);
        const result = await this.buildResult(done.rows[0], answers);
        return { result, newAchievements: [], previousBest: 0, isNewBest: false, profile: null };
      }

      if (session.user_id === null && session.status === 'active') {
        // Started as a guest, logged in during the round: the round now belongs to this account.
        await client.query('UPDATE game_sessions SET user_id = $2 WHERE id = $1', [sessionId, userId]);
        session.user_id = userId;
      }

      if (session.status === 'completed') {
        // Idempotent: repeat calls return the stored result without double-counting.
        const result = await this.buildResult(session, answers);
        const profile = await getProfile(client, userId);
        return { result, newAchievements: [], previousBest: profile.bestScore, isNewBest: false, profile };
      }
      if (answers.length < session.question_ids.length) throw conflict('Answer every question before finishing.');

      const result = await this.buildResult(session, answers);

      // Lock the stats row so concurrent games cannot lose updates.
      await client.query('INSERT INTO user_stats (user_id) VALUES ($1) ON CONFLICT DO NOTHING', [userId]);
      const statsRow = await client.query<StatsRow>('SELECT * FROM user_stats WHERE user_id = $1 FOR UPDATE', [userId]);
      const currentStats = statsFromRow(statsRow.rows[0]);
      const previousBest = currentStats.highestScore;

      const nextStats = applyGameResult(currentStats, result);
      const alreadyUnlocked = await getAchievements(client, userId);
      const newAchievements = evaluateAchievements(nextStats, result, alreadyUnlocked);
      for (const id of newAchievements) {
        await client.query(
          'INSERT INTO user_achievements (user_id, achievement_id) VALUES ($1, $2) ON CONFLICT DO NOTHING',
          [userId, id],
        );
      }
      nextStats.totalAchievements = Object.keys(alreadyUnlocked).length + newAchievements.length;

      await client.query(
        `UPDATE user_stats SET games_played = $2, highest_score = $3, total_correct = $4, total_answered = $5,
           total_questions_played = $6, best_streak = $7, consecutive_wins = $8, total_achievements = $9, updated_at = now()
         WHERE user_id = $1`,
        [
          userId,
          nextStats.gamesPlayed,
          nextStats.highestScore,
          nextStats.totalCorrect,
          nextStats.totalAnswered,
          nextStats.totalQuestionsPlayed,
          nextStats.bestStreak,
          nextStats.consecutiveWins,
          nextStats.totalAchievements,
        ],
      );

      if (session.mode === 'daily' && session.date_key) {
        const existing = await client.query<{ date_key: string; completed: boolean; best_score: number; last_score: number; attempts: number }>(
          'SELECT date_key, completed, best_score, last_score, attempts FROM daily_challenges WHERE user_id = $1 AND date_key = $2 FOR UPDATE',
          [userId, session.date_key],
        );
        const previous: DailyChallengeRecord | null = existing.rows[0]
          ? {
              dateKey: existing.rows[0].date_key,
              completed: existing.rows[0].completed,
              bestScore: existing.rows[0].best_score,
              lastScore: existing.rows[0].last_score,
              attempts: existing.rows[0].attempts,
            }
          : null;
        const next = updateDailyRecord(previous, result, session.date_key);
        await client.query(
          `INSERT INTO daily_challenges (user_id, date_key, completed, best_score, last_score, attempts)
           VALUES ($1, $2, $3, $4, $5, $6)
           ON CONFLICT (user_id, date_key) DO UPDATE SET
             completed = EXCLUDED.completed, best_score = EXCLUDED.best_score,
             last_score = EXCLUDED.last_score, attempts = EXCLUDED.attempts, updated_at = now()`,
          [userId, next.dateKey, next.completed, next.bestScore, next.lastScore, next.attempts],
        );
      }

      await client.query(
        `UPDATE game_sessions SET status = 'completed', accuracy = $2, average_response_ms = $3, completed_at = now() WHERE id = $1`,
        [sessionId, result.accuracy, result.averageResponseMs],
      );

      const profile = await getProfile(client, userId);
      return { result, newAchievements, previousBest, isNewBest: result.score > previousBest, profile };
    });
  }

  async abandonSession(userId: string | null, sessionId: string): Promise<void> {
    const { rowCount } = await this.db.query(
      `UPDATE game_sessions SET status = 'abandoned', completed_at = now()
       WHERE id = $1 AND (user_id IS NULL OR user_id = $2) AND status = 'active'`,
      [sessionId, userId],
    );
    if (!rowCount) {
      const exists = await this.db.query('SELECT 1 FROM game_sessions WHERE id = $1 AND (user_id IS NULL OR user_id = $2)', [
        sessionId,
        userId,
      ]);
      if (!exists.rowCount) throw notFound('Game not found.');
    }
  }

  /** Recent completed games (summary only). */
  async history(userId: string, limit: number): Promise<
    { sessionId: string; mode: GameMode; difficulty: Difficulty; dateKey: string | null; score: number; accuracy: number; completedAt: string }[]
  > {
    const { rows } = await this.db.query<{
      id: string;
      mode: GameMode;
      difficulty: Difficulty;
      date_key: string | null;
      score: number;
      accuracy: number;
      completed_at: Date;
    }>(
      `SELECT id, mode, difficulty, date_key, score, accuracy, completed_at FROM game_sessions
       WHERE user_id = $1 AND status = 'completed' ORDER BY completed_at DESC LIMIT $2`,
      [userId, limit],
    );
    return rows.map((row) => ({
      sessionId: row.id,
      mode: row.mode,
      difficulty: row.difficulty,
      dateKey: row.date_key,
      score: row.score,
      accuracy: row.accuracy,
      completedAt: row.completed_at.toISOString(),
    }));
  }

  /** Full result (with answers and explanations) of a completed game. */
  async getResult(userId: string, sessionId: string): Promise<GameResult> {
    const { rows } = await this.db.query<SessionRow>('SELECT * FROM game_sessions WHERE id = $1 AND user_id = $2', [sessionId, userId]);
    const session = rows[0];
    if (!session) throw notFound('Game not found.');
    if (session.status !== 'completed') throw conflict('This game is not finished.');
    const client = this.db;
    const answers = await this.loadAnswers(client, sessionId);
    return this.buildResult(session, answers);
  }

  // -------------------------------------------------------------------------

  /**
   * A player may use their own rounds and guest rounds (whose random id only the player who
   * started them knows). A guest (userId null) may only use guest rounds.
   */
  private async lockSession(client: DbClient, userId: string | null, sessionId: string): Promise<SessionRow> {
    const { rows } = await client.query<SessionRow>(
      'SELECT * FROM game_sessions WHERE id = $1 AND (user_id IS NULL OR user_id = $2) FOR UPDATE',
      [sessionId, userId],
    );
    if (!rows[0]) throw notFound('Game not found.');
    return rows[0];
  }

  private async loadAnswers(client: DbClient | Db, sessionId: string): Promise<AnswerRow[]> {
    const { rows } = await client.query<AnswerRow>(
      `SELECT position, question_id, selected, is_correct, response_time_ms, points_awarded
       FROM game_answers WHERE session_id = $1 ORDER BY position`,
      [sessionId],
    );
    return rows;
  }

  private async buildResult(session: SessionRow, answers: AnswerRow[]): Promise<GameResult> {
    const records: AnswerRecord[] = [];
    for (const answer of answers) {
      const question = await this.questions.getById(answer.question_id);
      if (!question) continue;
      const served = session.served_options[answer.position];
      const shown: Question = served && served.length === 4 ? { ...question, options: served as Question['options'] } : question;
      records.push({
        question: shown,
        selected: answer.selected,
        isCorrect: answer.is_correct,
        responseTimeMs: answer.response_time_ms,
        pointsAwarded: answer.points_awarded,
      });
    }
    const times = answers.filter((a) => a.response_time_ms !== null).map((a) => a.response_time_ms as number);
    const total = session.question_ids.length;
    return {
      sessionId: session.id,
      mode: session.mode,
      difficulty: session.difficulty,
      dateKey: session.date_key,
      score: session.score,
      correct: session.correct,
      incorrect: session.incorrect,
      unanswered: session.unanswered,
      totalQuestions: total,
      accuracy: calculateAccuracy(session.correct, total),
      highestStreak: session.highest_streak,
      averageResponseMs: times.length ? Math.round(times.reduce((sum, t) => sum + t, 0) / times.length) : null,
      answers: records,
      completedAt: (session.completed_at ?? new Date()).getTime(),
    };
  }
}
