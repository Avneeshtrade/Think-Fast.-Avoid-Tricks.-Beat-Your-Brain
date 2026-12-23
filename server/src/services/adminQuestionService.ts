import { randomBytes } from 'node:crypto';
import { withTransaction, type Db, type Queryable } from '../db/pool';
import { badRequest, conflict, notFound, HttpError } from '../errors';
import type { JsonGenerator } from '../ai/gemini';
import { CATEGORIES, CATEGORY_LABELS, DIFFICULTIES } from '../shared/rules';
import { normalizeDraft, QUESTION_LIMITS, questionFingerprint, validateQuestionDraft } from '../shared/questionValidation';
import type {
  AdminQuestion,
  AdminQuestionList,
  AdminQuestionStats,
  Category,
  Difficulty,
  GenerateQuestionsRequest,
  GenerateQuestionsResponse,
  MemorizeStep,
  QuestionDraft,
  QuestionSource,
  QuestionVisual,
  ReviewStatus,
} from '../shared/types';
import type { QuestionService } from './questionService';
import type { SettingsService } from './settingsService';

/** Picture-based categories are drawn by the game engine, so they are authored by hand. */
export const AI_CATEGORIES: readonly Category[] = CATEGORIES.filter((category) => category !== 'visual' && category !== 'illusion');
export const AI_MAX_PER_REQUEST = 10;

interface AdminQuestionRow {
  id: string;
  category: Category;
  difficulty: Difficulty;
  text: string;
  options: string[];
  correct_answer: string;
  explanation: string;
  visual: QuestionVisual | null;
  memorize: MemorizeStep | null;
  is_active: boolean;
  source: QuestionSource;
  review_status: ReviewStatus;
  ai_model: string | null;
  created_at: Date;
  updated_at: Date;
  times_played: string;
  times_correct: string;
}

const SELECT_ADMIN = `
  SELECT q.id, q.category, q.difficulty, q.text, q.options, q.correct_answer, q.explanation, q.visual, q.memorize,
         q.is_active, q.source, q.review_status, q.ai_model, q.created_at, q.updated_at,
         COALESCE(a.times_played, 0) AS times_played, COALESCE(a.times_correct, 0) AS times_correct
  FROM questions q
  LEFT JOIN (
    SELECT question_id, count(*) AS times_played, count(*) FILTER (WHERE is_correct) AS times_correct
    FROM game_answers GROUP BY question_id
  ) a ON a.question_id = q.id`;

function fromRow(row: AdminQuestionRow): AdminQuestion {
  const played = Number(row.times_played);
  const question: AdminQuestion = {
    id: row.id,
    category: row.category,
    difficulty: row.difficulty,
    text: row.text,
    options: row.options as AdminQuestion['options'],
    correctAnswer: row.correct_answer,
    explanation: row.explanation,
    source: row.source,
    reviewStatus: row.review_status,
    isActive: row.is_active,
    aiModel: row.ai_model,
    createdAt: row.created_at.toISOString(),
    updatedAt: row.updated_at.toISOString(),
    timesPlayed: played,
    correctRate: played > 0 ? Math.round((Number(row.times_correct) / played) * 100) : null,
  };
  if (row.visual) question.visual = row.visual;
  if (row.memorize) question.memorize = row.memorize;
  return question;
}

export interface ListFilters {
  status?: 'all' | 'active' | 'inactive' | 'pending';
  category?: Category;
  difficulty?: Difficulty;
  source?: QuestionSource;
  search?: string;
  limit: number;
  offset: number;
}

/** JSON schema Gemini must follow (structured output). */
const GENERATION_SCHEMA = {
  type: 'OBJECT',
  properties: {
    questions: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          text: { type: 'STRING' },
          options: { type: 'ARRAY', items: { type: 'STRING' } },
          correctAnswer: { type: 'STRING' },
          explanation: { type: 'STRING' },
          memorizeContent: { type: 'STRING' },
        },
        required: ['text', 'options', 'correctAnswer', 'explanation'],
        propertyOrdering: ['text', 'memorizeContent', 'options', 'correctAnswer', 'explanation'],
      },
    },
  },
  required: ['questions'],
} as const;

