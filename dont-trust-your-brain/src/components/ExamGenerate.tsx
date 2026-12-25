import { useState } from 'react';
import { GraduationCap } from 'lucide-react';
import { EXAM_GROUP_LABELS, EXAM_GROUPS, EXAMS, findExam, type ExamGroup } from '../../shared/exams';
import type { AdminQuestionStats, AiConfig } from '../game/types/game.types';
import { REQUEST_GAP_MS, type GenerationJob, type GenerationRun } from '../hooks/useGenerationRun';
import { ExamSelect } from './ExamSelect';
import { NumberField } from './NumberField';

interface ExamGenerateProps {
  ai: AiConfig;
  stats: AdminQuestionStats;
  run: GenerationRun;
}

/** Admin tool: write questions for one exam or subject, a whole type, or all of them. Drafts still need approval. */
export function ExamGenerate({ ai, stats, run }: ExamGenerateProps) {
  const [group, setGroup] = useState<ExamGroup | ''>('cs');
  const [examId, setExamId] = useState('');
  const [target, setTarget] = useState(20);
  const [topic, setTopic] = useState('');
  const [model, setModel] = useState(ai.defaultModel);

  const count = (id: string): number => stats.exams[id] ?? 0;
  const chosen = EXAMS.filter((exam) => (examId ? exam.id === examId : !group || exam.group === group));
  const jobs = chosen
    .map((exam): GenerationJob => ({ category: 'exam', examId: exam.id, difficulty: 'medium', count: target - count(exam.id) }))
    .filter((job) => job.count > 0)
    // Exams with the fewest questions first, so they become playable soonest.
    .sort((a, b) => b.count - a.count);
  const missing = jobs.reduce((sum, job) => sum + job.count, 0);
  const requests = jobs.reduce((sum, job) => sum + Math.ceil(job.count / ai.maxPerRequest), 0);
  const minutes = Math.ceil((requests * REQUEST_GAP_MS) / 60_000);
  const existing = chosen.reduce((sum, exam) => sum + count(exam.id), 0);

  return (
    <section className="card">
      <h2>Generate for exams &amp; subjects</h2>
      <p className="muted">
        Tops up each exam or subject to the number you choose, spread over its sections. Questions are saved in the database as drafts:
        players get them after you approve them in the Review tab. A test needs 10 approved questions.
      </p>
      <div className="admin-form">
        <label className="field">
          <span>Type</span>
          <select
            value={group}
            disabled={run.running}
            onChange={(event) => {
              setGroup(event.target.value as ExamGroup | '');
              setExamId('');
            }}
          >
            <option value="">All types</option>
            {EXAM_GROUPS.map((id) => (
              <option key={id} value={id}>
                {EXAM_GROUP_LABELS[id]}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>Exam or subject</span>
          <ExamSelect value={examId} group={group} disabled={run.running} allLabel={group ? 'All of this type' : 'All exams and subjects'} onChange={setExamId} />
        </label>
        <NumberField label="Questions per exam" value={target} min={1} max={500} disabled={run.running} onChange={setTarget} />
        <label className="field">
          <span>Gemini model</span>
          <select value={model} disabled={run.running} onChange={(event) => setModel(event.target.value)}>
            {ai.models.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </select>
        </label>
        {examId && (
          <label className="field admin-form__wide">
            <span>Topic (optional)</span>
            <input type="text" maxLength={120} value={topic} onChange={(event) => setTopic(event.target.value)} placeholder="e.g. binary trees, organic chemistry" />
          </label>
        )}
      </div>
      <p className="muted">
        {examId ? findExam(examId)?.name : `${chosen.length} exams and subjects`}: {existing} question{existing === 1 ? '' : 's'} now, drafts included.
      </p>
      <button
        type="button"
        className="btn btn--primary btn--block"
        disabled={run.running || missing === 0}
        onClick={() => void run.start(jobs, { model, topic: (examId && topic.trim()) || undefined })}
      >
        <GraduationCap size={20} aria-hidden="true" />
        {missing === 0 ? 'Already full. Choose a higher number for more' : `Generate ${missing} question${missing === 1 ? '' : 's'}`}
      </button>
      {missing > 0 && !run.running && (
        <p className="muted bulk-hint">
          Uses about {requests} Gemini request{requests === 1 ? '' : 's'} and takes at least {minutes} minute{minutes === 1 ? '' : 's'}.
          {requests > 100 && ' The free Gemini plan may stop a run this long. Press the button again later to continue.'}
        </p>
      )}
    </section>
  );
}
