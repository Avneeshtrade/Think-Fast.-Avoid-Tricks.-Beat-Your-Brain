import type { FastifyInstance } from 'fastify';
import { EXAMS } from '../shared/exams';
import { PLAY_CATEGORIES } from '../shared/rules';
import type { AnswerSubmission, Category, Difficulty, GameMode } from '../shared/types';

const uuidParams = {
  type: 'object',
  required: ['id'],
  properties: { id: { type: 'string', format: 'uuid' } },
} as const;

/**
 * Game flow (all require a valid access token):
 *  POST /games                 start a round → 10 questions WITHOUT answers
 *  POST /games/:id/answers     submit one answer → verdict, correct answer, explanation, score
 *  POST /games/:id/complete    finish → result, stats, achievements, best score
 *  POST /games/:id/abandon     quit a round
 *  GET  /games                 recent games
 *  GET  /games/exams           exams with enough approved questions
 *  GET  /games/categories      categories a player can pick
 *  GET  /games/:id             full result of a finished game (for review)
 */
export async function gameRoutes(app: FastifyInstance): Promise<void> {
  const { games } = app.deps;
  app.addHook('preHandler', app.authenticate);

  app.post<{ Body: { mode: GameMode; difficulty?: Difficulty; dateKey?: string; categories?: Category[]; examId?: string } }>(
    '/',
    {
      config: { rateLimit: { max: 30, timeWindow: '1 minute' } },
      schema: {
        body: {
          type: 'object',
          required: ['mode'],
          additionalProperties: false,
          properties: {
            mode: { type: 'string', enum: ['classic', 'daily', 'exam'] },
            difficulty: { type: 'string', enum: ['easy', 'medium', 'hard'] },
            dateKey: { type: 'string', pattern: '^\\d{4}-\\d{2}-\\d{2}$' },
            categories: { type: 'array', items: { type: 'string', enum: PLAY_CATEGORIES }, minItems: 1, maxItems: PLAY_CATEGORIES.length, uniqueItems: true },
            examId: { type: 'string', enum: EXAMS.map((exam) => exam.id) },
          },
        },
      },
    },
    async (request, reply) => {
      reply.status(201);
      return games.startSession(request.userId as string, request.body);
    },
  );

  app.post<{ Params: { id: string }; Body: AnswerSubmission }>(
    '/:id/answers',
    {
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
    async (request) => games.submitAnswer(request.userId as string, request.params.id, request.body),
  );

  app.post<{ Params: { id: string } }>('/:id/complete', { schema: { params: uuidParams } }, async (request) =>
    games.completeSession(request.userId as string, request.params.id),
  );

  app.post<{ Params: { id: string } }>('/:id/abandon', { schema: { params: uuidParams } }, async (request, reply) => {
    await games.abandonSession(request.userId as string, request.params.id);
    return reply.status(204).send();
  });

  app.get<{ Querystring: { limit?: number } }>(
    '/',
    { schema: { querystring: { type: 'object', properties: { limit: { type: 'integer', minimum: 1, maximum: 50, default: 20 } } } } },
    async (request) => ({ games: await games.history(request.userId as string, request.query.limit ?? 20) }),
  );

  app.get('/exams', async () => ({ examIds: await games.availableExams() }));

  app.get('/categories', async () => ({ categories: await games.availableCategories() }));

  app.get<{ Params: { id: string } }>('/:id', { schema: { params: uuidParams } }, async (request) =>
    games.getResult(request.userId as string, request.params.id),
  );
}