const CATEGORY_GUIDANCE: Partial<Record<Category, string>> = {
  math: 'Quick mental-math traps: order of operations, percentages, "trick" word problems with a counter-intuitive answer.',
  logic: 'Sequences, deductions, family relations, syllogisms. Exactly one answer must follow logically.',
  memory:
    'The player first sees "memorizeContent" (a short sequence of 3–7 numbers, letters or words separated by spaces or " • ") for a few seconds, then it disappears and the question asks about it (e.g. "What was the 3rd item?"). Never repeat the memorized content in the question text.',
  knowledge: 'Well-established, timeless facts (science, nature, geography, human body). Nothing that changes over time.',
  word: 'Anagrams, palindromes, spelling, rhymes, compound words, letter patterns.',
  unexpected: 'Riddles and trick questions where careful reading reveals a surprising but undeniable answer.',
  science: 'Physics, chemistry, biology, space and the human body. Settled textbook facts, especially ones people often get wrong.',
  history: 'World history: inventions, ancient civilizations, explorers, famous firsts. Only undisputed facts and dates; avoid wars, politics and religion.',
  geography: 'Countries, capitals, rivers, mountains, oceans, flags. Avoid disputed borders and any ranking that sources disagree on.',
  sports: 'Rules, equipment, player counts, field layouts, origins of sports and the Olympics. Never ask about current champions, records, teams or active players.',
  technology: 'How computers, the internet and everyday devices work, units, abbreviations, famous inventions. No product versions, prices or current companies\' leaders.',
  entertainment: 'Classic movies, musical instruments, music theory, famous characters and composers. Never quote lyrics or dialogue; nothing recent or still changing.',
  nature: 'Animals, plants, habitats and natural phenomena. Favor surprising but well-established facts.',
  food: 'Ingredients, cooking methods, origins of dishes, fruit/vegetable surprises. No health or diet advice.',
};

const DIFFICULTY_GUIDANCE: Record<Difficulty, string> = {
  easy: 'Easy: most adults answer correctly in under 5 seconds.',
  medium: 'Medium: needs a moment of careful thought; a common trap catches many people.',
  hard: 'Hard: a strong trap or multi-step reasoning, but still solvable within the time limit.',
};

/** Identifies a question. Memory questions often share a text ("What was the 3rd item?") and differ in what is memorized. */
function questionKey(text: string, memorize: { content: string } | null | undefined): string {
  return memorize ? `${questionFingerprint(text)}|${memorize.content.toLowerCase().replace(/\s+/g, ' ').trim()}` : questionFingerprint(text);
}

const FILLER_WORDS = new Set(
  'a an the is are was were be do does did has have had of in on at to for from by with and or it its this that these those which what who whom whose when where why how many much you your can could will would if s'.split(' '),
);

function contentWords(text: string): Set<string> {
  return new Set(questionFingerprint(text).split(' ').filter((word) => word && !FILLER_WORDS.has(word)));
}

/** True when two questions with the same answer are mostly made of the same words, i.e. one rewords the other. */
function isReworded(a: { text: string; correctAnswer: string }, b: { text: string; correctAnswer: string }): boolean {
  if (a.correctAnswer.trim().toLowerCase() !== b.correctAnswer.trim().toLowerCase()) return false;
  const [first, second] = [contentWords(a.text), contentWords(b.text)];
  const smaller = Math.min(first.size, second.size);
  if (smaller === 0) return false;
  return [...first].filter((word) => second.has(word)).length / smaller >= 0.6;
}

export class AdminQuestionService {
  private readonly db: Db;
  private readonly questions: QuestionService;
  private readonly generator: JsonGenerator | null;
  private readonly settings: SettingsService;

