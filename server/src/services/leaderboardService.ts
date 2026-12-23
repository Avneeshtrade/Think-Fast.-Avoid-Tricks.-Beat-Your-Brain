import type { Db } from '../db/pool';
import type { LeaderboardEntry, LeaderboardResponse } from '../shared/types';

interface RankedRow {
  user_id: string;
  display_name: string;
  avatar_url: string | null;
  score: number;
  rank: string; // bigint from RANK()
}

function toEntry(row: RankedRow, meId: string | null): LeaderboardEntry {
  return {
    rank: Number(row.rank),
    userId: row.user_id,
    displayName: row.display_name,
    avatarUrl: row.avatar_url,
    score: row.score,
    isMe: row.user_id === meId,
  };
}

/** All-time leaderboard uses each player's best score; daily uses each player's best for that date. Blocked players are left out. */
export async function getLeaderboard(
  db: Db,
  scope: 'all' | 'daily',
  dateKey: string | null,
  limit: number,
  meId: string | null,
): Promise<LeaderboardResponse> {
  const ranked =
    scope === 'all'
      ? {
          sql: `SELECT s.user_id, u.display_name, u.avatar_url, s.highest_score AS score,
                       RANK() OVER (ORDER BY s.highest_score DESC) AS rank, s.updated_at AS tiebreak
                FROM user_stats s JOIN users u ON u.id = s.user_id
                WHERE s.highest_score > 0 AND u.blocked_at IS NULL`,
          params: [] as unknown[],
        }
      : {
          sql: `SELECT d.user_id, u.display_name, u.avatar_url, d.best_score AS score,
                       RANK() OVER (ORDER BY d.best_score DESC) AS rank, d.updated_at AS tiebreak
                FROM daily_challenges d JOIN users u ON u.id = d.user_id
                WHERE d.date_key = $1 AND d.completed AND u.blocked_at IS NULL`,
          params: [dateKey] as unknown[],
        };

  const limitParam = ranked.params.length + 1;
  const top = await db.query<RankedRow>(
    `WITH ranked AS (${ranked.sql}) SELECT * FROM ranked ORDER BY rank, tiebreak LIMIT $${limitParam}`,
    [...ranked.params, limit],
  );

  let me: LeaderboardEntry | null = null;
  if (meId) {
    const meParam = ranked.params.length + 1;
    const mine = await db.query<RankedRow>(`WITH ranked AS (${ranked.sql}) SELECT * FROM ranked WHERE user_id = $${meParam}`, [
      ...ranked.params,
      meId,
    ]);
    me = mine.rows[0] ? toEntry(mine.rows[0], meId) : null;
  }

  return { scope, dateKey: scope === 'daily' ? dateKey : null, entries: top.rows.map((row) => toEntry(row, meId)), me };
}
