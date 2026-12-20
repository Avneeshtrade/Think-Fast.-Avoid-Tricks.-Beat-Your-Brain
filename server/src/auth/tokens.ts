import { createHash, randomBytes } from 'node:crypto';
import { SignJWT, jwtVerify, errors as joseErrors } from 'jose';
import type { Queryable } from '../db/pool';
import { unauthorized } from '../errors';

/**
 * Access tokens: short-lived JWTs (HS256) sent as `Authorization: Bearer …`.
 * Refresh tokens: random 256-bit strings in an httpOnly cookie, stored only as
 * SHA-256 hashes, rotated on every use. Reusing an old (rotated) refresh token
 * revokes every session of that user (token theft detection).
 */

const ISSUER = 'dont-trust-your-brain';
const AUDIENCE = 'dtby-web';

export interface AccessTokenClaims {
  sub: string;
  email: string;
  name: string;
}

export class TokenService {
  private readonly key: Uint8Array;
  readonly accessTtlSeconds: number;
  readonly refreshTtlMs: number;

  constructor(secret: string, accessTtlSeconds: number, refreshTtlDays: number) {
    this.key = new TextEncoder().encode(secret);
    this.accessTtlSeconds = accessTtlSeconds;
    this.refreshTtlMs = refreshTtlDays * 24 * 60 * 60 * 1000;
  }

  async signAccessToken(claims: AccessTokenClaims): Promise<string> {
    return new SignJWT({ email: claims.email, name: claims.name })
      .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
      .setSubject(claims.sub)
      .setIssuer(ISSUER)
      .setAudience(AUDIENCE)
      .setIssuedAt()
      .setExpirationTime(`${this.accessTtlSeconds}s`)
      .sign(this.key);
  }

  async verifyAccessToken(token: string): Promise<AccessTokenClaims> {
    try {
      const { payload } = await jwtVerify(token, this.key, { issuer: ISSUER, audience: AUDIENCE, algorithms: ['HS256'] });
      if (typeof payload.sub !== 'string' || typeof payload.email !== 'string' || typeof payload.name !== 'string') {
        throw unauthorized('Invalid access token.');
      }
      return { sub: payload.sub, email: payload.email, name: payload.name };
    } catch (error) {
      if (error instanceof joseErrors.JWTExpired) throw unauthorized('Access token expired.');
      throw unauthorized('Invalid access token.');
    }
  }

  /** Creates and stores a new refresh token; returns the raw value for the cookie. */
  async issueRefreshToken(db: Queryable, userId: string, userAgent: string | undefined): Promise<{ token: string; id: string; expiresAt: Date }> {
    const token = randomBytes(32).toString('base64url');
    const expiresAt = new Date(Date.now() + this.refreshTtlMs);
    const { rows } = await db.query<{ id: string }>(
      `INSERT INTO refresh_tokens (user_id, token_hash, expires_at, user_agent) VALUES ($1, $2, $3, $4) RETURNING id`,
      [userId, hashToken(token), expiresAt, userAgent?.slice(0, 300) ?? null],
    );
    return { token, id: rows[0].id, expiresAt };
  }

  /**
   * Validates and rotates a refresh token. Must be called inside a transaction.
   * Returns null when the token is unknown, expired or was already used (in which
   * case every session of that user is revoked). The caller should COMMIT and
   * then respond 401, so the revocation is kept.
   */
  async rotateRefreshToken(
    db: Queryable,
    token: string,
    userAgent: string | undefined,
  ): Promise<{ userId: string; token: string; expiresAt: Date } | null> {
    const { rows } = await db.query<{ id: string; user_id: string; expires_at: Date; revoked_at: Date | null }>(
      `SELECT id, user_id, expires_at, revoked_at FROM refresh_tokens WHERE token_hash = $1 FOR UPDATE`,
      [hashToken(token)],
    );
    const record = rows[0];
    if (!record) return null;
    if (record.revoked_at) {
      // A rotated token was used again: assume theft and end every session for this user.
      await this.revokeAllForUser(db, record.user_id);
      return null;
    }
    if (record.expires_at.getTime() <= Date.now()) return null;

    const next = await this.issueRefreshToken(db, record.user_id, userAgent);
    await db.query(`UPDATE refresh_tokens SET revoked_at = now(), replaced_by = $2 WHERE id = $1`, [record.id, next.id]);
    return { userId: record.user_id, token: next.token, expiresAt: next.expiresAt };
  }

  async revokeRefreshToken(db: Queryable, token: string): Promise<void> {
    await db.query(`UPDATE refresh_tokens SET revoked_at = now() WHERE token_hash = $1 AND revoked_at IS NULL`, [hashToken(token)]);
  }

  async revokeAllForUser(db: Queryable, userId: string): Promise<void> {
    await db.query(`UPDATE refresh_tokens SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL`, [userId]);
  }
}

export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}
