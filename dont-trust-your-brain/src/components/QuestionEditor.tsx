import { useState } from 'react';
import { CheckCircle2, Save, Trash2 } from 'lucide-react';
import { CATEGORY_LABELS, DIFFICULTY_LABELS, PLAY_CATEGORIES } from '../game/config/gameConfig';
import type { AdminQuestion, Category, Difficulty, QuestionDraft } from '../game/types/game.types';
import { normalizeDraft, validateQuestionDraft } from '../../shared/questionValidation';

/** Exam questions belong to an exam, so a question cannot be moved in or out of that category. */
const CATEGORIES = PLAY_CATEGORIES;
const DIFFICULTIES = Object.keys(DIFFICULTY_LABELS) as Difficulty[];

interface QuestionEditorProps {
  question?: AdminQuestion;
  saving?: boolean;
  onSave: (draft: QuestionDraft) => void | Promise<void>;
  /** Saves the current edits and approves the draft. */
  onApprove?: (draft: QuestionDraft) => void | Promise<void>;
  onDelete?: () => void;
  onCancel?: () => void;
  saveLabel?: string;
}

function toDraft(question?: AdminQuestion): QuestionDraft {
  if (!question) {
    return { category: 'knowledge', difficulty: 'easy', text: '', options: ['', '', '', ''], correctAnswer: '', explanation: '', memorize: null };
  }
  return {
    category: question.category,
    difficulty: question.difficulty,
    text: question.text,
    options: [...question.options] as QuestionDraft['options'],
    correctAnswer: question.correctAnswer,
    explanation: question.explanation,
    memorize: question.memorize ?? null,
  };
}

/** Form for editing a question: text, 4 options with the correct one marked, explanation, memorize step. */
export function QuestionEditor({ question, saving, onSave, onApprove, onDelete, onCancel, saveLabel = 'Save' }: QuestionEditorProps) {
  const [draft, setDraft] = useState<QuestionDraft>(() => toDraft(question));
  const [errors, setErrors] = useState<string[]>([]);
  const isPicture = Boolean(question?.visual);
  const isExam = question?.category === 'exam';

  const set = <K extends keyof QuestionDraft>(key: K, value: QuestionDraft[K]): void => setDraft((d) => ({ ...d, [key]: value }));

  const setOption = (index: number, value: string): void => {
    setDraft((d) => {
      const options = [...d.options] as QuestionDraft['options'];
      const wasCorrect = d.correctAnswer === options[index];
      options[index] = value;
      return { ...d, options, correctAnswer: wasCorrect ? value : d.correctAnswer };
    });
  };

  const withValidDraft = (action: (clean: QuestionDraft) => void | Promise<void>): void => {
    const problems = validateQuestionDraft(draft);
    setErrors(problems);
    if (problems.length === 0) void action(normalizeDraft(draft));
  };

  return (
    <div className="question-editor">
      <div className="question-editor__row">
        <label className="field">
          <span>Category</span>
          <select value={draft.category} disabled={isPicture || isExam} onChange={(e) => set('category', e.target.value as Category)}>
            {(isExam ? (['exam'] as const) : CATEGORIES).map((c) => (
              <option key={c} value={c}>
                {CATEGORY_LABELS[c]}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>Difficulty</span>
          <select value={draft.difficulty} onChange={(e) => set('difficulty', e.target.value as Difficulty)}>
            {DIFFICULTIES.map((d) => (
              <option key={d} value={d}>
                {DIFFICULTY_LABELS[d]}
              </option>
            ))}
          </select>
        </label>
      </div>

      {isPicture && <p className="muted">This question has a drawn picture ({question?.visual?.kind}); its category is fixed.</p>}

      {draft.category === 'memory' && (
        <div className="question-editor__row">
          <label className="field question-editor__grow">
            <span>Shown first (memorize)</span>
            <input
              type="text"
              value={draft.memorize?.content ?? ''}
              onChange={(e) => set('memorize', { content: e.target.value, durationMs: draft.memorize?.durationMs ?? 3000 })}
              placeholder="e.g. 7  3  9  2"
            />
          </label>
          <label className="field">
            <span>Time (ms)</span>
            <input
              type="number"
              min={1500}
              max={6000}
              step={250}
              value={draft.memorize?.durationMs ?? 3000}
              onChange={(e) => set('memorize', { content: draft.memorize?.content ?? '', durationMs: Number(e.target.value) })}
            />
          </label>
        </div>
      )}

      <label className="field">
        <span>Question</span>
        <textarea rows={2} value={draft.text} onChange={(e) => set('text', e.target.value)} />
      </label>

      <fieldset className="question-editor__options">
        <legend>Options — select the correct one</legend>
        {draft.options.map((option, index) => (
          <div key={index} className={`option-input ${option && option === draft.correctAnswer ? 'option-input--correct' : ''}`}>
            <input
              type="radio"
              name={`correct-${question?.id ?? 'new'}`}
              aria-label={`Option ${index + 1} is correct`}
              checked={option !== '' && option === draft.correctAnswer}
              onChange={() => set('correctAnswer', option)}
            />
            <input type="text" value={option} onChange={(e) => setOption(index, e.target.value)} placeholder={`Option ${index + 1}`} />
          </div>
        ))}
      </fieldset>

      <label className="field">
        <span>Explanation (shown after answering)</span>
        <textarea rows={2} value={draft.explanation} onChange={(e) => set('explanation', e.target.value)} />
      </label>

      {errors.length > 0 && (
        <ul className="form-error question-editor__errors" role="alert">
          {errors.map((error) => (
            <li key={error}>{error}</li>
          ))}
        </ul>
      )}

      <div className="question-editor__actions">
        {onDelete && (
          <button type="button" className="btn btn--danger btn--small" onClick={onDelete} disabled={saving}>
            <Trash2 size={16} aria-hidden="true" /> Delete
          </button>
        )}
        {onCancel && (
          <button type="button" className="btn btn--ghost btn--small" onClick={onCancel} disabled={saving}>
            Cancel
          </button>
        )}
        <button type="button" className="btn btn--secondary btn--small" onClick={() => withValidDraft(onSave)} disabled={saving}>
          <Save size={16} aria-hidden="true" /> {saveLabel}
        </button>
        {onApprove && (
          <button type="button" className="btn btn--primary btn--small" onClick={() => withValidDraft(onApprove)} disabled={saving}>
            <CheckCircle2 size={16} aria-hidden="true" /> Approve
          </button>
        )}
      </div>
    </div>
  );
}
