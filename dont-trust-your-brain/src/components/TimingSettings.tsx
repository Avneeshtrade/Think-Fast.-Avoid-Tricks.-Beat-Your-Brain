import { useEffect, useState } from 'react';
import { Save } from 'lucide-react';
import { TIMING_LIMITS } from '../game/config/gameConfig';
import type { GameTiming } from '../game/types/game.types';
import { api } from '../services/apiClient';
import { NumberField } from './NumberField';

/** Admin tool: change the round timing while the game is live. */
export function TimingSettings({ onSaved }: { onSaved: (timing: GameTiming) => void }) {
  const [timing, setTiming] = useState<GameTiming | null>(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    api.admin
      .timing()
      .then((current) => {
        if (!cancelled) setTiming(current);
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Could not load the settings.');
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const change = (patch: Partial<GameTiming>): void => {
    setSaved(false);
    setTiming((current) => (current ? { ...current, ...patch } : current));
  };

  const save = async (): Promise<void> => {
    if (!timing) return;
    setSaving(true);
    setSaved(false);
    setError(null);
    try {
      const next = await api.admin.saveTiming(timing);
      setTiming(next);
      setSaved(true);
      onSaved(next);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save the settings.');
    } finally {
      setSaving(false);
    }
  };

  const { questionSeconds: q, memorizeSeconds: m } = TIMING_LIMITS;

  return (
    <section className="card">
      <h2>Question timing</h2>
      <p className="muted">Applies to every new game, including the Daily Challenge, as soon as you save. Games in progress keep their timing.</p>
      {timing && (
        <>
          <div className="admin-form">
            <NumberField
              label={`Seconds to answer (${q.min}–${q.max})`}
              value={timing.questionSeconds}
              min={q.min}
              max={q.max}
              disabled={saving}
              onChange={(questionSeconds) => change({ questionSeconds })}
            />
            <NumberField
              label={`Seconds to memorize (${m.min}–${m.max})`}
              value={timing.memorizeSeconds}
              min={m.min}
              max={m.max}
              disabled={saving}
              onChange={(memorizeSeconds) => change({ memorizeSeconds })}
            />
          </div>
          <p className="muted">Memorize time is how long the content of a memory question is shown before the question appears.</p>
          <button type="button" className="btn btn--primary btn--block" disabled={saving} onClick={() => void save()}>
            <Save size={20} aria-hidden="true" /> {saving ? 'Saving…' : 'Save timing'}
          </button>
        </>
      )}
      {!timing && !error && (
        <div className="loading-inline" role="status">
          <span className="spinner" aria-hidden="true" /> Loading…
        </div>
      )}
      {saved && (
        <p className="success-text" role="status">
          Saved. New games use this timing.
        </p>
      )}
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}
