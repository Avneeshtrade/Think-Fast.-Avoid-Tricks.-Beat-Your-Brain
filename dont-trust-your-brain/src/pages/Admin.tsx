import { useCallback, useEffect, useState } from 'react';
import { CheckCheck, ChevronDown, ChevronUp, Plus, RotateCcw, Search, Square, Wand2 } from 'lucide-react';
import { BulkGenerate } from '../components/BulkGenerate';
import { ExamGenerate } from '../components/ExamGenerate';
import { ExamSelect } from '../components/ExamSelect';
import { Header } from '../components/Header';
import { NumberField } from '../components/NumberField';
import { QuestionEditor } from '../components/QuestionEditor';
import { TimingSettings } from '../components/TimingSettings';
import { UserManagement } from '../components/UserManagement';
import { CATEGORY_LABELS, DIFFICULTY_LABELS, DIFFICULTY_ORDER } from '../game/config/gameConfig';
import type {
  AdminQuestion,
  AdminQuestionStats,
  AiConfig,
  Category,
  Difficulty,
  GameTiming,
  QuestionDraft,
  QuestionSource,
} from '../game/types/game.types';
import { findExam } from '../../shared/exams';
import { useGenerationRun, type GenerationRun } from '../hooks/useGenerationRun';
import { api } from '../services/apiClient';

interface AdminProps {
  currentUserId: string;
  onBack: () => void;
  onTimingSaved: (timing: GameTiming) => void;
}

type Tab = 'generate' | 'review' | 'all' | 'settings' | 'users';
const PAGE_SIZE = 20;

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : 'Something went wrong.';
}

// ---------------------------------------------------------------------------
// Generate tab
// ---------------------------------------------------------------------------

const MAX_PER_RUN = 1000;

function AiOffCard() {
  return (
    <section className="card">
      <h2>AI generation is off</h2>
      <p className="muted">
        Add a free Gemini API key to <code>server/.env</code> as <code>GEMINI_API_KEY=…</code> (get one at aistudio.google.com) and restart
        the server.
      </p>
    </section>
  );
}

