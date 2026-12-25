import { useEffect, useMemo, useState } from 'react';
import { ChevronRight, Play, Search } from 'lucide-react';
import { Header } from '../components/Header';
import { Modal } from '../components/Modal';
import { api } from '../services/apiClient';
import { EXAM_GROUP_LABELS, EXAM_GROUPS, EXAM_RULES, EXAMS, searchExams, type Exam, type ExamGroup } from '../../shared/exams';

const COUNTRIES = [...new Set(EXAMS.map((exam) => exam.country))].sort((a, b) =>
  a === 'International' ? -1 : b === 'International' ? 1 : a.localeCompare(b),
);

interface ExamsProps {
  starting: boolean;
  signedIn: boolean;
  onStart: (examId: string) => void;
  onBack: () => void;
}

/** Choose an exam or subject by name, type or country, then take a short test for it. */
export function Exams({ starting, signedIn, onStart, onBack }: ExamsProps) {
  const [query, setQuery] = useState('');
  const [group, setGroup] = useState<ExamGroup | ''>('');
  const [country, setCountry] = useState('');
  const [chosen, setChosen] = useState<Exam | null>(null);

  /** Exams with enough approved questions; null while unknown (loading, signed out or offline). */
  const [ready, setReady] = useState<ReadonlySet<string> | null>(null);

  useEffect(() => {
    if (!signedIn) return undefined;
    let cancelled = false;
    api
      .exams()
      .then((ids) => {
        if (!cancelled) setReady(new Set(ids));
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [signedIn]);

  const found = useMemo(() => searchExams(query, group, country), [query, group, country]);
  const isReady = (exam: Exam): boolean => ready === null || ready.has(exam.id);
  const available = ready ? found.filter(isReady) : [];
  const rest = ready ? found.filter((exam) => !isReady(exam)) : found;
  // Exams that can be taken now come first. While searching, the others stay in one list, best matches first.
  const lists = [
    { title: 'Available now', exams: available },
    ...(query.trim()
      ? [{ title: ready ? 'Coming soon' : 'Search results', exams: rest }]
      : EXAM_GROUPS.map((id) => ({ title: EXAM_GROUP_LABELS[id], exams: rest.filter((exam) => exam.group === id) }))),
  ];

  return (
    <main className="page info-page exams-page">
      <Header title="Exam Practice" subtitle="Pick an exam or subject and see how ready you are" onBack={onBack} />

      <section className="card">
        <div className="admin-filters exam-filters">
          <div className="admin-search">
            <Search size={16} aria-hidden="true" />
            <input
              type="search"
              placeholder="Search, e.g. JEE, IELTS, operating systems"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              aria-label="Search exams and subjects"
            />
          </div>
          <select value={group} onChange={(event) => setGroup(event.target.value as ExamGroup | '')} aria-label="Type of exam">
            <option value="">All types</option>
            {EXAM_GROUPS.map((id) => (
              <option key={id} value={id}>
                {EXAM_GROUP_LABELS[id]}
              </option>
            ))}
          </select>
          <select value={country} onChange={(event) => setCountry(event.target.value)} aria-label="Country">
            <option value="">All countries</option>
            {COUNTRIES.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </select>
        </div>
        <p className="muted" role="status">
          {found.length} {found.length === 1 ? 'exam or subject' : 'exams and subjects'}
          {ready && `, ${available.length} available now`}
        </p>
      </section>

      {found.length === 0 && <p className="empty-state">Nothing matches. Try a shorter name, or choose all types and countries.</p>}

      {lists.map(
        ({ title, exams }) =>
          exams.length > 0 && (
            <section className="card" key={title}>
              <h2>{title}</h2>
              <ul className="exam-list">
                {exams.map((exam) => (
                  <li key={exam.id}>
                    <button type="button" className="exam-option" disabled={!isReady(exam)} onClick={() => setChosen(exam)}>
                      <span className="exam-option__text">
                        <strong>{exam.name}</strong>
                        <span>{exam.group === 'cs' ? exam.sections.slice(0, 3).join(', ') : `${exam.fullName} · ${exam.country}`}</span>
                      </span>
                      {isReady(exam) ? <ChevronRight size={18} aria-hidden="true" /> : <span className="exam-option__soon">Coming soon</span>}
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          ),
      )}

      <p className="muted exam-note">
        Practice questions are written with AI and approved by an admin, but can still contain mistakes. They are not official, and we are not connected to any
        exam body.
      </p>

      <Modal
        open={chosen !== null}
        title={chosen?.name ?? ''}
        onClose={() => setChosen(null)}
        actions={
          <button type="button" className="btn btn--primary" disabled={starting} onClick={() => chosen && onStart(chosen.id)}>
            {starting ? <span className="spinner spinner--small" aria-hidden="true" /> : <Play size={20} aria-hidden="true" />}
            {starting ? 'Preparing questions…' : signedIn ? 'Start test' : 'Log in to start'}
          </button>
        }
      >
        {chosen && (
          <div className="exam-details">
            {chosen.group !== 'cs' && (
              <p>
                {chosen.fullName} · {chosen.country}
              </p>
            )}
            <ul className="exam-details__sections" aria-label="Sections">
              {chosen.sections.map((section) => (
                <li key={section} className="chip">
                  {section}
                </li>
              ))}
            </ul>
            <p>
              {EXAM_RULES.questionsPerTest} questions, {EXAM_RULES.secondsPerQuestion} seconds each. You get a score for every section it
              covers.
            </p>
            <p className="muted">Exam tests do not change your game score or leaderboard place.</p>
          </div>
        )}
      </Modal>
    </main>
  );
}