  constructor(db: Db, questions: QuestionService, generator: JsonGenerator | null, settings: SettingsService) {
    this.db = db;
    this.questions = questions;
    this.generator = generator;
    this.settings = settings;
  }

  get aiEnabled(): boolean {
    return this.generator !== null;
  }

  async list(filters: ListFilters): Promise<AdminQuestionList> {
    const where: string[] = [];
    const params: unknown[] = [];
    const add = (clause: string, value: unknown): void => {
      params.push(value);
      where.push(clause.replace('?', `$${params.length}`));
    };
    if (filters.status === 'active') where.push('q.is_active');
    if (filters.status === 'inactive') where.push(`NOT q.is_active AND q.review_status = 'approved'`);
    if (filters.status === 'pending') where.push(`q.review_status = 'pending'`);
    if (filters.category) add('q.category = ?', filters.category);
    if (filters.difficulty) add('q.difficulty = ?', filters.difficulty);
    if (filters.source) add('q.source = ?', filters.source);
    // The search clause uses its single parameter twice ($n for both text and id).
    if (filters.search?.trim()) add(`(q.text ILIKE ? OR q.id ILIKE $${params.length + 1})`, `%${filters.search.trim()}%`);

    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const total = await this.db.query<{ count: string }>(`SELECT count(*) FROM questions q ${whereSql}`, params);
    params.push(filters.limit, filters.offset);
    const { rows } = await this.db.query<AdminQuestionRow>(
      `${SELECT_ADMIN} ${whereSql} ORDER BY q.review_status DESC, q.created_at DESC, q.id LIMIT $${params.length - 1} OFFSET $${params.length}`,
      params,
    );
    return { items: rows.map(fromRow), total: Number(total.rows[0].count) };
  }

  async stats(): Promise<AdminQuestionStats> {
    const { rows } = await this.db.query<{ category: Category; difficulty: Difficulty; source: QuestionSource; is_active: boolean; review_status: ReviewStatus; n: string }>(
      `SELECT category, difficulty, source, is_active, review_status, count(*) AS n FROM questions GROUP BY 1, 2, 3, 4, 5`,
    );
    const stats: AdminQuestionStats = {
      total: 0,
      active: 0,
      pending: 0,
      bySource: { seed: 0, ai: 0, manual: 0 },
      byCategory: Object.fromEntries(CATEGORIES.map((c) => [c, 0])) as Record<Category, number>,
      coverage: Object.fromEntries(CATEGORIES.map((c) => [c, { easy: 0, medium: 0, hard: 0 }])) as AdminQuestionStats['coverage'],
    };
    for (const row of rows) {
      const n = Number(row.n);
      stats.total += n;
      if (row.is_active) stats.active += n;
      if (row.review_status === 'pending') stats.pending += n;
      stats.bySource[row.source] += n;
      stats.byCategory[row.category] += n;
      if (row.is_active || row.review_status === 'pending') stats.coverage[row.category][row.difficulty] += n;
    }
    return stats;
  }

  async get(db: Queryable, id: string): Promise<AdminQuestion> {
    const { rows } = await db.query<AdminQuestionRow>(`${SELECT_ADMIN} WHERE q.id = $1`, [id]);
    if (!rows[0]) throw notFound('Question not found.');
    return fromRow(rows[0]);
  }

  /** Creates a question by hand. It goes live immediately. */
  async create(draft: QuestionDraft, adminId: string): Promise<AdminQuestion> {
    const clean = this.validated(draft);
    await this.ensureNotDuplicate(clean);
    const id = `manual-${clean.category}-${randomBytes(4).toString('hex')}`;
    await this.insert(this.db, id, clean, { source: 'manual', pending: false, adminId, model: null });
    this.questions.invalidate();
    return this.get(this.db, id);
  }

