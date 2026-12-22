import { DIFFICULTY_ORDER, DIFFICULTY_PLAN, GAME_RULES } from './rules';
import type { Category, Difficulty, Question } from './types';
import { shuffle } from './helpers';

export interface SessionOptions {
  difficulty: Difficulty;
  count?: number;
  /** IDs to avoid when enough alternatives exist (e.g. previous round). */
  avoidIds?: readonly string[];
}

/**
 * Builds a round of questions.
 *
 * - No question repeats within a round.
 * - Questions are ordered from easier to harder so difficulty ramps up.
 * - Answer options are shuffled while the correct answer (stored as text) is preserved.
 * - Category variety: a greedy pick prefers categories used least so far.
 * - Fully deterministic for a given `random` function (used by the daily challenge).
 */
export class QuestionManager {
  private readonly bank: readonly Question[];
  private readonly random: () => number;

  constructor(bank: readonly Question[], random: () => number = Math.random) {
    if (bank.length === 0) throw new Error('Question bank is empty.');
    this.bank = bank;
    this.random = random;
  }

  buildSession({ difficulty, count = GAME_RULES.questionsPerRound, avoidIds = [] }: SessionOptions): Question[] {
    const plan = this.resolvePlan(difficulty, count);
    const avoid = new Set(avoidIds);
    const usedIds = new Set<string>();
    const categoryCount = new Map<Category, number>();
    const selected: Question[] = [];

    for (const level of DIFFICULTY_ORDER) {
      const needed = plan[level];
      if (needed === 0) continue;
      // Fresh questions first (shuffled), then previously seen ones as a fallback.
      const pool = shuffle(this.bank.filter((question) => question.difficulty === level), this.random);
      const fresh = pool.filter((question) => !avoid.has(question.id));
      const seen = pool.filter((question) => avoid.has(question.id));
      const ordered = fresh.length >= needed ? fresh : [...fresh, ...seen];

      for (let i = 0; i < needed; i += 1) {
        const pick = this.pickLeastUsedCategory(ordered, usedIds, categoryCount);
        if (!pick) break;
        usedIds.add(pick.id);
        categoryCount.set(pick.category, (categoryCount.get(pick.category) ?? 0) + 1);
        selected.push(pick);
      }
    }

    // Top up if a pool ran dry (happens when the player picks only one or two categories).
    // Prefer difficulties that belong to this setting, then questions not seen last round.
    if (selected.length < count) {
      const penalty = (question: Question): number => (plan[question.difficulty] > 0 ? 0 : 2) + (avoid.has(question.id) ? 1 : 0);
      const leftovers = shuffle(this.bank.filter((question) => !usedIds.has(question.id)), this.random).sort(
        (a, b) => penalty(a) - penalty(b),
      );
      for (const question of leftovers) {
        if (selected.length >= count) break;
        usedIds.add(question.id);
        selected.push(question);
      }
      selected.sort((a, b) => DIFFICULTY_ORDER.indexOf(a.difficulty) - DIFFICULTY_ORDER.indexOf(b.difficulty));
    }

    return selected.map((question) => this.withShuffledOptions(question));
  }

  /** Scales the difficulty plan when a round size other than 10 is requested. */
  private resolvePlan(difficulty: Difficulty, count: number): Record<Difficulty, number> {
    const base = DIFFICULTY_PLAN[difficulty];
    const baseTotal = base.easy + base.medium + base.hard;
    if (count === baseTotal) return { ...base };
    const scaled: Record<Difficulty, number> = {
      easy: Math.floor((base.easy / baseTotal) * count),
      medium: Math.floor((base.medium / baseTotal) * count),
      hard: Math.floor((base.hard / baseTotal) * count),
    };
    let remainder = count - (scaled.easy + scaled.medium + scaled.hard);
    for (const level of ['medium', 'hard', 'easy'] as const) {
      if (remainder <= 0) break;
      if (base[level] > 0) {
        scaled[level] += 1;
        remainder -= 1;
      }
    }
    return scaled;
  }

  private pickLeastUsedCategory(
    candidates: readonly Question[],
    usedIds: ReadonlySet<string>,
    categoryCount: ReadonlyMap<Category, number>,
  ): Question | undefined {
    let best: Question | undefined;
    let bestUses = Number.POSITIVE_INFINITY;
    for (const candidate of candidates) {
      if (usedIds.has(candidate.id)) continue;
      const uses = categoryCount.get(candidate.category) ?? 0;
      if (uses < bestUses) {
        best = candidate;
        bestUses = uses;
        if (uses === 0) break;
      }
    }
    return best;
  }

  private withShuffledOptions(question: Question): Question {
    const options = shuffle(question.options, this.random) as Question['options'];
    return { ...question, options };
  }
}

export function isCorrectAnswer(question: Question, selected: string): boolean {
  return question.correctAnswer === selected;
}
