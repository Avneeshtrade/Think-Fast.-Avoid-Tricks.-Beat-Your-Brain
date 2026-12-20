import type { FastifyInstance } from 'fastify';
import type { AnswerSubmission, Difficulty, GameMode } from '../shared/types';

const uuidParams = {
  type: 'object',
  required: ['id'],
  properties: { id: { type: 'string', format: 'uuid' } },
} as const;

/**
 * Game flow. Playing (POST) works for logged-in players and, when ALLOW_GUEST_PLAY is on, for guests.
 * History (GET) requires a logged-in player.
 *  POST /games                 start a round → 10 questions WITHOUT answers
 *  POST /games/:id/answers     submit one answer → verdict, correct answer, explanation, score
 *  POST /games/:id/complete    finish → result, stats, achievements, best score
 *  POST /games/:id/abandon     quit a round
 *  GET  /games                 recent games
 *  GET  /games/:id             full result of a finished game (for review)
 */
export async function gameRoutes(app: FastifyInstance): Promise<void> {
  const { games } = app.deps;
  // Each route sets its own preHandler: playing allows guests, history does not.
  const play = { preHandler: app.authenticateOrGuest };
  const loggedIn = { preHandler: app.authenticate };

  app.post<{ Body: { mode: GameMode; difficulty?: Difficulty; dateKey?: string } }>(
    '/',
    {
      ...play,
      config: { rateLimit: { max: 30, timeWindow: '1 minute' } },
      schema: {
        body: {
          type: 'object',
          required: ['mode'],
          additionalProperties: false,
          properties: {
            mode: { type: 'string', enum: ['classic', 'daily'] },
            difficulty: { type: 'string', enum: ['easy', 'medium', 'hard'] },
            dateKey: { type: 'string', pattern: '^\\d{4}-\\d{2}-\\d{2}$' },
          },
        },
      },
    },
    async (request, reply) => {
      reply.status(201);
      return games.startSession(request.userId, request.body);
    },
  );

  app.post<{ Params: { id: string }; Body: AnswerSubmission }>(
    '/:id/answers',
    {
      ...play,
      schema: {
        params: uuidParams,
        body: {
          type: 'object',
          required: ['questionId', 'selected', 'responseTimeMs'],
          additionalProperties: false,
          properties: {
            questionId: { type: 'string', minLength: 1, maxLength: 100 },
            selected: { type: ['string', 'null'], maxLength: 200 },
            responseTimeMs: { type: ['integer', 'null'], minimum: 0, maximum: 600000 },
          },
        },
      },
    },
    async (request) => games.submitAnswer(request.userId, request.params.id, request.body),
  );

  app.post<{ Params: { id: string } }>('/:id/complete', { ...play, schema: { params: uuidParams } }, async (request) =>
    games.completeSession(request.userId, request.params.id),
  );

  app.post<{ Params: { id: string } }>('/:id/abandon', { ...play, schema: { params: uuidParams } }, async (request, reply) => {
    await games.abandonSession(request.userId, request.params.id);
    return reply.status(204).send();
  });

  app.get<{ Querystring: { limit?: number } }>(
    '/',
    { ...loggedIn, schema: { querystring: { type: 'object', properties: { limit: { type: 'integer', minimum: 1, maximum: 50, default: 20 } } } } },
    async (request) => ({ games: await games.history(request.userId as string, request.query.limit ?? 20) }),
  );

  app.get<{ Params: { id: string } }>('/:id', { ...loggedIn, schema: { params: uuidParams } }, async (request) =>
    games.getResult(request.userId as string, request.params.id),
  );
}
