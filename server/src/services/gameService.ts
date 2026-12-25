import { withTransaction, type Db, type DbClient } from '../db/pool';
import { badRequest, conflict, HttpError, notFound } from '../errors';
import { EXAM_DIFFICULTY, EXAM_RULES, findExam, type Exam } from '../shared/exams';
import { DAILY_DIFFICULTY, DIFFICULTY_ORDER, DIFFICULTY_PLAN, GAME_RULES, PLAY_CATEGORIES } from '../shared/rules';
import { QuestionManager } from '../shared/questionSelection';
import { scoreAnswer, type AnswerOutcome } from '../shared/scoring';
import { applyGameResult, evaluateAchievements, updateDailyRecord } from '../shared/progress';
import { calculateAccuracy, dailySeed, mulberry32, shuffle } from '../shared/helpers';
import type {
  AnswerFeedback,
  AnswerRecord,
  AnswerSubmission,
  Category,
  DailyChallengeRecord,
  Difficulty,
  ExamReport,
  GameCompletion,
  GameMode,
  GameResult,
  GameSessionStart,
  Question,
} from '../shared/types';
import { AI_CATEGORIES } from './adminQuestionService';
import { QuestionService, toPublicQuestion } from './questionService';
import type { QuestionSupply, SupplyRequest } from './questionSupply';
import type { SettingsService } from './settingsService';
import { getAchievements, getProfile, statsFromRow, type StatsRow } from './userService';

interface SessionRow {
  id: string;
  user_id: string;
  mode: GameMode;
  difficulty: Difficulty;
  date_key: string | null;
  exam_id: string | null;
  question_ids: string[];
  served_options: string[][];
  /** Answer time this round started with (null for rounds older than this setting). */
  question_seconds: number | null;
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

interface RoundRequest {
  mode: GameMode;
  difficulty: Difficulty;
  dateKey: string | null;
  /** Categories the round may use. */
  allowed: readonly Category[];
  /** The day's shared questions (daily mode only). */
  dailyIds: string[];
}

/** After this long, a player who is waiting for new questions gets an answer instead of another Gemini attempt. */
const GENERATION_LIMIT_MS = 30_000;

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

/** One test: spread evenly over the exam's sections, easier questions first, options shuffled. */
export function pickExamQuestions(pool: readonly Question[]): Question[] {
  const rest = shuffle(pool);
  const used = new Map<string, number>();
  const uses = (question: Question): number => used.get(question.section ?? '') ?? 0;
  const picked: Question[] = [];
  while (picked.length < EXAM_RULES.questionsPerTest && rest.length > 0) {
    const least = Math.min(...rest.map(uses));
    const [question] = rest.splice(rest.findIndex((candidate) => uses(candidate) === least), 1);
    used.set(question.section ?? '', least + 1);
    picked.push(question);
  }
  return picked
    .sort((a, b) => DIFFICULTY_ORDER.indexOf(a.difficulty) - DIFFICULTY_ORDER.indexOf(b.difficulty))
    .map((question) => ({ ...question, options: shuffle(question.options) as Question['options'] }));
}

export class GameService {
  private readonly db: Db;
  private readonly questions: QuestionService;
  private readonly settings: SettingsService;
  private readonly supply: QuestionSupply;

  constructor(db: Db, questions: QuestionService, settings: SettingsService, supply: QuestionSupply) {
    this.db = db;
    this.questions = questions;
    this.settings = settings;
    this.supply = supply;
  }

  /** Categories with enough active questions for a whole round. Players only see these. */
  async availableCategories(): Promise<Category[]> {
    const counts = new Map<Category, number>();
    for (const { category } of await this.questions.getActive()) counts.set(category, (counts.get(category) ?? 0) + 1);
    return PLAY_CATEGORIES.filter((category) => (counts.get(category) ?? 0) >= GAME_RULES.questionsPerRound);
  }

