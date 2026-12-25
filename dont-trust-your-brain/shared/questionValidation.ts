import { CATEGORIES, DIFFICULTIES } from './rules';
import type { Category, Difficulty, QuestionDraft } from './types';

/** Limits that keep questions readable within the answer time. */
export const QUESTION_LIMITS = {
  textMin: 5,
  textMax: 160,
  optionMax: 40,
  explanationMin: 5,
  explanationMax: 220,
  memorizeMax: 60,
  memorizeMinMs: 1500,
  memorizeMaxMs: 6000,
} as const;

/** Exam questions have more time, so they may be longer. */
export const EXAM_QUESTION_LIMITS = { textMax: 240, optionMax: 60 } as const;

/**
 * Validates a question draft (from an admin or from Gemini).
 * Returns a list of problems; an empty list means the draft is valid.
 */
export function validateQuestionDraft(draft: QuestionDraft): string[] {
  const errors: string[] = [];
  const text = draft.text?.trim() ?? '';
  const options = Array.isArray(draft.options) ? draft.options.map((o) => (typeof o === 'string' ? o.trim() : '')) : [];
  const explanation = draft.explanation?.trim() ?? '';
  const { textMax, optionMax } = draft.category === 'exam' ? EXAM_QUESTION_LIMITS : QUESTION_LIMITS;

  if (!CATEGORIES.includes(draft.category as Category)) errors.push('Unknown category.');
  if (!DIFFICULTIES.includes(draft.difficulty as Difficulty)) errors.push('Unknown difficulty.');
  if (text.length < QUESTION_LIMITS.textMin || text.length > textMax) {
    errors.push(`Question text must be ${QUESTION_LIMITS.textMin}–${textMax} characters.`);
  }
  if (options.length !== 4) errors.push('Exactly 4 options are required.');
  if (options.some((o) => o.length === 0)) errors.push('Options cannot be empty.');
  if (options.some((o) => o.length > optionMax)) errors.push(`Options must be at most ${optionMax} characters.`);
  if (new Set(options.map((o) => o.toLowerCase())).size !== options.length) errors.push('Options must all be different.');
  if (!options.includes(draft.correctAnswer?.trim() ?? '')) errors.push('The correct answer must be one of the options.');
  if (explanation.length < QUESTION_LIMITS.explanationMin || explanation.length > QUESTION_LIMITS.explanationMax) {
    errors.push(`Explanation must be ${QUESTION_LIMITS.explanationMin}–${QUESTION_LIMITS.explanationMax} characters.`);
  }
  if (draft.category === 'memory' && !draft.memorize?.content?.trim()) errors.push('Memory questions need something to memorize.');
  if (draft.memorize) {
    const content = draft.memorize.content?.trim() ?? '';
    if (content.length === 0 || content.length > QUESTION_LIMITS.memorizeMax) {
      errors.push(`Memorize content must be 1–${QUESTION_LIMITS.memorizeMax} characters.`);
    }
    const ms = draft.memorize.durationMs;
    if (!Number.isInteger(ms) || ms < QUESTION_LIMITS.memorizeMinMs || ms > QUESTION_LIMITS.memorizeMaxMs) {
      errors.push(`Memorize time must be ${QUESTION_LIMITS.memorizeMinMs}–${QUESTION_LIMITS.memorizeMaxMs} ms.`);
    }
  }
  return errors;
}

/** Trims every field so stored questions are clean. */
export function normalizeDraft(draft: QuestionDraft): QuestionDraft {
  const options = draft.options.map((o) => o.trim()) as QuestionDraft['options'];
  return {
    category: draft.category,
    difficulty: draft.difficulty,
    text: draft.text.trim().replace(/\s+/g, ' '),
    options,
    correctAnswer: draft.correctAnswer.trim(),
    explanation: draft.explanation.trim().replace(/\s+/g, ' '),
    memorize: draft.memorize?.content?.trim()
      ? { content: draft.memorize.content.trim(), durationMs: draft.memorize.durationMs }
      : null,
  };
}

/** Normalised text used to detect duplicate questions. Keeps letters of every script (some exams are not in English). */
export function questionFingerprint(text: string): string {
  return text.toLowerCase().replace(/[^\p{L}\p{N}\p{M}]+/gu, ' ').trim();
}
