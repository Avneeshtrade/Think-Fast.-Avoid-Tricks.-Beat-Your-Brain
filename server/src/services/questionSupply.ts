import { HttpError } from '../errors';
import type { Category, Difficulty } from '../shared/types';
import { AI_MAX_PER_REQUEST, type AdminQuestionService } from './adminQuestionService';

export interface SupplyRequest {
  category: Category;
  difficulty: Difficulty;
}

/** Stop trying other models after this long, so a waiting player gets an answer. */
const MODEL_SWITCH_LIMIT_MS = 25_000;
/** Pause after every model refused, so a used-up Gemini quota is not hammered. */
const COOLDOWN_MS = 60_000;
/** Problems another model may not have. */
const TRY_NEXT_MODEL = new Set(['ai_rate_limited', 'ai_bad_model', 'ai_forbidden', 'ai_empty', 'ai_bad_json', 'ai_error']);

/** Creates questions with Gemini while players are playing. They go live at once, without admin review. */
export class QuestionSupply {
  private readonly inFlight = new Map<string, Promise<number>>();
  private readonly adminQuestions: AdminQuestionService;
  private readonly models: string[];
  private readonly log: (message: string) => void;
  private pausedUntil = 0;

  constructor(adminQuestions: AdminQuestionService, models: string[], log: (message: string) => void) {
    this.adminQuestions = adminQuestions;
    this.models = [...new Set(models)];
    this.log = log;
  }

  get enabled(): boolean {
    return this.adminQuestions.aiEnabled;
  }

  /** Runs the requests in parallel and returns how many questions were added. Never throws. */
  async create(requests: SupplyRequest[]): Promise<number> {
    if (!this.enabled) return 0;
    const jobs = new Map<string, Promise<number>>();
    for (const request of requests) {
      const key = `${request.category}:${request.difficulty}`;
      // Players who run out at the same moment share one Gemini request.
      let job = this.inFlight.get(key);
      if (!job) {
        job = this.run(request).finally(() => this.inFlight.delete(key));
        this.inFlight.set(key, job);
      }
      jobs.set(key, job);
    }
    const counts = await Promise.all(jobs.values());
    return counts.reduce((sum, n) => sum + n, 0);
  }

  private async run({ category, difficulty }: SupplyRequest): Promise<number> {
    const startedAt = Date.now();
    if (startedAt < this.pausedUntil) return 0;
    for (const model of this.models) {
      try {
        const { created, rejected } = await this.adminQuestions.generate({ category, difficulty, count: AI_MAX_PER_REQUEST }, null, model);
        this.log(`[supply] ${category}/${difficulty}: ${created.length} new, ${rejected.length} rejected (${model})`);
        return created.length;
      } catch (error) {
        this.log(`[supply] ${category}/${difficulty} failed (${model}): ${error instanceof Error ? error.message : String(error)}`);
        if (!(error instanceof HttpError) || !TRY_NEXT_MODEL.has(error.code)) return 0;
        if (Date.now() - startedAt > MODEL_SWITCH_LIMIT_MS) return 0;
      }
    }
    this.pausedUntil = Date.now() + COOLDOWN_MS;
    return 0;
  }
}