/** Progress and outcome of the current run (shared by both generate forms). */
function RunStatus({ run }: { run: GenerationRun }) {
  if (!run.running && !run.message) return null;
  return (
    <section className="card" role="status">
      {run.running ? (
        <div className="bulk-progress">
          <progress value={run.created} max={run.total} aria-label="Drafts added" />
          <p>
            {run.label}
            <br />
            <span className="muted">
              {run.created} of {run.total} drafts added. Keep the Admin page open.
            </span>
          </p>
          <button type="button" className="btn btn--danger btn--block" disabled={run.stopping} onClick={run.stop}>
            <Square size={18} aria-hidden="true" /> {run.stopping ? 'Stopping after this batch…' : 'Stop'}
          </button>
        </div>
      ) : (
        <p>{run.message}</p>
      )}
      {run.rejected.length > 0 && (
        <details className="generate-result">
          <summary>{run.rejected.length} rejected by validation</summary>
          <ul>
            {run.rejected.map((r, i) => (
              <li key={i}>
                <strong>{r.text}</strong> — {r.reason}
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}

function GeneratePanel({ ai, run }: { ai: AiConfig; run: GenerationRun }) {
  const [category, setCategory] = useState<Category>(ai.categories[0] ?? 'knowledge');
  const [difficulty, setDifficulty] = useState<Difficulty | 'mixed'>('mixed');
  const [count, setCount] = useState(10);
  const [topic, setTopic] = useState('');
  const [model, setModel] = useState(ai.defaultModel);

  const generate = (): void => {
    const levels: Difficulty[] = difficulty === 'mixed' ? DIFFICULTY_ORDER : [difficulty];
    // Mixed: split evenly, the first levels take the remainder.
    const jobs = levels
      .map((level, i) => ({ category, difficulty: level, count: Math.floor(count / levels.length) + (i < count % levels.length ? 1 : 0) }))
      .filter((job) => job.count > 0);
    void run.start(jobs, { model, topic: topic.trim() || undefined });
  };

  return (
    <section className="card">
      <h2>Generate for one category</h2>
      <p className="muted">New questions are saved as drafts. Players only see them after you review and approve them. Questions the game creates by itself, when a player has run out, go live without review. Exam questions never do.</p>
      <div className="admin-form">
        <label className="field">
          <span>Category</span>
          <select value={category} onChange={(e) => setCategory(e.target.value as Category)}>
            {ai.categories.map((c) => (
              <option key={c} value={c}>
                {CATEGORY_LABELS[c]}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>Difficulty</span>
          <select value={difficulty} onChange={(e) => setDifficulty(e.target.value as Difficulty | 'mixed')}>
            <option value="mixed">All difficulties</option>
            {DIFFICULTY_ORDER.map((d) => (
              <option key={d} value={d}>
                {DIFFICULTY_LABELS[d]}
              </option>
            ))}
          </select>
        </label>
        <NumberField label={`How many (up to ${MAX_PER_RUN})`} value={count} min={1} max={MAX_PER_RUN} onChange={setCount} />
        <label className="field">
          <span>Gemini model</span>
          <select value={model} onChange={(e) => setModel(e.target.value)}>
            {ai.models.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
        </label>
        <label className="field admin-form__wide">
          <span>Topic or theme (optional)</span>
          <input type="text" maxLength={120} value={topic} onChange={(e) => setTopic(e.target.value)} placeholder="e.g. space, animals, cricket, Indian geography" />
        </label>
      </div>
      <p className="muted">Picture categories (Visual Observation, Optical Illusion) are drawn by the game and can't be generated.</p>
      <button type="button" className="btn btn--primary btn--block" onClick={generate} disabled={run.running}>
        <Wand2 size={20} aria-hidden="true" />
        {`Generate ${count} question${count === 1 ? '' : 's'}`}
      </button>
    </section>
  );
}

function GenerateTab({ ai, stats, onProgress }: { ai: AiConfig; stats: AdminQuestionStats; onProgress: () => void }) {
  const run = useGenerationRun(ai.maxPerRequest, onProgress);
  return (
    <>
      <RunStatus run={run} />
      <ExamGenerate ai={ai} stats={stats} run={run} />
      <BulkGenerate ai={ai} stats={stats} run={run} />
      <GeneratePanel ai={ai} run={run} />
    </>
  );
}

// ---------------------------------------------------------------------------
// Question list (review + all)
// ---------------------------------------------------------------------------

function QuestionRow({ question, onChanged }: { question: AdminQuestion; onChanged: () => void }) {
  const [open, setOpen] = useState(question.reviewStatus === 'pending');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [current, setCurrent] = useState(question);

  const act = async (action: () => Promise<unknown>, refreshList = false): Promise<void> => {
    setBusy(true);
    setError(null);
    try {
      const result = await action();
      if (result && typeof result === 'object' && 'id' in result) setCurrent(result as AdminQuestion);
      if (refreshList) onChanged();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  const save = (draft: QuestionDraft) => act(() => api.admin.update(current.id, draft));
  const approve = (draft: QuestionDraft) =>
    act(async () => {
      await api.admin.update(current.id, draft);
      return api.admin.approve(current.id);
    }, true);
  const remove = () => {
    if (window.confirm('Delete this question permanently?')) void act(() => api.admin.remove(current.id), true);
  };

  const status = current.reviewStatus === 'pending' ? 'Pending review' : current.isActive ? 'Active' : 'Inactive';

  return (
    <li className={`admin-question admin-question--${current.reviewStatus === 'pending' ? 'pending' : current.isActive ? 'active' : 'inactive'}`}>
      <div className="admin-question__summary">
        <button type="button" className="admin-question__toggle" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
          {open ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
          <span className="admin-question__text">{current.text}</span>
        </button>
        <div className="admin-question__meta">
          <span className="chip">{findExam(current.examId)?.name ?? CATEGORY_LABELS[current.category]}</span>
          {current.section && <span className="chip">{current.section}</span>}
          <span className={`chip chip--${current.difficulty}`}>{DIFFICULTY_LABELS[current.difficulty]}</span>
          <span className="chip chip--source">{current.source === 'ai' ? `AI · ${current.aiModel ?? ''}` : current.source}</span>
          <span className="admin-question__status">{status}</span>
          {current.timesPlayed > 0 && (
            <span className="muted">
              {current.timesPlayed} plays · {current.correctRate}% correct
            </span>
          )}
          {current.reviewStatus === 'approved' && (
            <button
              type="button"
              role="switch"
              aria-checked={current.isActive}
              aria-label={current.isActive ? 'Deactivate question' : 'Activate question'}
              className={`switch switch--small ${current.isActive ? 'switch--on' : ''}`}
              disabled={busy}
              onClick={() => void act(() => api.admin.setActive(current.id, !current.isActive))}
            >
              <span className="switch__thumb" />
            </button>
          )}
        </div>
      </div>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      {open && (
        <QuestionEditor
          key={current.updatedAt}
          question={current}
          saving={busy}
          onSave={save}
          onApprove={current.reviewStatus === 'pending' ? approve : undefined}
          onDelete={current.timesPlayed === 0 ? remove : undefined}
        />
      )}
    </li>
  );
}

function QuestionList({ mode, refreshKey, onChanged }: { mode: 'review' | 'all'; refreshKey: number; onChanged: () => void }) {
  const [items, setItems] = useState<AdminQuestion[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState(mode === 'review' ? 'pending' : 'all');
  const [category, setCategory] = useState<Category | ''>('');
  const [examId, setExamId] = useState('');
  const [source, setSource] = useState<QuestionSource | ''>('');
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [offset, setOffset] = useState(0);
  const [approving, setApproving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(
    async (append: boolean, from: number) => {
      setLoading(true);
      setError(null);
      try {
        const page = await api.admin.list({ status, category, examId, source, search: query, limit: PAGE_SIZE, offset: from });
        setItems((prev) => (append ? [...prev, ...page.items] : page.items));
        setTotal(page.total);
      } catch (err) {
        setError(errorText(err));
      } finally {
        setLoading(false);
      }
    },
    [status, category, examId, source, query],
  );

  useEffect(() => {
    setOffset(0);
    void load(false, 0);
  }, [load, refreshKey]);

  /** Name of the chosen exam or category, for the approve button. */
  const filterName = findExam(examId)?.name ?? (category ? CATEGORY_LABELS[category] : '');
  const pickCategory = (value: string): void => {
    setCategory(value as Category | '');
    setExamId('');
  };

  const approveAll = async (): Promise<void> => {
    const what = `${total} ${filterName ? `${filterName} ` : ''}draft${total === 1 ? '' : 's'}`;
    if (!window.confirm(`Approve ${what}? Players can get these questions straight away. Edits you haven't saved are lost.`)) return;
    setApproving(true);
    setNotice(null);
    setError(null);
    try {
      const { approved } = await api.admin.approveAll(category || undefined, examId || undefined);
      setNotice(`${approved} question${approved === 1 ? '' : 's'} approved and live.`);
      onChanged();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setApproving(false);
    }
  };

  return (
    <section className="card">
      {mode === 'all' && (
        <div className="admin-filters">
          <form
            className="admin-search"
            onSubmit={(e) => {
              e.preventDefault();
              setQuery(search.trim());
            }}
          >
            <Search size={16} aria-hidden="true" />
            <input type="search" placeholder="Search text or id" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Search questions" />
          </form>
          <select value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Status">
            <option value="all">All statuses</option>
            <option value="active">Active</option>
            <option value="inactive">Inactive</option>
            <option value="pending">Pending review</option>
          </select>
          <select value={category} onChange={(e) => pickCategory(e.target.value)} aria-label="Category">
            <option value="">All categories</option>
            {(Object.keys(CATEGORY_LABELS) as Category[]).map((c) => (
              <option key={c} value={c}>
                {CATEGORY_LABELS[c]}
              </option>
            ))}
          </select>
          {category === 'exam' && <ExamSelect value={examId} allLabel="All exams and subjects" onChange={setExamId} />}
          <select value={source} onChange={(e) => setSource(e.target.value as QuestionSource | '')} aria-label="Source">
            <option value="">All sources</option>
            <option value="seed">Built-in</option>
            <option value="ai">AI generated</option>
            <option value="manual">Manual</option>
          </select>
        </div>
      )}

      {mode === 'review' && (
        <div className="admin-filters">
          <select value={category} onChange={(e) => pickCategory(e.target.value)} aria-label="Category">
            <option value="">All categories</option>
            {(Object.keys(CATEGORY_LABELS) as Category[]).map((c) => (
              <option key={c} value={c}>
                {CATEGORY_LABELS[c]}
              </option>
            ))}
          </select>
          {category === 'exam' && <ExamSelect value={examId} allLabel="All exams and subjects" onChange={setExamId} />}
        </div>
      )}

      <p className="muted admin-count">
        {total} question{total === 1 ? '' : 's'}
        {mode === 'review' ? ' waiting for review' : ''}
      </p>
      {mode === 'review' && total > 0 && !error && (
        <button type="button" className="btn btn--secondary btn--block approve-all" disabled={approving || loading} onClick={() => void approveAll()}>
          <CheckCheck size={20} aria-hidden="true" />
          {approving ? 'Approving…' : `Approve all ${total}${filterName ? ` in ${filterName}` : ''}`}
        </button>
      )}
      {notice && (
        <p className="success-text approve-all" role="status">
          {notice}
        </p>
      )}

      {error ? (
        <div className="empty-state empty-state--error" role="alert">
          <p>{error}</p>
          <button type="button" className="btn btn--secondary" onClick={() => void load(false, 0)}>
            <RotateCcw size={18} aria-hidden="true" /> Retry
          </button>
        </div>
      ) : items.length === 0 && !loading ? (
        <p className="empty-state">{mode === 'review' ? 'Nothing to review here. Generate some questions with Gemini!' : 'No questions match these filters.'}</p>
      ) : (
        <ul className="admin-list">
          {items.map((item) => (
            <QuestionRow key={`${item.id}-${item.updatedAt}`} question={item} onChanged={onChanged} />
          ))}
        </ul>
      )}

      {loading && (
        <div className="loading-inline" role="status">
          <span className="spinner" aria-hidden="true" /> Loading…
        </div>
      )}
      {!loading && items.length < total && (
        <button
          type="button"
          className="btn btn--ghost btn--block"
          onClick={() => {
            const next = offset + PAGE_SIZE;
            setOffset(next);
            void load(true, next);
          }}
        >
          Load more
        </button>
      )}
    </section>
  );
}

// ---------------------------------------------------------------------------
// Page
// ---------------------------------------------------------------------------

/** Admin console: generate questions with Gemini, review drafts, manage the question bank and users. */
export function Admin({ currentUserId, onBack, onTimingSaved }: AdminProps) {
  const [tab, setTab] = useState<Tab>('generate');
  const [ai, setAi] = useState<AiConfig | null>(null);
  const [stats, setStats] = useState<AdminQuestionStats | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  const refreshStats = useCallback(() => {
    api.admin.stats().then(setStats).catch(() => undefined);
  }, []);

  const refresh = useCallback(() => {
    setRefreshKey((k) => k + 1);
    refreshStats();
  }, [refreshStats]);

  useEffect(() => {
    Promise.all([api.admin.aiConfig(), api.admin.stats()])
      .then(([config, s]) => {
        setAi(config);
        setStats(s);
      })
      .catch((err: unknown) => setError(errorText(err)));
  }, []);

  if (error) {
    return (
      <main className="page info-page">
        <Header title="Admin" onBack={onBack} />
        <div className="empty-state empty-state--error" role="alert">
          <p>{error}</p>
        </div>
      </main>
    );
  }

  return (
    <main className="page info-page admin-page">
      <Header title="Admin" subtitle="Questions, users & settings" onBack={onBack} />

      {stats && (
        <section className="stats-grid" aria-label="Question bank">
          <div className="stat-tile">
            <span className="stat-tile__value">{stats.active}</span>
            <span className="stat-tile__label">Active</span>
          </div>
          <div className="stat-tile">
            <span className="stat-tile__value">{stats.pending}</span>
            <span className="stat-tile__label">To review</span>
          </div>
          <div className="stat-tile">
            <span className="stat-tile__value">{stats.bySource.ai}</span>
            <span className="stat-tile__label">AI made</span>
          </div>
        </section>
      )}

      <div className="segmented segmented--five" role="tablist" aria-label="Admin sections">
        <button type="button" role="tab" aria-selected={tab === 'generate'} className={`segmented__option ${tab === 'generate' ? 'is-active' : ''}`} onClick={() => setTab('generate')}>
          Generate
        </button>
        <button type="button" role="tab" aria-selected={tab === 'review'} className={`segmented__option ${tab === 'review' ? 'is-active' : ''}`} onClick={() => setTab('review')}>
          Review{stats && stats.pending > 0 ? ` (${stats.pending})` : ''}
        </button>
        <button type="button" role="tab" aria-selected={tab === 'all'} className={`segmented__option ${tab === 'all' ? 'is-active' : ''}`} onClick={() => setTab('all')}>
          All questions
        </button>
        <button type="button" role="tab" aria-selected={tab === 'settings'} className={`segmented__option ${tab === 'settings' ? 'is-active' : ''}`} onClick={() => setTab('settings')}>
          Settings
        </button>
        <button type="button" role="tab" aria-selected={tab === 'users'} className={`segmented__option ${tab === 'users' ? 'is-active' : ''}`} onClick={() => setTab('users')}>
          Users
        </button>
      </div>

      {/* Stays mounted, so a bulk run keeps going while you review drafts. */}
      {ai?.enabled && stats && (
        <div className="admin-generate" hidden={tab !== 'generate'}>
          <GenerateTab ai={ai} stats={stats} onProgress={refreshStats} />
        </div>
      )}

      {tab === 'generate' &&
        !(ai?.enabled && stats) &&
        (ai && !ai.enabled ? (
          <AiOffCard />
        ) : (
          <div className="loading-inline" role="status">
            <span className="spinner" aria-hidden="true" /> Loading…
          </div>
        ))}

      {tab === 'review' && <QuestionList mode="review" refreshKey={refreshKey} onChanged={refresh} />}

      {tab === 'settings' && <TimingSettings onSaved={onTimingSaved} />}

      {tab === 'users' && <UserManagement currentUserId={currentUserId} />}

      {tab === 'all' && (
        <>
          {creating ? (
            <section className="card">
              <h2>New question</h2>
              {createError && (
                <p className="form-error" role="alert">
                  {createError}
                </p>
              )}
              <QuestionEditor
                saveLabel="Create & publish"
                onCancel={() => setCreating(false)}
                onSave={async (draft) => {
                  setCreateError(null);
                  try {
                    await api.admin.create(draft);
                    setCreating(false);
                    refresh();
                  } catch (err) {
                    setCreateError(errorText(err));
                  }
                }}
              />
            </section>
          ) : (
            <button type="button" className="btn btn--secondary" onClick={() => setCreating(true)}>
              <Plus size={18} aria-hidden="true" /> Add a question manually
            </button>
          )}
          <QuestionList mode="all" refreshKey={refreshKey} onChanged={refresh} />
        </>
      )}
    </main>
  );
}
