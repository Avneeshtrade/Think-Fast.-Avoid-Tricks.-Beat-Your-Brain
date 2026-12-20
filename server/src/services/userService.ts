import type { Queryable } from '../db/pool';
import { conflict, notFound } from '../errors';
import { ACHIEVEMENT_IDS } from '../shared/types';
import type {
  AchievementId,
  DailyChallengeRecord,
  Difficulty,
  PlayerStats,
  Profile,
  PublicUser,
  Settings,
  UserRole,
  UnlockedAchievements,
} from '../shared/types';
import type { GoogleProfile } from '../auth/google';
import type { CrazyGamesProfile } from '../auth/crazygames';

export interface UserRow {
  id: string;
  /** NULL for CrazyGames accounts. */
  email: string | null;
  display_name: string;
  password_hash: string | null;
  google_sub: string | null;
  crazygames_user_id: string | null;
  avatar_url: string | null;
  role: UserRole;
  created_at: Date;
}

const USER_COLUMNS = 'id, email, display_name, password_hash, google_sub, crazygames_user_id, avatar_url, role, created_at';

export function toPublicUser(row: UserRow): PublicUser {
  return {
    id: row.id,
    role: row.role,
    email: row.email,
    displayName: row.display_name,
    avatarUrl: row.avatar_url,
    hasPassword: row.password_hash !== null,
    hasGoogle: row.google_sub !== null,
    hasCrazyGames: row.crazygames_user_id !== null,
    createdAt: row.created_at.toISOString(),
  };
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

/** Trims and clamps a display name to the 2–30 character rule. */
export function cleanDisplayName(name: string, fallbackEmail: string): string {
  const cleaned = name.replace(/\s+/g, ' ').trim().slice(0, 30);
  if (cleaned.length >= 2) return cleaned;
  return (fallbackEmail.split('@')[0] || 'Player').slice(0, 30).padEnd(2, '_');
}

export async function findUserById(db: Queryable, id: string): Promise<UserRow | null> {
  const { rows } = await db.query<UserRow>(`SELECT ${USER_COLUMNS} FROM users WHERE id = $1`, [id]);
  return rows[0] ?? null;
}

export async function findUserByEmail(db: Queryable, email: string): Promise<UserRow | null> {
  const { rows } = await db.query<UserRow>(`SELECT ${USER_COLUMNS} FROM users WHERE lower(email) = $1`, [normalizeEmail(email)]);
  return rows[0] ?? null;
}

async function createProfileRows(db: Queryable, userId: string): Promise<void> {
  await db.query('INSERT INTO user_settings (user_id) VALUES ($1) ON CONFLICT DO NOTHING', [userId]);
  await db.query('INSERT INTO user_stats (user_id) VALUES ($1) ON CONFLICT DO NOTHING', [userId]);
}

export async function createPasswordUser(db: Queryable, email: string, displayName: string, passwordHash: string): Promise<UserRow> {
  try {
    const { rows } = await db.query<UserRow>(
      `INSERT INTO users (email, display_name, password_hash, last_login_at) VALUES ($1, $2, $3, now()) RETURNING ${USER_COLUMNS}`,
      [normalizeEmail(email), displayName, passwordHash],
    );
    await createProfileRows(db, rows[0].id);
    return rows[0];
  } catch (error) {
    if (isUniqueViolation(error)) throw conflict('An account with this email already exists.');
    throw error;
  }
}

/**
 * Finds the user for a verified Google identity:
 * 1. by Google account id, 2. by matching verified email (links Google to that account), 3. creates a new user.
 */
export async function findOrCreateGoogleUser(db: Queryable, google: GoogleProfile): Promise<UserRow> {
  const bySub = await db.query<UserRow>(`SELECT ${USER_COLUMNS} FROM users WHERE google_sub = $1`, [google.sub]);
  if (bySub.rows[0]) {
    const { rows } = await db.query<UserRow>(
      `UPDATE users SET last_login_at = now(), avatar_url = COALESCE(avatar_url, $2) WHERE id = $1 RETURNING ${USER_COLUMNS}`,
      [bySub.rows[0].id, google.picture],
    );
    return rows[0];
  }

  const byEmail = await findUserByEmail(db, google.email);
  if (byEmail) {
    const { rows } = await db.query<UserRow>(
      `UPDATE users SET google_sub = $2, avatar_url = COALESCE(avatar_url, $3), last_login_at = now(), updated_at = now()
       WHERE id = $1 RETURNING ${USER_COLUMNS}`,
      [byEmail.id, google.sub, google.picture],
    );
    return rows[0];
  }

  const { rows } = await db.query<UserRow>(
    `INSERT INTO users (email, display_name, google_sub, avatar_url, last_login_at)
     VALUES ($1, $2, $3, $4, now()) RETURNING ${USER_COLUMNS}`,
    [google.email, cleanDisplayName(google.name, google.email), google.sub, google.picture],
  );
  await createProfileRows(db, rows[0].id);
  return rows[0];
}

/**
 * Finds or creates the account linked to a verified CrazyGames identity.
 * The link is made on the unique CrazyGames userId only (usernames can change).
 * Username and avatar are refreshed on every sign-in because players can change them on CrazyGames.
 */
export async function findOrCreateCrazyGamesUser(
  db: Queryable,
  cg: CrazyGamesProfile,
): Promise<{ user: UserRow; created: boolean }> {
  const name = cleanDisplayName(cg.username, '');
  const existing = await db.query<UserRow>(
    `UPDATE users SET display_name = $2, avatar_url = $3, last_login_at = now(), updated_at = now()
     WHERE crazygames_user_id = $1 RETURNING ${USER_COLUMNS}`,
    [cg.userId, name, cg.profilePictureUrl],
  );
  if (existing.rows[0]) return { user: existing.rows[0], created: false };

  const { rows } = await db.query<UserRow>(
    `INSERT INTO users (email, display_name, crazygames_user_id, avatar_url, last_login_at)
     VALUES (NULL, $1, $2, $3, now())
     ON CONFLICT (crazygames_user_id) DO UPDATE SET display_name = EXCLUDED.display_name,
       avatar_url = EXCLUDED.avatar_url, last_login_at = now(), updated_at = now()
     RETURNING ${USER_COLUMNS}, (xmax = 0) AS inserted`,
    [name, cg.userId, cg.profilePictureUrl],
  );
  const row = rows[0] as UserRow & { inserted?: boolean };
  const created = row.inserted === true;
  delete row.inserted;
  if (created) await createProfileRows(db, row.id);
  return { user: row, created };
}

/** Promotes the user to admin if their email is listed in ADMIN_EMAILS. */
export async function applyAdminEmails(db: Queryable, user: UserRow, adminEmails: readonly string[]): Promise<UserRow> {
  if (user.role === 'admin' || !user.email || !adminEmails.includes(normalizeEmail(user.email))) return user;
  const { rows } = await db.query<UserRow>(`UPDATE users SET role = 'admin', updated_at = now() WHERE id = $1 RETURNING ${USER_COLUMNS}`, [user.id]);
  return rows[0] ?? user;
}

export async function setUserRole(db: Queryable, email: string, role: UserRole): Promise<UserRow | null> {
  const { rows } = await db.query<UserRow>(
    `UPDATE users SET role = $2, updated_at = now() WHERE lower(email) = $1 RETURNING ${USER_COLUMNS}`,
    [normalizeEmail(email), role],
  );
  return rows[0] ?? null;
}

export async function touchLogin(db: Queryable, userId: string): Promise<void> {
  await db.query('UPDATE users SET last_login_at = now() WHERE id = $1', [userId]);
}

export async function updateDisplayName(db: Queryable, userId: string, displayName: string): Promise<UserRow> {
  const { rows } = await db.query<UserRow>(
    `UPDATE users SET display_name = $2, updated_at = now() WHERE id = $1 RETURNING ${USER_COLUMNS}`,
    [userId, displayName],
  );
  if (!rows[0]) throw notFound('User not found.');
  return rows[0];
}

// ---------------------------------------------------------------------------
// Profile (settings, stats, achievements, daily)
// ---------------------------------------------------------------------------

interface SettingsRow {
  sound_enabled: boolean;
  music_enabled: boolean;
  animations_enabled: boolean;
  difficulty: Difficulty;
}

export interface StatsRow {
  games_played: number;
  highest_score: number;
  total_correct: number;
  total_answered: number;
  total_questions_played: number;
  best_streak: number;
  consecutive_wins: number;
  total_achievements: number;
}

export function statsFromRow(row: StatsRow | undefined): PlayerStats {
  return {
    gamesPlayed: row?.games_played ?? 0,
    highestScore: row?.highest_score ?? 0,
    totalCorrect: row?.total_correct ?? 0,
    totalAnswered: row?.total_answered ?? 0,
    totalQuestionsPlayed: row?.total_questions_played ?? 0,
    bestStreak: row?.best_streak ?? 0,
    consecutiveWins: row?.consecutive_wins ?? 0,
    totalAchievements: row?.total_achievements ?? 0,
  };
}

export async function getSettings(db: Queryable, userId: string): Promise<Settings> {
  await db.query('INSERT INTO user_settings (user_id) VALUES ($1) ON CONFLICT DO NOTHING', [userId]);
  const { rows } = await db.query<SettingsRow>(
    'SELECT sound_enabled, music_enabled, animations_enabled, difficulty FROM user_settings WHERE user_id = $1',
    [userId],
  );
  const row = rows[0];
  return {
    soundEnabled: row.sound_enabled,
    musicEnabled: row.music_enabled,
    animationsEnabled: row.animations_enabled,
    difficulty: row.difficulty,
  };
}

export async function saveSettings(db: Queryable, userId: string, settings: Settings): Promise<Settings> {
  await db.query(
    `INSERT INTO user_settings (user_id, sound_enabled, music_enabled, animations_enabled, difficulty)
     VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (user_id) DO UPDATE SET
       sound_enabled = EXCLUDED.sound_enabled,
       music_enabled = EXCLUDED.music_enabled,
       animations_enabled = EXCLUDED.animations_enabled,
       difficulty = EXCLUDED.difficulty,
       updated_at = now()`,
    [userId, settings.soundEnabled, settings.musicEnabled, settings.animationsEnabled, settings.difficulty],
  );
  return settings;
}

export async function getAchievements(db: Queryable, userId: string): Promise<UnlockedAchievements> {
  const { rows } = await db.query<{ achievement_id: AchievementId; unlocked_at: Date }>(
    'SELECT achievement_id, unlocked_at FROM user_achievements WHERE user_id = $1',
    [userId],
  );
  const unlocked: UnlockedAchievements = {};
  for (const row of rows) {
    if (ACHIEVEMENT_IDS.includes(row.achievement_id)) unlocked[row.achievement_id] = row.unlocked_at.getTime();
  }
  return unlocked;
}

export async function getLatestDaily(db: Queryable, userId: string): Promise<DailyChallengeRecord | null> {
  const { rows } = await db.query<{ date_key: string; completed: boolean; best_score: number; last_score: number; attempts: number }>(
    `SELECT date_key, completed, best_score, last_score, attempts FROM daily_challenges
     WHERE user_id = $1 ORDER BY date_key DESC LIMIT 1`,
    [userId],
  );
  const row = rows[0];
  if (!row) return null;
  return { dateKey: row.date_key, completed: row.completed, bestScore: row.best_score, lastScore: row.last_score, attempts: row.attempts };
}

export async function getProfile(db: Queryable, userId: string): Promise<Profile> {
  const user = await findUserById(db, userId);
  if (!user) throw notFound('User not found.');
  const statsResult = await db.query<StatsRow>('SELECT * FROM user_stats WHERE user_id = $1', [userId]);
  const stats = statsFromRow(statsResult.rows[0]);
  return {
    user: toPublicUser(user),
    settings: await getSettings(db, userId),
    stats,
    bestScore: stats.highestScore,
    achievements: await getAchievements(db, userId),
    daily: await getLatestDaily(db, userId),
  };
}

/** Deletes progress (stats, achievements, daily records, game history). Keeps the account and settings. */
export async function resetProgress(db: Queryable, userId: string): Promise<void> {
  await db.query('DELETE FROM user_achievements WHERE user_id = $1', [userId]);
  await db.query('DELETE FROM daily_challenges WHERE user_id = $1', [userId]);
  await db.query('DELETE FROM game_sessions WHERE user_id = $1', [userId]);
  await db.query(
    `UPDATE user_stats SET games_played = 0, highest_score = 0, total_correct = 0, total_answered = 0,
       total_questions_played = 0, best_streak = 0, consecutive_wins = 0, total_achievements = 0, updated_at = now()
     WHERE user_id = $1`,
    [userId],
  );
}

export function isUniqueViolation(error: unknown): boolean {
  return typeof error === 'object' && error !== null && (error as { code?: string }).code === '23505';
}