  async update(id: string, draft: QuestionDraft): Promise<AdminQuestion> {
    const existing = await this.get(this.db, id);
    if (existing.visual && draft.category !== existing.category) {
      throw badRequest('Picture questions cannot change category.');
    }
    const clean = this.validated(draft);
    await this.ensureNotDuplicate(clean, id);
    await this.db.query(
      `UPDATE questions SET category = $2, difficulty = $3, text = $4, options = $5, correct_answer = $6, explanation = $7,
         memorize = $8, edited_by_admin = true, updated_at = now()
       WHERE id = $1`,
      [id, clean.category, clean.difficulty, clean.text, JSON.stringify(clean.options), clean.correctAnswer, clean.explanation, clean.memorize ? JSON.stringify(clean.memorize) : null],
    );
    this.questions.invalidate();
    return this.get(this.db, id);
  }

  /** Approves a pending draft and puts it into rotation. */
  async approve(id: string): Promise<AdminQuestion> {
    const { rowCount } = await this.db.query(
      `UPDATE questions SET review_status = 'approved', is_active = true, updated_at = now() WHERE id = $1`,
      [id],
    );
    if (!rowCount) throw notFound('Question not found.');
    this.questions.invalidate();
    return this.get(this.db, id);
  }

  /** Approves every pending draft (optionally only one category) and puts them into rotation. */
  async approveAll(category?: Category): Promise<number> {
    const { rowCount } = await this.db.query(
      `UPDATE questions SET review_status = 'approved', is_active = true, updated_at = now()
       WHERE review_status = 'pending' AND ($1::text IS NULL OR category = $1)`,
      [category ?? null],
    );
    this.questions.invalidate();
    return rowCount ?? 0;
  }

  async setActive(id: string, active: boolean): Promise<AdminQuestion> {
    const question = await this.get(this.db, id);
    if (active && question.reviewStatus === 'pending') throw conflict('Approve this draft before activating it.');
    if (!active) {
      // Keep enough questions for a round in every difficulty.
      const { rows } = await this.db.query<{ n: string }>('SELECT count(*) AS n FROM questions WHERE is_active AND difficulty = $1', [question.difficulty]);
      if (question.isActive && Number(rows[0].n) <= 10) throw conflict(`At least 10 active ${question.difficulty} questions are required.`);
    }
    await this.db.query('UPDATE questions SET is_active = $2, updated_at = now() WHERE id = $1', [id, active]);
    this.questions.invalidate();
    return this.get(this.db, id);
  }

  /** Deletes a question that has never been played; played questions can only be deactivated. */
  async remove(id: string): Promise<void> {
    const question = await this.get(this.db, id);
    if (question.timesPlayed > 0) throw conflict('This question has been played, so it is kept for game history. Deactivate it instead.');
    if (question.isActive) {
      const { rows } = await this.db.query<{ n: string }>('SELECT count(*) AS n FROM questions WHERE is_active AND difficulty = $1', [question.difficulty]);
      if (Number(rows[0].n) <= 10) throw conflict(`At least 10 active ${question.difficulty} questions are required.`);
    }
    await this.db.query('DELETE FROM questions WHERE id = $1', [id]);
    this.questions.invalidate();
  }

  // -------------------------------------------------------------------------
  // AI generation
  // -------------------------------------------------------------------------

