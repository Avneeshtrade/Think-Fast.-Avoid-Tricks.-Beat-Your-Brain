import { useEffect, useState } from 'react';
import { CheckCircle2, Clock, Flame, GraduationCap, Home as HomeIcon, ListChecks, RotateCcw, Sparkles, Target, Trophy, XCircle } from 'lucide-react';
import { AchievementIcon } from '../components/AchievementIcon';
import { AdSlot } from '../components/AdSlot';
import { ExamResult, examVerdict } from '../components/ExamResult';
import { Modal } from '../components/Modal';
import { QuestionCard } from '../components/QuestionCard';
import { GuideLinks } from '../components/SiteLinks';
import type { ResultSummary } from '../hooks/useGame';
import { ACHIEVEMENTS, getPerformanceMessage } from '../services/progressService';
import { findExam } from '../../shared/exams';
import { audioService } from '../services/audioService';
import { formatNumber } from '../utils/helpers';

interface ResultProps {
  summary: ResultSummary | null;
  bestScore: number;
  starting: boolean;
  onPlayAgain: () => void;
  onHome: () => void;
  onExams: () => void;
}

export function Result({ summary, bestScore, starting, onPlayAgain, onHome, onExams }: ResultProps) {
  const [reviewOpen, setReviewOpen] = useState(false);

  useEffect(() => {
    if (summary && summary.newAchievements.length > 0) {
      const id = window.setTimeout(() => audioService.play('achievement'), 500);
      return () => window.clearTimeout(id);
    }
    return undefined;
  }, [summary]);

  if (!summary) {
    return (
      <main className="page result">
        <div className="empty-state">
          <h2>No results yet</h2>
          <p>Play a round and your results will appear here.</p>
          <button type="button" className="btn btn--primary" onClick={onHome}>
            <HomeIcon size={18} aria-hidden="true" /> Back to Home
          </button>
        </div>
      </main>
    );
  }

  const { result, newAchievements, isNewBest } = summary;
  const { exam } = result;
  const verdict = exam ? examVerdict(exam) : null;
  const performance = verdict ? { title: verdict.title, message: verdict.advice } : getPerformanceMessage(result.accuracy);
  const modeLabel = exam
    ? `${findExam(exam.examId)?.name ?? 'Exam'} test`
    : result.mode === 'daily'
      ? `Daily Challenge • ${result.dateKey}`
      : 'Classic Round';
  const unlocked = ACHIEVEMENTS.filter((a) => newAchievements.includes(a.id));

  return (
    <main className="page result">
      <section className="result-hero">
        <p className="result-hero__mode">{modeLabel}</p>
        <h1>{performance.title}</h1>
        <p className="result-hero__message">{performance.message}</p>
        <div className="final-score" aria-label={exam ? `${result.correct} of ${result.totalQuestions} correct` : `Final score ${result.score}`}>
          <span className="final-score__value">{exam ? `${result.correct}/${result.totalQuestions}` : formatNumber(result.score)}</span>
          <span className="final-score__label">{exam ? 'correct' : 'points'}</span>
        </div>
        {isNewBest && (
          <p className="new-best">
            <Sparkles size={18} aria-hidden="true" /> New best score!
          </p>
        )}
      </section>

      <section className="result-grid" aria-label="Round statistics">
        <div className="result-stat result-stat--good">
          <CheckCircle2 size={20} aria-hidden="true" />
          <strong>{result.correct}</strong>
          <span>Correct</span>
        </div>
        <div className="result-stat result-stat--bad">
          <XCircle size={20} aria-hidden="true" />
          <strong>{result.incorrect}</strong>
          <span>Incorrect</span>
        </div>
        <div className="result-stat result-stat--warn">
          <Clock size={20} aria-hidden="true" />
          <strong>{result.unanswered}</strong>
          <span>Unanswered</span>
        </div>
        <div className="result-stat">
          <Target size={20} aria-hidden="true" />
          <strong>{result.accuracy}%</strong>
          <span>Accuracy</span>
        </div>
        <div className="result-stat">
          <Trophy size={20} aria-hidden="true" />
          <strong>{exam ? exam.testsTaken : formatNumber(bestScore)}</strong>
          <span>{exam ? 'Tests taken' : 'Best score'}</span>
        </div>
        <div className="result-stat">
          <Flame size={20} aria-hidden="true" />
          <strong>{result.highestStreak}</strong>
          <span>Highest streak</span>
        </div>
      </section>

      {exam && <ExamResult report={exam} />}

      {unlocked.length > 0 && (
        <section className="unlocked" aria-label="New achievements">
          <h2>Achievement unlocked!</h2>
          <ul>
            {unlocked.map((achievement) => (
              <li key={achievement.id} className="badge badge--unlocked badge--new">
                <AchievementIcon id={achievement.id} />
                <div>
                  <strong>{achievement.title}</strong>
                  <small>{achievement.description}</small>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      <nav className="result-actions" aria-label="Next steps">
        <button type="button" className="btn btn--primary btn--large" onClick={onPlayAgain} disabled={starting}>
          {starting ? <span className="spinner spinner--small" aria-hidden="true" /> : <RotateCcw size={20} aria-hidden="true" />}
          {starting ? 'Preparing new questions…' : exam ? 'Take another test' : 'Play Again'}
        </button>
        <button type="button" className="btn btn--secondary" onClick={() => setReviewOpen(true)}>
          <ListChecks size={20} aria-hidden="true" /> Review Answers
        </button>
        {exam && (
          <button type="button" className="btn btn--secondary" onClick={onExams}>
            <GraduationCap size={20} aria-hidden="true" /> Choose another exam
          </button>
        )}
        <button type="button" className="btn btn--ghost" onClick={onHome}>
          <HomeIcon size={20} aria-hidden="true" /> Back to Home
        </button>
      </nav>

      {/* The guide links also keep the ad well away from the buttons above. */}
      <GuideLinks title="Sharpen up before the next round" limit={3} />
      <AdSlot />

      <Modal open={reviewOpen} title="Review Answers" onClose={() => setReviewOpen(false)} size="large">
        <div className="review-list">
          {result.answers.map((record, index) => (
            <QuestionCard key={record.question.id} record={record} index={index} />
          ))}
        </div>
      </Modal>
    </main>
  );
}
