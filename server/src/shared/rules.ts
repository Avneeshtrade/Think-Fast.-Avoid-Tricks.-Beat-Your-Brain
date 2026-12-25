/*
 * Copy of dont-trust-your-brain/shared — the frontend has an identical folder.
 * If you change game rules, types, scoring or validation, update BOTH copies.
 */
import type { Category, Difficulty } from './types';

/** Core gameplay rules — the single source of truth for the frontend and the backend. */
export const GAME_RULES = {
  questionsPerRound: 10,
  secondsPerQuestion: 15,
  pointsCorrect: 100,
  pointsWrong: 0,
  pointsTimeout: 0,
  streakForBonus: 3,
  streakBonus: 50,
  /** Delay before automatically moving to the next question (ms). */
  feedbackDelayMs: 2600,
  /** A round counts as a "win" at this accuracy (%) or higher. */
  winAccuracy: 70,
} as const;

/** Allowed range for the timing an admin can set (seconds). */
export const TIMING_LIMITS = {
  questionSeconds: { min: 3, max: 120 },
  memorizeSeconds: { min: 1, max: 30 },
} as const;

/** How many questions of each difficulty a round contains, per setting. Ordered easy -> hard. */
export const DIFFICULTY_PLAN: Record<Difficulty, Record<Difficulty, number>> = {
  easy: { easy: 6, medium: 4, hard: 0 },
  medium: { easy: 3, medium: 4, hard: 3 },
  hard: { easy: 0, medium: 3, hard: 7 },
};

export const DIFFICULTY_ORDER: Difficulty[] = ['easy', 'medium', 'hard'];

export const DIFFICULTIES: readonly Difficulty[] = DIFFICULTY_ORDER;

export const CATEGORIES: readonly Category[] = [
  'math',
  'logic',
  'visual',
  'memory',
  'knowledge',
  'word',
  'illusion',
  'unexpected',
  'science',
  'history',
  'geography',
  'sports',
  'technology',
  'entertainment',
  'nature',
  'food',
  'exam',
];

/** Categories of the brain-teaser game. Exam questions are only used in exam tests. */
export const PLAY_CATEGORIES: readonly Category[] = CATEGORIES.filter((category) => category !== 'exam');

export const DAILY_DIFFICULTY: Difficulty = 'medium';

export const CATEGORY_LABELS: Record<Category, string> = {
  math: 'Mathematical Trick',
  logic: 'Logical Reasoning',
  visual: 'Visual Observation',
  memory: 'Memory Challenge',
  knowledge: 'General Knowledge',
  word: 'Word Puzzle',
  illusion: 'Optical Illusion',
  unexpected: 'Unexpected Question',
  science: 'Science',
  history: 'History',
  geography: 'Geography',
  sports: 'Sports',
  technology: 'Technology',
  entertainment: 'Movies & Music',
  nature: 'Animals & Nature',
  food: 'Food & Cooking',
  exam: 'Exams & Subjects',
};

export const DIFFICULTY_LABELS: Record<Difficulty, string> = {
  easy: 'Easy',
  medium: 'Medium',
  hard: 'Hard',
};