  /** With an `adminId` the questions are drafts to review. With null (made for a waiting player) they go live at once. */
  async generate(request: GenerateQuestionsRequest, adminId: string | null, model: string): Promise<GenerateQuestionsResponse> {
    if (!this.generator) throw new HttpError(503, 'ai_disabled', 'AI generation is not configured. Set GEMINI_API_KEY on the server.');
    if (!AI_CATEGORIES.includes(request.category)) {
      throw badRequest(`AI can generate ${AI_CATEGORIES.map((c) => CATEGORY_LABELS[c]).join(', ')} questions. Picture categories are hand-made.`);
    }
    if (!DIFFICULTIES.includes(request.difficulty)) throw badRequest('Unknown difficulty.');
    const count = Math.min(Math.max(Math.round(request.count), 1), AI_MAX_PER_REQUEST);

    // Show Gemini existing questions in this category so it avoids duplicates.
    const existing = await this.db.query<{ text: string }>('SELECT text FROM questions WHERE category = $1 ORDER BY random() LIMIT 200', [request.category]);

    const raw = await this.generator.generateJson({
      model,
      systemInstruction: this.systemInstruction((await this.settings.getTiming()).questionSeconds),
      prompt: this.prompt(request.category, request.difficulty, count, request.topic, existing.rows.map((row) => row.text)),
      responseSchema: GENERATION_SCHEMA as unknown as Record<string, unknown>,
    });

    const candidates = this.extractCandidates(raw);
    const created: AdminQuestion[] = [];
    const rejected: { text: string; reason: string }[] = [];

    // Checked and saved one batch at a time, so parallel requests cannot add the same question twice.
    await withTransaction(this.db, async (client) => {
      await client.query(`SELECT pg_advisory_xact_lock(hashtext('generate-questions'))`);
      const bank = await client.query<{ text: string; correct_answer: string; memorize: MemorizeStep | null }>(
        'SELECT text, correct_answer, memorize FROM questions',
      );
      const seen = new Set(bank.rows.map((row) => questionKey(row.text, row.memorize)));
      const similar = bank.rows.map((row) => ({ text: row.text, correctAnswer: row.correct_answer }));

      for (const candidate of candidates.slice(0, count)) {
        const draft: QuestionDraft = {
          category: request.category,
          difficulty: request.difficulty,
          text: candidate.text,
          options: candidate.options as QuestionDraft['options'],
          correctAnswer: candidate.correctAnswer,
          explanation: candidate.explanation,
          memorize:
            request.category === 'memory' && candidate.memorizeContent
              ? { content: candidate.memorizeContent, durationMs: memorizeDuration(request.difficulty, candidate.memorizeContent) }
              : null,
        };
        const problems = validateQuestionDraft(draft);
        if (problems.length > 0) {
          rejected.push({ text: candidate.text || '(empty)', reason: problems.join(' ') });
          continue;
        }
        const clean = normalizeDraft(draft);
        const key = questionKey(clean.text, clean.memorize);
        if (seen.has(key)) {
          rejected.push({ text: clean.text, reason: 'Duplicate of an existing question.' });
          continue;
        }
        if (!clean.memorize && similar.some((other) => isReworded(clean, other))) {
          rejected.push({ text: clean.text, reason: 'Rewords an existing question.' });
          continue;
        }
        seen.add(key);
        similar.push(clean);
        const id = `ai-${clean.category}-${randomBytes(4).toString('hex')}`;
        await this.insert(client, id, clean, { source: 'ai', pending: adminId !== null, adminId, model });
        created.push(await this.get(client, id));
      }
    });
    if (created.length > 0) this.questions.invalidate();
    if (candidates.length === 0) rejected.push({ text: '(none)', reason: 'Gemini returned no questions. Try again.' });
    return { model, created, rejected };
  }

  private systemInstruction(questionSeconds: number): string {
    return [
      'You write questions for "Don\'t Trust Your Brain", a fast brain-teaser quiz game.',
      `Players get exactly ${questionSeconds} seconds per question and choose 1 of 4 options.`,
      'Rules for every question:',
      `- Question text: at most ${QUESTION_LIMITS.textMax} characters, readable in 3 seconds, original wording.`,
      `- Exactly 4 options, each at most ${QUESTION_LIMITS.optionMax} characters, all different, similar in length and style.`,
      '- Exactly ONE option is correct beyond any doubt; the other three are plausible traps.',
      '- correctAnswer must be copied character-for-character from the options.',
      `- explanation: one short sentence (at most ${QUESTION_LIMITS.explanationMax} characters) saying why the answer is right.`,
      '- No trivia that changes over time (current events, records, prices, "latest" anything).',
      '- No opinions, politics, religion, violence, or offensive content. Family friendly.',
      '- Prefer questions where the brain\'s first instinct is wrong ("don\'t trust your brain").',
      'Double-check every answer before responding. Respond only with JSON matching the schema.',
    ].join('\n');
  }

