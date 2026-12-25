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
  exam_id: string | null;
  section: string | null;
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
  if (row.exam_id) question.examId = row.exam_id;
  if (row.section) question.section = row.section;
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
  byExam: Map<string, Question[]>;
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
      `SELECT id, category, difficulty, text, options, correct_answer, explanation, visual, memorize, is_active, exam_id, section
       FROM questions ORDER BY id`,
    );
    const all = new Map<string, Question>();
    const active: Question[] = [];
    const byExam = new Map<string, Question[]>();
    for (const row of rows) {
      const question = fromRow(row);
      all.set(question.id, question);
      if (!row.is_active) continue;
      if (!question.examId) active.push(question);
      else if (byExam.has(question.examId)) byExam.get(question.examId)?.push(question);
      else byExam.set(question.examId, [question]);
    }
    return { all, active, byExam, loadedAt: Date.now() };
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

  /** Active questions of the brain-teaser game (exam questions are kept apart). */
  async getActive(): Promise<Question[]> {
    return (await this.ensureFresh()).active;
  }

  /** Exams with at least `minimum` active questions. */
  async examsWithAtLeast(minimum: number): Promise<string[]> {
    return [...(await this.ensureFresh()).byExam].filter(([, questions]) => questions.length >= minimum).map(([examId]) => examId);
  }

  async getActiveForExam(examId: string): Promise<Question[]> {
    return (await this.ensureFresh()).byExam.get(examId) ?? [];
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
