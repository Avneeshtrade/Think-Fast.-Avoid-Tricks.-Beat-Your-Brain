import { memo } from 'react';
import { CheckCircle2, Clock, XCircle } from 'lucide-react';
import { CATEGORY_LABELS, DIFFICULTY_LABELS } from '../game/config/gameConfig';
import type { AnswerRecord, QuestionVisual } from '../game/types/game.types';

/** Short text description of a picture so the review still makes sense without it. */
function describeVisual(visual: QuestionVisual): string {
  switch (visual.kind) {
    case 'shapes':
      return `Picture: ${visual.shapes.map((s) => `${s.color} ${s.shape}`).join(', ')}`;
    case 'oddOneOut':
      return `Picture: a grid of "${visual.base}" with one "${visual.odd}" hidden in it`;
    case 'text':
      return `Picture text: ${visual.lines.join(' ')}`;
    case 'stroop':
      return `Picture: the word ${visual.word} printed in ${visual.ink} ink`;
    case 'mullerLyer':
      return visual.bottomScale === 1 ? 'Picture: two equal lines with arrow fins' : 'Picture: arrow-fin lines, bottom one really longer';
    case 'ebbinghaus':
      return visual.rightScale === 1 ? 'Picture: two equal circles with different neighbours' : 'Picture: circles with neighbours, right one really bigger';
    case 'ponzo':
      return 'Picture: two equal bars between converging rails';
    case 'verticalHorizontal':
      return 'Picture: an upside-down T with equal lines';
    case 'contrast':
      return 'Picture: identical grey squares on dark and light backgrounds';
    case 'scintillatingGrid':
      return 'Picture: grey grid with white dots at every crossing';
    case 'cafeWall':
      return 'Picture: offset black-and-white tiles with straight grey lines';
  }
}

interface QuestionCardProps {
  record: AnswerRecord;
  index: number;
}

/** Read-only summary of one answered question, used in "Review Answers". */
function QuestionCardComponent({ record, index }: QuestionCardProps) {
  const { question, selected, isCorrect, responseTimeMs, pointsAwarded } = record;
  const status = selected === null ? 'timeout' : isCorrect ? 'correct' : 'wrong';
  const StatusIcon = status === 'correct' ? CheckCircle2 : status === 'wrong' ? XCircle : Clock;
  const visualNote = question.memorize ? `Memorize: ${question.memorize.content.replace(/\n/g, ' ')}` : null;

  return (
    <article className={`question-card question-card--${status}`}>
      <header className="question-card__meta">
        <span className="question-card__number">Q{index + 1}</span>
        <span className="chip">{question.section ?? CATEGORY_LABELS[question.category]}</span>
        <span className={`chip chip--${question.difficulty}`}>{DIFFICULTY_LABELS[question.difficulty]}</span>
        <span className="question-card__status">
          <StatusIcon size={18} aria-hidden="true" />
          {status === 'correct' ? `+${pointsAwarded}` : status === 'wrong' ? 'Wrong' : 'Timed out'}
        </span>
      </header>
      <h3>{question.text}</h3>
      {visualNote && <p className="question-card__note">{visualNote}</p>}
      {question.visual && <p className="question-card__note">{describeVisual(question.visual)}</p>}
      <ul className="question-card__options">
        {question.options.map((option) => {
          const isAnswer = option === question.correctAnswer;
          const isPicked = option === selected;
          return (
            <li
              key={option}
              className={`${isAnswer ? 'is-answer' : ''} ${isPicked && !isAnswer ? 'is-wrong' : ''}`}
            >
              {option}
              {isAnswer && <span className="sr-only"> (correct answer)</span>}
              {isPicked && <span className="question-card__picked"> • your pick</span>}
            </li>
          );
        })}
      </ul>
      <p className="question-card__explanation">{question.explanation}</p>
      {responseTimeMs !== null && <p className="question-card__time">Answered in {(responseTimeMs / 1000).toFixed(1)}s</p>}
    </article>
  );
}

export const QuestionCard = memo(QuestionCardComponent);