  private prompt(category: Category, difficulty: Difficulty, count: number, topic: string | undefined, examples: string[]): string {
    const lines = [
      `Write ${count} NEW ${CATEGORY_LABELS[category]} questions.`,
      `Category guidance: ${CATEGORY_GUIDANCE[category] ?? ''}`,
      `Difficulty: ${DIFFICULTY_GUIDANCE[difficulty]}`,
    ];
    if (topic?.trim()) lines.push(`Theme / topic requested by the game admin: ${topic.trim().slice(0, 120)}`);
    if (category === 'memory') lines.push('Every question MUST include "memorizeContent".');
    else lines.push('Do not include "memorizeContent".');
    if (examples.length > 0) {
      lines.push('Existing questions — do NOT repeat or closely paraphrase these:');
      for (const example of examples) lines.push(`- ${example}`);
    }
    return lines.join('\n');
  }

  private extractCandidates(raw: unknown): { text: string; options: string[]; correctAnswer: string; explanation: string; memorizeContent?: string }[] {
    if (typeof raw !== 'object' || raw === null || !Array.isArray((raw as { questions?: unknown }).questions)) return [];
    const list = (raw as { questions: unknown[] }).questions;
    return list
      .filter((item): item is Record<string, unknown> => typeof item === 'object' && item !== null)
      .map((item) => ({
        text: typeof item.text === 'string' ? item.text : '',
        options: Array.isArray(item.options) ? item.options.filter((o): o is string => typeof o === 'string') : [],
        correctAnswer: typeof item.correctAnswer === 'string' ? item.correctAnswer : '',
        explanation: typeof item.explanation === 'string' ? item.explanation : '',
        memorizeContent: typeof item.memorizeContent === 'string' ? item.memorizeContent : undefined,
      }));
  }

  // -------------------------------------------------------------------------

  private validated(draft: QuestionDraft): QuestionDraft {
    const problems = validateQuestionDraft(draft);
    if (problems.length > 0) throw badRequest(problems.join(' '), problems);
    return normalizeDraft(draft);
  }

  private async ensureNotDuplicate(draft: QuestionDraft, exceptId?: string): Promise<void> {
    const { rows } = await this.db.query<{ id: string; text: string; memorize: MemorizeStep | null }>('SELECT id, text, memorize FROM questions');
    const key = questionKey(draft.text, draft.memorize);
    const clash = rows.find((row) => row.id !== exceptId && questionKey(row.text, row.memorize) === key);
    if (clash) throw conflict(`A question with the same text already exists (${clash.id}).`);
  }

  private async insert(
    db: Queryable,
    id: string,
    draft: QuestionDraft,
    meta: { source: QuestionSource; pending: boolean; adminId: string | null; model: string | null },
  ): Promise<void> {
    await db.query(
      `INSERT INTO questions (id, category, difficulty, text, options, correct_answer, explanation, memorize,
                              is_active, source, review_status, ai_model, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)`,
      [
        id,
        draft.category,
        draft.difficulty,
        draft.text,
        JSON.stringify(draft.options),
        draft.correctAnswer,
        draft.explanation,
        draft.memorize ? JSON.stringify(draft.memorize) : null,
        !meta.pending,
        meta.source,
        meta.pending ? 'pending' : 'approved',
        meta.model,
        meta.adminId,
      ],
    );
  }
}

/** Longer sequences and harder questions get a little more time to memorize. */
export function memorizeDuration(difficulty: Difficulty, content: string): number {
  const items = content.split(/\s*•\s*|\s+/).filter(Boolean).length;
  const base = difficulty === 'easy' ? 2500 : difficulty === 'medium' ? 3000 : 3500;
  return Math.min(QUESTION_LIMITS.memorizeMaxMs, base + Math.max(0, items - 4) * 250);
}
