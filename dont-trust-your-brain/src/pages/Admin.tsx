import { useCallback, useEffect, useState } from 'react';
import { ChevronDown, ChevronUp, Plus, RotateCcw, Search, Sparkles, Wand2 } from 'lucide-react';
import { Header } from '../components/Header';
import { QuestionEditor } from '../components/QuestionEditor';
import { CATEGORY_LABELS, DIFFICULTY_LABELS } from '../game/config/gameConfig';
import type {
  AdminQuestion,
  AdminQuestionStats,
  AiConfig,
  Category,
  Difficulty,
  GenerateQuestionsResponse,
  QuestionDraft,
  QuestionSource,
} from '../game/types/game.types';
import { api } from '../services/apiClient';

interface AdminProps {
  onBack: () => void;
}

type Tab = 'generate' | 'review' | 'all';
const PAGE_SIZE = 20;

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : 'Something went wrong.';
}

// ---------------------------------------------------------------------------
// Generate tab
// ---------------------------------------------------------------------------

function GeneratePanel({ ai, onGenerated }: { ai: AiConfig; onGenerated: () => void }) {
  const [category, setCategory] = useState<Category>(ai.categories[0] ?? 'knowledge');
  const [difficulty, setDifficulty] = useState<Difficulty>('medium');
  const [count, setCount] = useState(5);
  const [topic, setTopic] = useState('');
  const [model, setModel] = useState(ai.defaultModel);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<GenerateQuestionsResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (!ai.enabled) {
    return (
      <section className="card">
        <h2>AI generation is off</h2>
        <p className="muted">
          Add a free Gemini API key to <code>server/.env</code> as <code>GEMINI_API_KEY=…</code> (get one at aistudio.google.com) and
          restart the server.
        </p>
      </section>
    );
  }

  const generate = async (): Promise<void> => {
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      const response = await api.admin.generate({ category, difficulty, count, topic: topic.trim() || undefined, model });
      setResult(response);
      onGenerated();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="card">
      <h2>Generate questions with Gemini</h2>
      <p className="muted">New questions are saved as drafts. Players only see them after you review and approve them.</p>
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
          <select value={difficulty} onChange={(e) => setDifficulty(e.target.value as Difficulty)}>
            {(Object.keys(DIFFICULTY_LABELS) as Difficulty[]).map((d) => (
              <option key={d} value={d}>
                {DIFFICULTY_LABELS[d]}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>How many (1–{ai.maxPerRequest})</span>
          <input type="number" min={1} max={ai.maxPerRequest} value={count} onChange={(e) => setCount(Math.min(ai.maxPerRequest, Math.max(1, Number(e.target.value) || 1)))} />
        </label>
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
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      <button type="button" className="btn btn--primary btn--block" onClick={() => void generate()} disabled={busy}>
        {busy ? <span className="spinner spinner--small" aria-hidden="true" /> : <Wand2 size={20} aria-hidden="true" />}
        {busy ? 'Gemini is thinking…' : `Generate ${count} question${count === 1 ? '' : 's'}`}
      </button>

      {result && (
        <div className="generate-result" role="status">
          <p>
            <Sparkles size={16} aria-hidden="true" /> <strong>{result.created.length}</strong> draft{result.created.length === 1 ? '' : 's'} added
            for review using {result.model}.
          </p>
          {result.rejected.length > 0 && (
            <details>
              <summary>{result.rejected.length} rejected by validation</summary>
              <ul>
                {result.rejected.map((r, i) => (
                  <li key={i}>
                    <strong>{r.text}</strong> — {r.reason}
                  </li>
                ))}
              </ul>
            </details>
          )}
        </div>
      )}
    </section>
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
          <span className="chip">{CATEGORY_LABELS[current.category]}</span>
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
  const [source, setSource] = useState<QuestionSource | ''>('');
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [offset, setOffset] = useState(0);

  const load = useCallback(
    async (append: boolean, from: number) => {
      setLoading(true);
      setError(null);
      try {
        const page = await api.admin.list({ status, category, source, search: query, limit: PAGE_SIZE, offset: from });
        setItems((prev) => (append ? [...prev, ...page.items] : page.items));
        setTotal(page.total);
      } catch (err) {
        setError(errorText(err));
      } finally {
        setLoading(false);
      }
    },
    [status, category, source, query],
  );

  useEffect(() => {
    setOffset(0);
    void load(false, 0);
  }, [load, refreshKey]);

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
          <select value={category} onChange={(e) => setCategory(e.target.value as Category | '')} aria-label="Category">
            <option value="">All categories</option>
            {(Object.keys(CATEGORY_LABELS) as Category[]).map((c) => (
              <option key={c} value={c}>
                {CATEGORY_LABELS[c]}
              </option>
            ))}
          </select>
          <select value={source} onChange={(e) => setSource(e.target.value as QuestionSource | '')} aria-label="Source">
            <option value="">All sources</option>
            <option value="seed">Built-in</option>
            <option value="ai">AI generated</option>
            <option value="manual">Manual</option>
          </select>
        </div>
      )}

      <p className="muted admin-count">
        {total} question{total === 1 ? '' : 's'}
        {mode === 'review' ? ' waiting for review' : ''}
      </p>

      {error ? (
        <div className="empty-state empty-state--error" role="alert">
          <p>{error}</p>
          <button type="button" className="btn btn--secondary" onClick={() => void load(false, 0)}>
            <RotateCcw size={18} aria-hidden="true" /> Retry
          </button>
        </div>
      ) : items.length === 0 && !loading ? (
        <p className="empty-state">{mode === 'review' ? 'Nothing to review. Generate some questions with Gemini!' : 'No questions match these filters.'}</p>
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

/** Admin console: generate questions with Gemini, review drafts, manage the question bank. */
export function Admin({ onBack }: AdminProps) {
  const [tab, setTab] = useState<Tab>('generate');
  const [ai, setAi] = useState<AiConfig | null>(null);
  const [stats, setStats] = useState<AdminQuestionStats | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  const refresh = useCallback(() => {
    setRefreshKey((k) => k + 1);
    api.admin.stats().then(setStats).catch(() => undefined);
  }, []);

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
      <Header title="Admin" subtitle="Question bank & AI generation" onBack={onBack} />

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

      <div className="segmented segmented--three" role="tablist" aria-label="Admin sections">
        <button type="button" role="tab" aria-selected={tab === 'generate'} className={`segmented__option ${tab === 'generate' ? 'is-active' : ''}`} onClick={() => setTab('generate')}>
          Generate
        </button>
        <button type="button" role="tab" aria-selected={tab === 'review'} className={`segmented__option ${tab === 'review' ? 'is-active' : ''}`} onClick={() => setTab('review')}>
          Review{stats && stats.pending > 0 ? ` (${stats.pending})` : ''}
        </button>
        <button type="button" role="tab" aria-selected={tab === 'all'} className={`segmented__option ${tab === 'all' ? 'is-active' : ''}`} onClick={() => setTab('all')}>
          All questions
        </button>
      </div>

      {tab === 'generate' &&
        (ai ? (
          <GeneratePanel
            ai={ai}
            onGenerated={() => {
              refresh();
            }}
          />
        ) : (
          <div className="loading-inline" role="status">
            <span className="spinner" aria-hidden="true" /> Loading…
          </div>
        ))}

      {tab === 'review' && <QuestionList mode="review" refreshKey={refreshKey} onChanged={refresh} />}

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