  /**
   * Picks the round's questions on the server and stores the session. Answers are never sent.
   * A player never gets a question twice: when too few unseen ones are left, Gemini writes more first.
   */
  async startSession(
    userId: string,
    input: { mode: GameMode; difficulty?: Difficulty; dateKey?: string; categories?: Category[]; examId?: string },
  ): Promise<GameSessionStart> {
    if (input.mode === 'exam') {
      const exam = findExam(input.examId);
      if (!exam) throw badRequest('Please choose an exam.');
      return this.startExam(userId, exam);
    }
    const startedAt = Date.now();
    if ((await this.questions.getActive()).length < GAME_RULES.questionsPerRound) {
      throw new Error('The question bank has too few active questions.');
    }
    // Categories still being filled stay out of every round until they are ready.
    const ready = await this.availableCategories();
    const round: RoundRequest = {
      mode: input.mode,
      difficulty: input.difficulty ?? 'medium',
      dateKey: null,
      allowed: ready.length > 0 ? ready : PLAY_CATEGORIES,
      dailyIds: [],
    };
    let categories: Category[] | null = null;

    if (input.mode === 'daily') {
      round.dateKey = resolveDailyDateKey(input.dateKey);
      round.difficulty = DAILY_DIFFICULTY;
      round.dailyIds = await this.dailySet(round.dateKey, round.allowed);
    } else if (input.categories) {
      // Only the categories the player picked. The daily challenge ignores this: everyone gets the same questions.
      const picked = ready.filter((category) => input.categories?.includes(category));
      if (picked.length === 0) throw badRequest('Those categories are not available right now. Please pick others.');
      if (picked.length < ready.length) categories = picked;
      round.allowed = picked;
    }

    const timing = await this.settings.getTiming();
    for (;;) {
      const { started, needs } = await this.reserveRound(userId, round, timing.questionSeconds);
      if (started) {
        // Prepare the next round in the background, so the player rarely has to wait for Gemini.
        if (needs.length > 0) void this.supply.create(needs);
        return {
          sessionId: started.sessionId,
          mode: round.mode,
          difficulty: round.difficulty,
          dateKey: round.dateKey,
          categories,
          examId: null,
          secondsPerQuestion: timing.questionSeconds,
          // Every memory question uses the same memorize time, whatever is stored per question.
          questions: started.questions.map((question) => {
            const pub = toPublicQuestion(question);
            return pub.memorize ? { ...pub, memorize: { ...pub.memorize, durationMs: Math.round(timing.memorizeSeconds * 1000) } } : pub;
          }),
        };
      }
      const added = Date.now() - startedAt < GENERATION_LIMIT_MS ? await this.supply.create(needs) : 0;
      if (added === 0) throw this.noNewQuestions(needs.length > 0);
    }
  }

  /** Exams with enough approved questions for a test. */
  availableExams(): Promise<string[]> {
    return this.questions.examsWithAtLeast(EXAM_RULES.questionsPerTest);
  }

  /**
   * Starts a test for one exam. Like a normal round, it only uses questions this player has never had.
   * Unlike a normal round it never asks Gemini for more: exam questions are only served after an admin approved them.
   */
  private async startExam(userId: string, exam: Exam): Promise<GameSessionStart> {
    const bank = await this.questions.getActiveForExam(exam.id);
    if (bank.length < EXAM_RULES.questionsPerTest) {
      throw new HttpError(503, 'exam_not_ready', `${exam.name} is not ready yet. Please choose another exam.`);
    }
    const { sessionId, questions } = await withTransaction(this.db, async (client) => {
      await client.query('SELECT 1 FROM users WHERE id = $1 FOR NO KEY UPDATE', [userId]);
      const seenRows = await client.query<{ question_id: string }>('SELECT question_id FROM user_seen_questions WHERE user_id = $1', [userId]);
      const seen = new Set(seenRows.rows.map((row) => row.question_id));
      const unseen = bank.filter((question) => !seen.has(question.id));
      if (unseen.length < EXAM_RULES.questionsPerTest) {
        throw new HttpError(
          503,
          'no_new_questions',
          `There are not enough new ${exam.name} questions left for you. Please choose another exam, or come back later.`,
        );
      }

      const picked = pickExamQuestions(unseen);
      const ids = picked.map((question) => question.id);
      const { rows } = await client.query<{ id: string }>(
        `INSERT INTO game_sessions (user_id, mode, difficulty, exam_id, question_ids, served_options, question_seconds)
         VALUES ($1, 'exam', $2, $3, $4, $5, $6) RETURNING id`,
        [userId, EXAM_DIFFICULTY, exam.id, ids, JSON.stringify(picked.map((question) => question.options)), EXAM_RULES.secondsPerQuestion],
      );
      await client.query('INSERT INTO user_seen_questions (user_id, question_id, session_id) SELECT $1, unnest($2::text[]), $3', [
        userId,
        ids,
        rows[0].id,
      ]);
      return { sessionId: rows[0].id, questions: picked };
    });
    return {
      sessionId,
      mode: 'exam',
      difficulty: EXAM_DIFFICULTY,
      dateKey: null,
      categories: null,
      examId: exam.id,
      secondsPerQuestion: EXAM_RULES.secondsPerQuestion,
      questions: questions.map(toPublicQuestion),
    };
  }

