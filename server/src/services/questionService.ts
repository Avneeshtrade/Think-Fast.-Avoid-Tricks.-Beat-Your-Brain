import type { Db } from '../db/pool';
import type { Category, Difficulty, MemorizeStep, PublicQuestion, Question, QuestionVisual } from '../shared/types';

interface QuestionRow {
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
}

function fromRow(row: QuestionRow): Question {
  const question: Question = {
    id: row.id,
    category: row.category,
    difficulty: row.difficulty,
    text: row.text,
    options: row.options as Question['options'],
    correctAnswer: row.correct_answer,
    explanation: row.explanation,
  };
  if (row.visual) question.visual = row.visual;
  if (row.memorize) question.memorize = row.memorize;
  return question;
}

/** Strips the answer key and explanation before a question is sent to the browser. */
export function toPublicQuestion(question: Question): PublicQuestion {
  const { correctAnswer: _answer, explanation: _explanation, ...rest } = question;
  void _answer;
  void _explanation;
  return rest;
}

interface BankCache {
  all: Map<string, Question>;
  active: Question[];
  loadedAt: number;
}

/**
 * Reads the question bank from PostgreSQL with a short in-memory cache.
 * Active questions are returned sorted by id so seeded (daily) selection is
 * deterministic for everyone.
 */
export class QuestionService {
  private cache: BankCache | null = null;
  private loading: Promise<BankCache> | null = null;
  private readonly db: Db;
  private readonly ttlMs: number;

  constructor(db: Db, ttlMs = 60_000) {
    this.db = db;
    this.ttlMs = ttlMs;
  }

  private async load(): Promise<BankCache> {
    const { rows } = await this.db.query<QuestionRow>(
      `SELECT id, category, difficulty, text, options, correct_answer, explanation, visual, memorize, is_active
       FROM questions ORDER BY id`,
    );
    const all = new Map<string, Question>();
    const active: Question[] = [];
    for (const row of rows) {
      const question = fromRow(row);
      all.set(question.id, question);
      if (row.is_active) active.push(question);
    }
    return { all, active, loadedAt: Date.now() };
  }

  private async ensureFresh(): Promise<BankCache> {
    if (this.cache && Date.now() - this.cache.loadedAt <= this.ttlMs) return this.cache;
    if (!this.loading) {
      const loading = this.load();
      this.loading = loading;
      const settle = (cache: BankCache | null): void => {
        // `invalidate` during a load drops that load, so stale rows are never cached.
        if (this.loading !== loading) return;
        this.loading = null;
        if (cache) this.cache = cache;
      };
      loading.then(settle, () => settle(null));
    }
    return this.loading;
  }

  async getActive(): Promise<Question[]> {
    return (await this.ensureFresh()).active;
  }

  /** Includes inactive questions, so old games can still be reviewed. */
  async getById(id: string): Promise<Question | undefined> {
    const found = (await this.ensureFresh()).all.get(id);
    if (found) return found;
    // Another server instance may have just added it.
    this.invalidate();
    return (await this.ensureFresh()).all.get(id);
  }

  invalidate(): void {
    this.cache = null;
    this.loading = null;
  }
}
