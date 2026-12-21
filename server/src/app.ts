import { existsSync } from 'node:fs';
import path from 'node:path';
import Fastify, { type FastifyInstance, type FastifyRequest } from 'fastify';
import cookie from '@fastify/cookie';
import cors from '@fastify/cors';
import rateLimit from '@fastify/rate-limit';
import fastifyStatic from '@fastify/static';
import type { AppConfig } from './config';
import type { Db } from './db/pool';
import { HttpError, unauthorized } from './errors';
import { TokenService } from './auth/tokens';
import { createGoogleVerifier, type GoogleVerifier } from './auth/google';
import { createCrazyGamesVerifier, type CrazyGamesVerifier } from './auth/crazygames';
import { QuestionService } from './services/questionService';
import { GameService } from './services/gameService';
import { authRoutes } from './routes/auth';
import { meRoutes } from './routes/me';
import { gameRoutes } from './routes/games';
import { leaderboardRoutes } from './routes/leaderboard';
import { adminRoutes } from './routes/admin';
import { GeminiClient, type JsonGenerator } from './ai/gemini';
import { AdminQuestionService } from './services/adminQuestionService';

declare module 'fastify' {
  interface FastifyRequest {
    /** Set by `authenticate` / `optionalAuth`. */
    userId: string | null;
  }
  interface FastifyInstance {
    deps: AppDeps;
    authenticate: (request: FastifyRequest, reply: FastifyReply) => Promise<void>;
    optionalAuth: (request: FastifyRequest, reply: FastifyReply) => Promise<void>;
    /** Logged-in user, or a guest (userId null) when guest play is on. A bad token is still a 401. */
    authenticateOrGuest: (request: FastifyRequest, reply: FastifyReply) => Promise<void>;
  }
}

export interface AppDeps {
  config: AppConfig;
  db: Db;
  tokens: TokenService;
  questions: QuestionService;
  games: GameService;
  adminQuestions: AdminQuestionService;
  verifyGoogle: GoogleVerifier;
  verifyCrazyGames: CrazyGamesVerifier;
}

export interface BuildAppOptions {
  config: AppConfig;
  db: Db;
  /** Override Google verification (used by tests). */
  verifyGoogle?: GoogleVerifier;
  /** Override CrazyGames token verification (used by tests). */
  verifyCrazyGames?: CrazyGamesVerifier;
  /** Override the Gemini client (used by tests). null disables AI generation. */
  questionGenerator?: JsonGenerator | null;
  logger?: boolean;
}

