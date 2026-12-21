import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { withTransaction } from '../db/pool';
import { badRequest, unauthorized } from '../errors';
import { getDummyHash, hashPassword, validatePasswordStrength, verifyPassword } from '../auth/password';
import {
  applyAdminEmails,
  cleanDisplayName,
  createPasswordUser,
  findOrCreateCrazyGamesUser,
  findOrCreateGoogleUser,
  findUserByEmail,
  findUserById,
  toPublicUser,
  touchLogin,
  type UserRow,
} from '../services/userService';
import type { AuthConfig, AuthResponse } from '../shared/types';

export const REFRESH_COOKIE = 'dtby_refresh';
const CSRF_HEADER = 'x-requested-with';

/**
 * Auth endpoints:
 *  POST /signup   email + password account
 *  POST /login    email + password
 *  POST /google   Google ID token from "Sign in with Google"
 *  POST /crazygames  CrazyGames SDK user token (getUserToken) → session for that CrazyGames account
 *  POST /refresh  new access token from the httpOnly refresh cookie (rotates it)
 *  POST /logout   revokes the refresh token
 *  GET  /config   public settings for the login screen
 */
export async function authRoutes(app: FastifyInstance): Promise<void> {
  const { config, db, tokens, verifyGoogle, verifyCrazyGames } = app.deps;
  const authRateLimit = { config: { rateLimit: { max: config.authRateLimitPerMinute, timeWindow: '1 minute' } } };

  const setRefreshCookie = (reply: FastifyReply, token: string, expiresAt: Date): void => {
    reply.setCookie(REFRESH_COOKIE, token, {
      httpOnly: true,
      secure: config.isProduction,
      sameSite: 'strict',
      path: '/api/auth',
      expires: expiresAt,
    });
  };

  const clearRefreshCookie = (reply: FastifyReply): void => {
    reply.clearCookie(REFRESH_COOKIE, { path: '/api/auth' });
  };

  /** Refresh/logout rely on a cookie, so require a custom header (blocks cross-site form posts). */
  const requireCsrfHeader = (request: FastifyRequest): void => {
    if (request.headers[CSRF_HEADER] !== 'dtby') throw badRequest('Missing X-Requested-With header.');
  };

  const issueSession = async (request: FastifyRequest, reply: FastifyReply, signedIn: UserRow): Promise<AuthResponse> => {
    const user = await applyAdminEmails(db, signedIn, config.adminEmails);
    const refresh = await tokens.issueRefreshToken(db, user.id, request.headers['user-agent']);
    setRefreshCookie(reply, refresh.token, refresh.expiresAt);
    const accessToken = await tokens.signAccessToken({ sub: user.id, email: user.email ?? '', name: user.display_name });
    return { accessToken, expiresIn: tokens.accessTtlSeconds, user: toPublicUser(user) };
  };

  app.get('/config', async (): Promise<AuthConfig> => ({
    googleClientId: config.googleClientId,
    allowGuestPlay: config.allowGuestPlay,
    secondsPerQuestion: config.questionSeconds,
    memorizeSeconds: config.memorizeSeconds,
  }));

  app.post<{ Body: { email: string; password: string; displayName: string } }>(
    '/signup',
    {
      ...authRateLimit,
      schema: {
        body: {
          type: 'object',
          required: ['email', 'password', 'displayName'],
          additionalProperties: false,
          properties: {
            email: { type: 'string', format: 'email', maxLength: 254 },
            password: { type: 'string', minLength: 1, maxLength: 128 },
            displayName: { type: 'string', minLength: 2, maxLength: 30 },
          },
        },
      },
    },
    async (request, reply) => {
      const { email, password, displayName } = request.body;
      const weak = validatePasswordStrength(password);
      if (weak) throw badRequest(weak);
      const name = cleanDisplayName(displayName, email);
      const passwordHash = await hashPassword(password);
      const user = await withTransaction(db, (client) => createPasswordUser(client, email, name, passwordHash));
      reply.status(201);
      return issueSession(request, reply, user);
    },
  );

  app.post<{ Body: { email: string; password: string } }>(
    '/login',
    {
      ...authRateLimit,
      schema: {
        body: {
          type: 'object',
          required: ['email', 'password'],
          additionalProperties: false,
          properties: {
            email: { type: 'string', minLength: 3, maxLength: 254 },
            password: { type: 'string', minLength: 1, maxLength: 128 },
          },
        },
      },
    },
    async (request, reply) => {
      const { email, password } = request.body;
      const user = await findUserByEmail(db, email);
      // Always run scrypt so response time doesn't reveal whether the email exists.
      const valid = await verifyPassword(password, user?.password_hash ?? (await getDummyHash()));
      if (!user || !user.password_hash || !valid) {
        if (user && !user.password_hash) throw unauthorized('This account uses Google sign-in. Continue with Google instead.');
        throw unauthorized('Incorrect email or password.');
      }
      await touchLogin(db, user.id);
      return issueSession(request, reply, user);
    },
  );

  app.post<{ Body: { credential: string } }>(
    '/google',
    {
      ...authRateLimit,
      schema: {
        body: {
          type: 'object',
          required: ['credential'],
          additionalProperties: false,
          properties: { credential: { type: 'string', minLength: 20, maxLength: 4096 } },
        },
      },
    },
    async (request, reply) => {
      const google = await verifyGoogle(request.body.credential);
      const user = await withTransaction(db, (client) => findOrCreateGoogleUser(client, google));
      return issueSession(request, reply, user);
    },
  );

  /**
   * CrazyGames: the client sends the token from SDK.user.getUserToken() at every game start
   * (and again when it expires). The account is found or created from the CrazyGames userId.
   * No refresh cookie is issued: the CrazyGames SDK is the source of truth for who is logged in,
   * which also covers several people sharing one device.
   */
  app.post<{ Body: { token: string } }>(
    '/crazygames',
    {
      config: { rateLimit: { max: 60, timeWindow: '1 minute' } },
      schema: {
        body: {
          type: 'object',
          required: ['token'],
          additionalProperties: false,
          properties: { token: { type: 'string', minLength: 20, maxLength: 8192 } },
        },
      },
    },
    async (request): Promise<AuthResponse> => {
      const profile = await verifyCrazyGames(request.body.token);
      const { user } = await withTransaction(db, (client) => findOrCreateCrazyGamesUser(client, profile));
      const accessToken = await tokens.signAccessToken({ sub: user.id, email: '', name: user.display_name });
      return { accessToken, expiresIn: tokens.accessTtlSeconds, user: toPublicUser(user) };
    },
  );

  app.post('/refresh', { config: { rateLimit: { max: 60, timeWindow: '1 minute' } } }, async (request, reply): Promise<AuthResponse> => {
    requireCsrfHeader(request);
    const token = request.cookies[REFRESH_COOKIE];
    if (!token) throw unauthorized('Not logged in.');
    const rotated = await withTransaction(db, (client) => tokens.rotateRefreshToken(client, token, request.headers['user-agent']));
    if (!rotated) {
      clearRefreshCookie(reply);
      throw unauthorized('Session expired. Please log in again.');
    }
    const found = await findUserById(db, rotated.userId);
    const user = found ? await applyAdminEmails(db, found, config.adminEmails) : null;
    if (!user) {
      clearRefreshCookie(reply);
      throw unauthorized('Account not found.');
    }
    setRefreshCookie(reply, rotated.token, rotated.expiresAt);
    const accessToken = await tokens.signAccessToken({ sub: user.id, email: user.email ?? '', name: user.display_name });
    return { accessToken, expiresIn: tokens.accessTtlSeconds, user: toPublicUser(user) };
  });

  app.post('/logout', async (request, reply) => {
    requireCsrfHeader(request);
    const token = request.cookies[REFRESH_COOKIE];
    if (token) await tokens.revokeRefreshToken(db, token);
    clearRefreshCookie(reply);
    return reply.status(204).send();
  });
}