  /**
   * Stores a round made only of questions this player has never been given, and marks them as seen.
   * `needs` lists what Gemini should write: for this round if it could not start, otherwise for the next one.
   */
  private async reserveRound(
    userId: string,
    round: RoundRequest,
    questionSeconds: number,
  ): Promise<{ started: { sessionId: string; questions: Question[] } | null; needs: SupplyRequest[] }> {
    const bank = (await this.questions.getActive()).filter((question) => round.allowed.includes(question.category));
    return withTransaction(this.db, async (client) => {
      // One round at a time per player, so two open tabs cannot be given the same questions.
      await client.query('SELECT 1 FROM users WHERE id = $1 FOR NO KEY UPDATE', [userId]);
      const seenRows = await client.query<{ question_id: string }>('SELECT question_id FROM user_seen_questions WHERE user_id = $1', [userId]);
      const seen = new Set(seenRows.rows.map((row) => row.question_id));
      const unseen = bank.filter((question) => !seen.has(question.id));
      if (unseen.length < GAME_RULES.questionsPerRound) return { started: null, needs: this.shortages(unseen, round) };

      // Classic rounds leave current daily questions for the daily challenge while there are others.
      const dailyRows = await client.query<{ id: string }>(
        `SELECT unnest(question_ids) AS id FROM daily_sets WHERE date_key >= (now() AT TIME ZONE 'UTC')::date - 1`,
      );
      const heldForDaily = new Set(dailyRows.rows.map((row) => row.id));
      const selected =
        round.mode === 'daily'
          ? await this.fillDailyRound(round.dailyIds, unseen, heldForDaily)
          : new QuestionManager(unseen).buildSession({ difficulty: round.difficulty, avoidIds: [...heldForDaily] });

      const ids = selected.map((question) => question.id);
      const { rows } = await client.query<{ id: string }>(
        `INSERT INTO game_sessions (user_id, mode, difficulty, date_key, question_ids, served_options, question_seconds)
         VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
        [userId, round.mode, round.difficulty, round.dateKey, ids, JSON.stringify(selected.map((question) => question.options)), questionSeconds],
      );
      await client.query('INSERT INTO user_seen_questions (user_id, question_id, session_id) SELECT $1, unnest($2::text[]), $3', [
        userId,
        ids,
        rows[0].id,
      ]);
      const left = unseen.filter((question) => !ids.includes(question.id) && !heldForDaily.has(question.id));
      return { started: { sessionId: rows[0].id, questions: selected }, needs: this.shortages(left, round) };
    });
  }

  /** The day's shared questions, with any this player already had swapped for unseen ones (same difficulty if possible). */
  private async fillDailyRound(dailyIds: string[], unseen: Question[], heldForDaily: ReadonlySet<string>): Promise<Question[]> {
    const byId = new Map(unseen.map((question) => [question.id, question]));
    const selected: Question[] = [];
    const missing: Difficulty[] = [];
    for (const id of dailyIds) {
      const question = byId.get(id);
      if (question) selected.push(question);
      else missing.push((await this.questions.getById(id))?.difficulty ?? DAILY_DIFFICULTY);
    }
    const spare = shuffle(unseen.filter((question) => !dailyIds.includes(question.id))).sort(
      (a, b) => Number(heldForDaily.has(a.id)) - Number(heldForDaily.has(b.id)),
    );
    for (const difficulty of missing) {
      const index = Math.max(spare.findIndex((question) => question.difficulty === difficulty), 0);
      selected.push(...spare.splice(index, 1));
    }
    return selected
      .sort((a, b) => DIFFICULTY_ORDER.indexOf(a.difficulty) - DIFFICULTY_ORDER.indexOf(b.difficulty))
      .map((question) => ({ ...question, options: shuffle(question.options) as Question['options'] }));
  }

  /** The day's questions, chosen once and stored. Prefers questions nobody has been given yet. */
  private async dailySet(dateKey: string, allowed: readonly Category[]): Promise<string[]> {
    const load = async (): Promise<string[] | undefined> =>
      (await this.db.query<{ question_ids: string[] }>('SELECT question_ids FROM daily_sets WHERE date_key = $1', [dateKey])).rows[0]?.question_ids;
    const existing = await load();
    if (existing) return existing;

    const { rows } = await this.db.query<{ id: string }>(
      'SELECT question_id AS id FROM user_seen_questions UNION SELECT unnest(question_ids) FROM daily_sets',
    );
    const used = new Set(rows.map((row) => row.id));
    const bank = async (): Promise<Question[]> => (await this.questions.getActive()).filter((question) => allowed.includes(question.category));
    const unused = (await bank()).filter((question) => !used.has(question.id));
    if (unused.length < GAME_RULES.questionsPerRound) {
      await this.supply.create(this.shortages(unused, { difficulty: DAILY_DIFFICULTY, allowed }));
    }
    const ids = new QuestionManager(await bank(), mulberry32(dailySeed(dateKey)))
      .buildSession({ difficulty: DAILY_DIFFICULTY, avoidIds: [...used] })
      .map((question) => question.id);
    await this.db.query('INSERT INTO daily_sets (date_key, question_ids) VALUES ($1, $2) ON CONFLICT DO NOTHING', [dateKey, ids]);
    // Another player may have created it at the same moment; everyone uses the stored one.
    return (await load()) ?? ids;
  }

  /** What to generate so that `pool` covers one round, spread over the categories with the fewest questions left. */
  private shortages(pool: readonly Question[], { difficulty, allowed }: Pick<RoundRequest, 'difficulty' | 'allowed'>): SupplyRequest[] {
    const plan = DIFFICULTY_PLAN[difficulty];
    const writable = allowed.filter((category) => AI_CATEGORIES.includes(category));
    return DIFFICULTY_ORDER.flatMap((level) => {
      const inLevel = pool.filter((question) => question.difficulty === level);
      const missing = plan[level] - inLevel.length;
      if (missing <= 0) return [];
      const left = (category: Category): number => inLevel.filter((question) => question.category === category).length;
      return shuffle(writable)
        .sort((a, b) => left(a) - left(b))
        .slice(0, Math.ceil(missing / 5))
        .map((category) => ({ category, difficulty: level }));
    });
  }

  private noNewQuestions(canGenerate: boolean): HttpError {
    const message =
      canGenerate && this.supply.enabled
        ? 'You have played every question here, and new ones could not be created just now. Please try again in a minute.'
        : 'You have played every question here. Please choose other categories, or come back later for new ones.';
    return new HttpError(503, 'no_new_questions', message);
  }

  /** Validates and scores one answer. Answers must arrive in order, once each. */
  async submitAnswer(userId: string, sessionId: string, submission: AnswerSubmission): Promise<AnswerFeedback> {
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
      const maxMs = (session.question_seconds ?? (await this.settings.getTiming()).questionSeconds) * 1000;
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

  /** Finishes the round: updates stats, achievements, best score and daily record in one transaction. */
  async completeSession(userId: string, sessionId: string): Promise<GameCompletion> {
    return withTransaction(this.db, async (client) => {
      const session = await this.lockSession(client, userId, sessionId);
      if (session.status === 'abandoned') throw conflict('This game was abandoned.');
      const answers = await this.loadAnswers(client, sessionId);

      if (session.status === 'completed') {
        // Idempotent: repeat calls return the stored result without double-counting.
        const result = await this.withExamReport(client, session, await this.buildResult(session, answers));
        const profile = await getProfile(client, userId);
        return { result, newAchievements: [], previousBest: profile.bestScore, isNewBest: false, profile };
      }
      if (answers.length < session.question_ids.length) throw conflict('Answer every question before finishing.');

      const result = await this.buildResult(session, answers);

      if (session.mode === 'exam') {
        // Exam tests have their own report. They have more time per question, so they stay out of
        // the game's statistics, achievements and leaderboard.
        await this.markCompleted(client, result);
        const profile = await getProfile(client, userId);
        return { result: await this.withExamReport(client, session, result), newAchievements: [], previousBest: profile.bestScore, isNewBest: false, profile };
      }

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

      await this.markCompleted(client, result);

      const profile = await getProfile(client, userId);
      return { result, newAchievements, previousBest, isNewBest: result.score > previousBest, profile };
    });
  }

  async abandonSession(userId: string, sessionId: string): Promise<void> {
    const abandoned = await withTransaction(this.db, async (client) => {
      const { rows } = await client.query<{ question_ids: string[]; answered: number }>(
        `UPDATE game_sessions SET status = 'abandoned', completed_at = now() WHERE id = $1 AND user_id = $2 AND status = 'active'
         RETURNING question_ids, correct + incorrect + unanswered AS answered`,
        [sessionId, userId],
      );
      if (!rows[0]) return false;
      // Questions after the one on screen were never shown, so the player may still get them later.
      await client.query('DELETE FROM user_seen_questions WHERE user_id = $1 AND session_id = $2 AND question_id = ANY($3)', [
        userId,
        sessionId,
        rows[0].question_ids.slice(rows[0].answered + 1),
      ]);
      return true;
    });
    if (!abandoned) {
      const exists = await this.db.query('SELECT 1 FROM game_sessions WHERE id = $1 AND user_id = $2', [sessionId, userId]);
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
    return this.withExamReport(client, session, await this.buildResult(session, answers));
  }

  // -------------------------------------------------------------------------

  private async markCompleted(client: DbClient, result: GameResult): Promise<void> {
    await client.query(
      `UPDATE game_sessions SET status = 'completed', accuracy = $2, average_response_ms = $3, completed_at = now() WHERE id = $1`,
      [result.sessionId, result.accuracy, result.averageResponseMs],
    );
  }

  /** Adds the section scores and the recent average to a completed exam test; other results are returned as they are. */
  private async withExamReport(client: DbClient | Db, session: SessionRow, result: GameResult): Promise<GameResult> {
    if (!session.exam_id) return result;
    // Up to and including this test, so an old result still reads the same later.
    const { rows } = await client.query<{ accuracy: number }>(
      `SELECT accuracy FROM game_sessions
       WHERE user_id = $1 AND exam_id = $2 AND status = 'completed'
         AND completed_at <= (SELECT completed_at FROM game_sessions WHERE id = $3)
       ORDER BY completed_at DESC`,
      [session.user_id, session.exam_id, session.id],
    );
    const recent = rows.slice(0, EXAM_RULES.recentTests);
    const sections = new Map<string, ExamReport['sections'][number]>();
    for (const { question, isCorrect } of result.answers) {
      const name = question.section ?? 'Other';
      const entry = sections.get(name) ?? { name, correct: 0, total: 0 };
      entry.total += 1;
      if (isCorrect) entry.correct += 1;
      sections.set(name, entry);
    }
    const exam: ExamReport = {
      examId: session.exam_id,
      sections: [...sections.values()],
      testsTaken: rows.length,
      recentAccuracy: Math.round(recent.reduce((sum, row) => sum + row.accuracy, 0) / Math.max(recent.length, 1)),
    };
    return { ...result, exam };
  }

  private async lockSession(client: DbClient, userId: string, sessionId: string): Promise<SessionRow> {
    const { rows } = await client.query<SessionRow>('SELECT * FROM game_sessions WHERE id = $1 AND user_id = $2 FOR UPDATE', [
      sessionId,
      userId,
    ]);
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