export async function buildApp({ config, db, verifyGoogle, verifyCrazyGames, questionGenerator, logger = true }: BuildAppOptions): Promise<FastifyInstance> {
  const app = Fastify({
    logger: logger ? { level: config.isProduction ? 'info' : 'debug', redact: ['req.headers.authorization', 'req.headers.cookie'] } : false,
    trustProxy: true,
    bodyLimit: 64 * 1024,
  });

  const questions = new QuestionService(db);
  const generator =
    questionGenerator !== undefined ? questionGenerator : config.geminiApiKey ? new GeminiClient(config.geminiApiKey) : null;
  const deps: AppDeps = {
    config,
    db,
    tokens: new TokenService(config.jwtSecret, config.accessTokenTtlSeconds, config.refreshTokenTtlDays),
    questions,
    games: new GameService(db, questions, { questionSeconds: config.questionSeconds, memorizeSeconds: config.memorizeSeconds }),
    adminQuestions: new AdminQuestionService(db, questions, generator),
    verifyGoogle: verifyGoogle ?? createGoogleVerifier(config.googleClientId),
    verifyCrazyGames:
      verifyCrazyGames ??
      createCrazyGamesVerifier({
        gameId: config.crazyGamesGameId,
        isProduction: config.isProduction,
        insecureDevTokens: config.crazyGamesInsecureDevTokens,
      }),
  };
  app.decorate('deps', deps);
  app.decorateRequest('userId', null);

  await app.register(cookie);
  // CrazyGames serves the game files from its own domains, so the API must accept them.
  const CRAZYGAMES_ORIGIN = /^https:\/\/([a-z0-9-]+\.)*crazygames\.com$/;
  await app.register(cors, {
    origin: config.allowCrazyGamesOrigins ? [...config.corsOrigins, CRAZYGAMES_ORIGIN] : config.corsOrigins,
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With'],
  });
  await app.register(rateLimit, { global: true, max: 300, timeWindow: '1 minute' });

  // ---- Authentication helpers ------------------------------------------------
  const readBearer = (request: FastifyRequest): string | null => {
    const header = request.headers.authorization;
    if (!header || !header.startsWith('Bearer ')) return null;
    return header.slice(7).trim() || null;
  };

  app.decorate('authenticate', async (request: FastifyRequest) => {
    const token = readBearer(request);
    if (!token) throw unauthorized();
    const claims = await deps.tokens.verifyAccessToken(token);
    request.userId = claims.sub;
  });

  app.decorate('optionalAuth', async (request: FastifyRequest) => {
    const token = readBearer(request);
    if (!token) return;
    try {
      request.userId = (await deps.tokens.verifyAccessToken(token)).sub;
    } catch {
      request.userId = null;
    }
  });

  app.decorate('authenticateOrGuest', async (request: FastifyRequest) => {
    const token = readBearer(request);
    if (!token) {
      if (!config.allowGuestPlay) throw unauthorized();
      request.userId = null;
      return;
    }
    // A token that is present but expired must give 401 so the client refreshes it,
    // instead of silently turning a logged-in player into a guest.
    request.userId = (await deps.tokens.verifyAccessToken(token)).sub;
  });

  // ---- Errors ------------------------------------------------------------------
  app.setErrorHandler((error, request, reply) => {
    if (error instanceof HttpError) {
      return reply.status(error.statusCode).send({ error: error.code, message: error.message, details: error.details });
    }
    const fastifyError = error as { validation?: unknown; statusCode?: number; message: string; code?: string };
    if (fastifyError.validation) {
      return reply.status(400).send({ error: 'validation', message: fastifyError.message });
    }
    if (fastifyError.statusCode === 429) {
      return reply.status(429).send({ error: 'rate_limited', message: 'Too many requests. Please slow down.' });
    }
    if (fastifyError.statusCode && fastifyError.statusCode < 500) {
      return reply.status(fastifyError.statusCode).send({ error: fastifyError.code ?? 'error', message: fastifyError.message });
    }
    request.log.error(error);
    return reply.status(500).send({ error: 'internal', message: 'Something went wrong on the server.' });
  });

  // ---- Routes ------------------------------------------------------------------
  app.get('/api/health', async () => {
    let database = 'ok';
    try {
      await db.query('SELECT 1');
    } catch {
      database = 'unavailable';
    }
    return { status: database === 'ok' ? 'ok' : 'degraded', database, time: new Date().toISOString() };
  });

  await app.register(authRoutes, { prefix: '/api/auth' });
  await app.register(meRoutes, { prefix: '/api/me' });
  await app.register(gameRoutes, { prefix: '/api/games' });
  await app.register(leaderboardRoutes, { prefix: '/api/leaderboard' });
  await app.register(adminRoutes, { prefix: '/api/admin' });

  // ---- Optional: serve the built frontend (single-server deployment) ------------
  if (config.serveFrontend && existsSync(path.join(config.frontendDist, 'index.html'))) {
    await app.register(fastifyStatic, { root: config.frontendDist, wildcard: false });
    app.setNotFoundHandler((request, reply) => {
      if (request.method === 'GET' && !request.url.startsWith('/api/')) return reply.sendFile('index.html');
      return reply.status(404).send({ error: 'not_found', message: 'Route not found.' });
    });
  } else {
    app.setNotFoundHandler((_request, reply) => reply.status(404).send({ error: 'not_found', message: 'Route not found.' }));
  }

  return app;
}
