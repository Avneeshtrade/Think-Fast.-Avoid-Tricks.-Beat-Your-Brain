import { memo } from 'react';
import { Flame, Hash, Trophy } from 'lucide-react';
import { formatNumber } from '../utils/helpers';

interface ScoreBoardProps {
  questionNumber: number;
  totalQuestions: number;
  score: number;
  streak: number;
}

function ScoreBoardComponent({ questionNumber, totalQuestions, score, streak }: ScoreBoardProps) {
  return (
    <div className="scoreboard" aria-live="polite">
      <div className="scoreboard__item" title="Question">
        <Hash size={16} aria-hidden="true" />
        <span className="scoreboard__label">Question</span>
        <strong>
          {questionNumber}
          <small>/{totalQuestions}</small>
        </strong>
      </div>
      <div className="scoreboard__item scoreboard__item--score" title="Score">
        <Trophy size={16} aria-hidden="true" />
        <span className="scoreboard__label">Score</span>
        <strong key={score} className="pop">{formatNumber(score)}</strong>
      </div>
      <div className={`scoreboard__item ${streak >= 3 ? 'scoreboard__item--hot' : ''}`} title="Streak">
        <Flame size={16} aria-hidden="true" />
        <span className="scoreboard__label">Streak</span>
        <strong>{streak}</strong>
      </div>
    </div>
  );
}

export const ScoreBoard = memo(ScoreBoardComponent);
