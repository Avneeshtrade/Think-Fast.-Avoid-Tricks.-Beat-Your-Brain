import { withTransaction, type Db, type DbClient, type Queryable } from '../db/pool';
import { badRequest, conflict, forbidden, notFound } from '../errors';
import type { AdminUser, AdminUserList, BlockedLogin, UserRole } from '../shared/types';
import { normalizeEmail } from './userService';

interface AdminUserRow {
  id: string;
  email: string;
  display_name: string;
  avatar_url: string | null;
  role: UserRole;
  blocked_at: Date | null;
  created_at: Date;
  last_login_at: Date | null;
  games_played: number;
  highest_score: number;
}

const SELECT_USER = `
  SELECT u.id, u.email, u.display_name, u.avatar_url, u.role, u.blocked_at, u.created_at, u.last_login_at,
         COALESCE(s.games_played, 0) AS games_played, COALESCE(s.highest_score, 0) AS highest_score
  FROM users u LEFT JOIN user_stats s ON s.user_id = u.id`;

function fromRow(row: AdminUserRow): AdminUser {
  return {
    id: row.id,
    email: row.email,
    displayName: row.display_name,
    avatarUrl: row.avatar_url,
    role: row.role,
    isBlocked: row.blocked_at !== null,
    createdAt: row.created_at.toISOString(),
    lastLoginAt: row.last_login_at?.toISOString() ?? null,
    gamesPlayed: row.games_played,
    bestScore: row.highest_score,
  };
}

export interface UserFilters {
  status?: 'all' | 'active' | 'blocked';
  search?: string;
  limit: number;
  offset: number;
}

/** Refuses a new account when an admin deleted and blocked the previous one with this email or Google account. */
export async function assertLoginAllowed(db: Queryable, email: string, googleSub: string | null = null): Promise<void> {
  const { rowCount } = await db.query('SELECT 1 FROM blocked_logins WHERE lower(email) = $1 OR google_sub = $2 LIMIT 1', [
    normalizeEmail(email),
    googleSub,
  ]);
  if (rowCount) throw forbidden('This account has been blocked by an administrator.');
}

/** Account management for the Admin page. */
export class AdminUserService {
  private readonly db: Db;

  constructor(db: Db) {
    this.db = db;
  }

  async list(filters: UserFilters): Promise<AdminUserList> {
    const where: string[] = [];
    const params: unknown[] = [];
    if (filters.status === 'active') where.push('u.blocked_at IS NULL');
    if (filters.status === 'blocked') where.push('u.blocked_at IS NOT NULL');
    if (filters.search?.trim()) {
      params.push(`%${filters.search.trim().replace(/[\\%_]/g, '\\$&')}%`);
      where.push('(u.email ILIKE $1 OR u.display_name ILIKE $1)');
    }
    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const total = await this.db.query<{ count: string }>(`SELECT count(*) FROM users u ${whereSql}`, params);
    const { rows } = await this.db.query<AdminUserRow>(
      `${SELECT_USER} ${whereSql} ORDER BY u.created_at DESC, u.id LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, filters.limit, filters.offset],
    );
    return { items: rows.map(fromRow), total: Number(total.rows[0].count) };
  }

  /** Blocks or unblocks an account. Blocking also ends every session it has. */
  async setBlocked(id: string, blocked: boolean, adminId: string): Promise<AdminUser> {
    return withTransaction(this.db, async (client) => {
      await this.lockManageable(client, id, adminId);
      if (blocked) {
        await client.query('UPDATE users SET blocked_at = COALESCE(blocked_at, now()), updated_at = now() WHERE id = $1', [id]);
        await client.query('UPDATE refresh_tokens SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL', [id]);
      } else {
        await client.query('UPDATE users SET blocked_at = NULL, updated_at = now() WHERE id = $1', [id]);
      }
      const { rows } = await client.query<AdminUserRow>(`${SELECT_USER} WHERE u.id = $1`, [id]);
      return fromRow(rows[0]);
    });
  }

  /**
   * Permanently deletes an account with its games, scores and sessions (ON DELETE CASCADE).
   * With `blockLogin`, the email and Google account cannot be used to register again.
   */
  async remove(id: string, blockLogin: boolean, adminId: string): Promise<void> {
    await withTransaction(this.db, async (client) => {
      const user = await this.lockManageable(client, id, adminId);
      if (blockLogin) {
        await client.query(
          `INSERT INTO blocked_logins (email, google_sub) VALUES ($1, $2)
           ON CONFLICT (lower(email)) DO UPDATE SET google_sub = COALESCE(EXCLUDED.google_sub, blocked_logins.google_sub)`,
          [normalizeEmail(user.email), user.google_sub],
        );
      }
      await client.query('DELETE FROM users WHERE id = $1', [id]);
    });
  }

  async blockedLogins(): Promise<BlockedLogin[]> {
    const { rows } = await this.db.query<{ id: string; email: string; created_at: Date }>(
      'SELECT id, email, created_at FROM blocked_logins ORDER BY created_at DESC',
    );
    return rows.map((row) => ({ id: row.id, email: row.email, blockedAt: row.created_at.toISOString() }));
  }

  /** Lets the owner of a deleted account register again. */
  async allowLogin(id: string): Promise<void> {
    const { rowCount } = await this.db.query('DELETE FROM blocked_logins WHERE id = $1', [id]);
    if (!rowCount) throw notFound('This email is not on the blocked list.');
  }

  /** Locks the account and refuses changes to yourself or to other admins, so nobody can be locked out of the Admin page. */
  private async lockManageable(client: DbClient, id: string, adminId: string): Promise<{ email: string; google_sub: string | null }> {
    if (id === adminId) throw badRequest('You cannot block or delete your own account.');
    const { rows } = await client.query<{ email: string; google_sub: string | null; role: UserRole }>(
      'SELECT email, google_sub, role FROM users WHERE id = $1 FOR UPDATE',
      [id],
    );
    if (!rows[0]) throw notFound('User not found.');
    if (rows[0].role === 'admin') throw conflict('This user is an admin. Remove the admin role first.');
    return rows[0];
  }
}
