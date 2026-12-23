import { useCallback, useEffect, useState } from 'react';
import { Ban, RotateCcw, Search, Trash2, Undo2 } from 'lucide-react';
import type { AdminUser, BlockedLogin } from '../game/types/game.types';
import { api } from '../services/apiClient';
import { formatNumber } from '../utils/helpers';
import { Modal } from './Modal';

const PAGE_SIZE = 20;
type Status = 'all' | 'active' | 'blocked';

const errorText = (error: unknown): string => (error instanceof Error ? error.message : 'Something went wrong.');
const formatDate = (iso: string): string => new Date(iso).toLocaleDateString(undefined, { dateStyle: 'medium' });

/** Admin tool: find, block, unblock and delete player accounts. */
export function UserManagement({ currentUserId }: { currentUserId: string }) {
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [total, setTotal] = useState(0);
  const [blockedLogins, setBlockedLogins] = useState<BlockedLogin[]>([]);
  const [status, setStatus] = useState<Status>('all');
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<AdminUser | null>(null);
  const [blockLogin, setBlockLogin] = useState(true);

  const load = useCallback(
    async (offset: number) => {
      setLoading(true);
      setError(null);
      try {
        const [page, blocked] = await Promise.all([
          api.admin.users({ status, search: query, limit: PAGE_SIZE, offset }),
          api.admin.blockedLogins(),
        ]);
        setUsers((prev) => (offset > 0 ? [...prev, ...page.items] : page.items));
        setTotal(page.total);
        setBlockedLogins(blocked);
      } catch (err) {
        setError(errorText(err));
      } finally {
        setLoading(false);
      }
    },
    [status, query],
  );

  useEffect(() => {
    void load(0);
  }, [load]);

  /** Runs a change, then reloads the list so filters and totals stay right. */
  const act = async (action: () => Promise<unknown>, done: string): Promise<void> => {
    setBusy(true);
    setNotice(null);
    setError(null);
    try {
      await action();
      await load(0);
      setNotice(done);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  const toggleBlock = (user: AdminUser): void => {
    if (!user.isBlocked && !window.confirm(`Block ${user.email}? They are signed out at once and cannot log in until you unblock them.`)) return;
    void act(
      () => api.admin.setUserBlocked(user.id, !user.isBlocked),
      user.isBlocked ? `${user.email} can log in again.` : `${user.email} is blocked.`,
    );
  };

  const confirmDelete = (): void => {
    if (!deleting) return;
    const { id, email } = deleting;
    setDeleting(null);
    void act(() => api.admin.deleteUser(id, blockLogin), `${email} was deleted${blockLogin ? ' and cannot register again' : ''}.`);
  };

  return (
    <>
      <section className="card">
        <h2>Users</h2>
        <div className="admin-filters admin-filters--users">
          <form
            className="admin-search"
            onSubmit={(e) => {
              e.preventDefault();
              setQuery(search.trim());
            }}
          >
            <Search size={16} aria-hidden="true" />
            <input type="search" placeholder="Search name or email" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Search users" />
          </form>
          <select value={status} onChange={(e) => setStatus(e.target.value as Status)} aria-label="Status">
            <option value="all">All users</option>
            <option value="active">Active</option>
            <option value="blocked">Blocked</option>
          </select>
        </div>

        <p className="muted admin-count">
          {total} user{total === 1 ? '' : 's'}
        </p>
        {notice && (
          <p className="success-text admin-user__email" role="status">
            {notice}
          </p>
        )}
        {error && (
          <div className="empty-state empty-state--error" role="alert">
            <p>{error}</p>
            <button type="button" className="btn btn--secondary" onClick={() => void load(0)}>
              <RotateCcw size={18} aria-hidden="true" /> Reload
            </button>
          </div>
        )}

        {users.length === 0 && !loading && !error ? (
          <p className="empty-state">No users match.</p>
        ) : (
          <ul className="admin-list">
            {users.map((user) => (
              <li key={user.id} className={`admin-question admin-question--${user.isBlocked ? 'inactive' : 'active'}`}>
                <div className="admin-user__name">
                  <strong>{user.displayName}</strong>
                  {user.role === 'admin' && <span className="chip">Admin</span>}
                  {user.isBlocked && <span className="chip chip--hard">Blocked</span>}
                </div>
                <p className="admin-user__email">{user.email}</p>
                <p className="muted">
                  Joined {formatDate(user.createdAt)} · {formatNumber(user.gamesPlayed)} games · best {formatNumber(user.bestScore)}
                  {user.lastLoginAt && ` · last login ${formatDate(user.lastLoginAt)}`}
                </p>
                {user.id === currentUserId ? (
                  <p className="muted">This is you.</p>
                ) : user.role === 'admin' ? null : (
                  <div className="admin-user__actions">
                    <button type="button" className="btn btn--ghost btn--small" disabled={busy} onClick={() => toggleBlock(user)}>
                      {user.isBlocked ? <Undo2 size={16} aria-hidden="true" /> : <Ban size={16} aria-hidden="true" />}
                      {user.isBlocked ? 'Unblock' : 'Block'}
                    </button>
                    <button
                      type="button"
                      className="btn btn--danger btn--small"
                      disabled={busy}
                      onClick={() => {
                        setBlockLogin(true);
                        setDeleting(user);
                      }}
                    >
                      <Trash2 size={16} aria-hidden="true" /> Delete
                    </button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}

        {loading && (
          <div className="loading-inline" role="status">
            <span className="spinner" aria-hidden="true" /> Loading…
          </div>
        )}
        {!loading && !error && users.length < total && (
          <button type="button" className="btn btn--ghost btn--block" onClick={() => void load(users.length)}>
            Load more
          </button>
        )}
      </section>

      {blockedLogins.length > 0 && (
        <section className="card">
          <h2>Deleted and blocked</h2>
          <p className="muted">These accounts are gone and the emails cannot be used to register again.</p>
          <ul className="admin-list">
            {blockedLogins.map((login) => (
              <li key={login.id} className="admin-question admin-question--inactive">
                <p className="admin-user__email">{login.email}</p>
                <p className="muted">Blocked {formatDate(login.blockedAt)}</p>
                <div className="admin-user__actions">
                  <button
                    type="button"
                    className="btn btn--ghost btn--small"
                    disabled={busy}
                    onClick={() => void act(() => api.admin.allowLogin(login.id), `${login.email} can register again.`)}
                  >
                    <Undo2 size={16} aria-hidden="true" /> Allow again
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      <Modal
        open={deleting !== null}
        title="Delete this user?"
        onClose={() => setDeleting(null)}
        actions={
          <>
            <button type="button" className="btn btn--danger" onClick={confirmDelete}>
              <Trash2 size={18} aria-hidden="true" /> Delete user
            </button>
            <button type="button" className="btn btn--secondary" onClick={() => setDeleting(null)}>
              Cancel
            </button>
          </>
        }
      >
        <p className="admin-user__email">
          <strong>{deleting?.displayName}</strong> ({deleting?.email})
        </p>
        <p>The account, games, scores and achievements are erased for good. This cannot be undone.</p>
        <label className="admin-user__check">
          <input type="checkbox" checked={blockLogin} onChange={(e) => setBlockLogin(e.target.checked)} />
          <span>Also stop this email from registering again</span>
        </label>
      </Modal>
    </>
  );
}
