import { EXAM_RULES, examReadiness, findExam, type Readiness } from '../../shared/exams';
import type { ExamReport } from '../game/types/game.types';

const VERDICTS: Record<Readiness, { title: string; advice: string }> = {
  ready: { title: 'On track', advice: 'You are answering most questions correctly. Keep it up with full-length official practice papers.' },
  close: { title: 'Getting there', advice: 'You know a good part of this. Work on your weakest sections, then test yourself again.' },
  not_yet: { title: 'Not ready yet', advice: 'Go back over the basics of the sections below, then try another test.' },
};

export function examVerdict(report: ExamReport): { title: string; advice: string } {
  return VERDICTS[examReadiness(report.recentAccuracy)];
}

/** Readiness and section scores after an exam test. */
export function ExamResult({ report }: { report: ExamReport }) {
  const counted = Math.min(report.testsTaken, EXAM_RULES.recentTests);
  const sections = [...report.sections].sort((a, b) => a.correct / a.total - b.correct / b.total);

  return (
    <section className="card exam-result">
      <h2>How ready are you?</h2>
      <div className="exam-meter" role="img" aria-label={`Average ${report.recentAccuracy}%, target ${EXAM_RULES.readyAt}%`}>
        <span className="exam-meter__fill" style={{ width: `${report.recentAccuracy}%` }} />
        <span className="exam-meter__target" style={{ left: `${EXAM_RULES.readyAt}%` }} />
      </div>
      <p>
        <strong>{report.recentAccuracy}%</strong> {counted === 1 ? 'on your first test' : `average over your last ${counted} tests`}. The
        practice target is {EXAM_RULES.readyAt}%.
      </p>
      {report.testsTaken < 3 && <p className="muted">Take at least 3 tests for a more reliable picture.</p>}

      <h3>By section, weakest first</h3>
      <ul className="exam-sections">
        {sections.map((section) => (
          <li key={section.name}>
            <span>{section.name}</span>
            <strong>
              {section.correct}/{section.total}
            </strong>
          </li>
        ))}
      </ul>
      <p className="muted">
        This is a practice estimate, not an official result.
        {findExam(report.examId)?.group !== 'cs' && ' Check the official exam website for who can apply and what score you need.'}
      </p>
    </section>
  );
}
