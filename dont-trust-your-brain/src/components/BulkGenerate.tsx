import { useState } from 'react';
import { Layers } from 'lucide-react';
import { DIFFICULTY_ORDER } from '../game/config/gameConfig';
import type { AdminQuestionStats, AiConfig, Category } from '../game/types/game.types';
import type { GenerationJob, GenerationRun } from '../hooks/useGenerationRun';
import { NumberField } from './NumberField';

interface BulkGenerateProps {
  ai: AiConfig;
  stats: AdminQuestionStats;
  run: GenerationRun;
}

/** What is missing to reach the target. Emptiest categories come first, so new ones become playable soonest. */
function planJobs(ai: AiConfig, stats: AdminQuestionStats, target: number): GenerationJob[] {
  const total = (category: Category): number => DIFFICULTY_ORDER.reduce((sum, level) => sum + stats.coverage[category][level], 0);
  return [...ai.categories]
    .sort((a, b) => total(a) - total(b))
    .flatMap((category) => DIFFICULTY_ORDER.map((difficulty) => ({ category, difficulty, count: target - stats.coverage[category][difficulty] })))
    .filter((job) => job.count > 0);
}

/** Admin tool: top up every Gemini category to a target size. Drafts still need approval. */
export function BulkGenerate({ ai, stats, run }: BulkGenerateProps) {
  const [target, setTarget] = useState(10);
  const [model, setModel] = useState(ai.defaultModel);
  const jobs = planJobs(ai, stats, target);
  const missing = jobs.reduce((sum, job) => sum + job.count, 0);
  const requests = jobs.reduce((sum, job) => sum + Math.ceil(job.count / ai.maxPerRequest), 0);

  return (
    <section className="card">
      <h2>Fill all categories with Gemini</h2>
      <p className="muted">
        Tops up all {ai.categories.length} Gemini categories at every difficulty, counting what you already have. A new category appears to
        players once it has 10 approved questions.
      </p>
      <div className="admin-form">
        <NumberField label="Questions per difficulty" value={target} min={1} max={500} disabled={run.running} onChange={setTarget} />
        <label className="field">
          <span>Gemini model</span>
          <select value={model} disabled={run.running} onChange={(e) => setModel(e.target.value)}>
            {ai.models.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
        </label>
      </div>
      <button type="button" className="btn btn--primary btn--block" disabled={run.running || missing === 0} onClick={() => void run.start(jobs, { model })}>
        <Layers size={20} aria-hidden="true" />
        {missing === 0 ? 'Every category is full' : `Fill with ${missing} question${missing === 1 ? '' : 's'}`}
      </button>
      {missing > 0 && !run.running && (
        <p className="muted bulk-hint">
          Uses about {requests} Gemini request{requests === 1 ? '' : 's'}.
        </p>
      )}
    </section>
  );
}
