import { useCallback, useEffect, useState } from 'react';
import { Crown, Medal, RotateCcw } from 'lucide-react';
import { Header } from '../components/Header';
import type { LeaderboardEntry, LeaderboardResponse } from '../game/types/game.types';
import { api } from '../services/apiClient';
import { formatNumber, toDateKey } from '../utils/helpers';

interface LeaderboardProps {
  onBack: () => void;
}

function Row({ entry }: { entry: LeaderboardEntry }) {
  const icon = entry.rank === 1 ? <Crown size={18} /> : entry.rank <= 3 ? <Medal size={18} /> : null;
  return (
    <li className={`leader-row ${entry.isMe ? 'leader-row--me' : ''} ${entry.rank <= 3 ? `leader-row--top${entry.rank}` : ''}`}>
      <span className="leader-row__rank">{icon ?? `#${entry.rank}`}</span>
      {entry.avatarUrl ? (
        <img className="leader-row__avatar" src={entry.avatarUrl} alt="" referrerPolicy="no-referrer" />
      ) : (
        <span className="leader-row__avatar leader-row__avatar--initial" aria-hidden="true">
          {entry.displayName.charAt(0).toUpperCase()}
        </span>
      )}
      <span className="leader-row__name">
        {entry.displayName}
        {entry.isMe && <small> (you)</small>}
      </span>
      <strong className="leader-row__score">{formatNumber(entry.score)}</strong>
    </li>
  );
}

/** Global and daily leaderboards, loaded from the backend. */
export function Leaderboard({ onBack }: LeaderboardProps) {
  const [scope, setScope] = useState<'all' | 'daily'>('all');
  const [data, setData] = useState<LeaderboardResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setData(await api.leaderboard(scope, scope === 'daily' ? toDateKey() : undefined));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load the leaderboard.');
    } finally {
      setLoading(false);
    }
  }, [scope]);

  useEffect(() => {
    void load();
  }, [load]);

  const meInTop = data?.entries.some((entry) => entry.isMe) ?? false;

  return (
    <main className="page info-page">
      <Header title="Leaderboard" subtitle="Top brains worldwide" onBack={onBack} />

      <div className="segmented" role="tablist" aria-label="Leaderboard">
        <button type="button" role="tab" aria-selected={scope === 'all'} className={`segmented__option ${scope === 'all' ? 'is-active' : ''}`} onClick={() => setScope('all')}>
          All-time
        </button>
        <button type="button" role="tab" aria-selected={scope === 'daily'} className={`segmented__option ${scope === 'daily' ? 'is-active' : ''}`} onClick={() => setScope('daily')}>
          Today&apos;s Daily
        </button>
      </div>

      <section className="card">
        {loading ? (
          <div className="loading-inline" role="status">
            <span className="spinner" aria-hidden="true" /> Loading…
          </div>
        ) : error ? (
          <div className="empty-state empty-state--error" role="alert">
            <p>{error}</p>
            <button type="button" className="btn btn--secondary" onClick={() => void load()}>
              <RotateCcw size={18} aria-hidden="true" /> Retry
            </button>
          </div>
        ) : data && data.entries.length > 0 ? (
          <>
            <ol className="leader-list">
              {data.entries.map((entry) => (
                <Row key={entry.userId} entry={entry} />
              ))}
            </ol>
            {data.me && !meInTop && (
              <>
                <div className="divider">
                  <span>your rank</span>
                </div>
                <ol className="leader-list">
                  <Row entry={data.me} />
                </ol>
              </>
            )}
          </>
        ) : (
          <p className="empty-state">
            {scope === 'daily' ? 'Nobody has finished today’s daily challenge yet. Be the first!' : 'No scores yet. Play a round to claim the top spot!'}
          </p>
        )}
      </section>
    </main>
  );
}
