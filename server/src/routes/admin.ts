import type { FastifyInstance, FastifyRequest } from 'fastify';
import { forbidden, badRequest } from '../errors';
import { EXAMS } from '../shared/exams';
import { CATEGORIES, TIMING_LIMITS } from '../shared/rules';
import { findUserById } from '../services/userService';
import { AI_CATEGORIES, AI_MAX_PER_REQUEST, type ListFilters } from '../services/adminQuestionService';
import type { UserFilters } from '../services/adminUserService';
import type { AiConfig, Category, Difficulty, GameTiming, GenerateQuestionsRequest, QuestionDraft, QuestionSource } from '../shared/types';

const CATEGORY_ENUM = CATEGORIES;
const DIFFICULTY_ENUM = ['easy', 'medium', 'hard'];
const EXAM_ID = { type: 'string', enum: EXAMS.map((exam) => exam.id) } as const;

const draftSchema = {
  type: 'object',
  required: ['category', 'difficulty', 'text', 'options', 'correctAnswer', 'explanation'],
  additionalProperties: false,
  properties: {
    category: { type: 'string', enum: CATEGORY_ENUM },
    difficulty: { type: 'string', enum: DIFFICULTY_ENUM },
    text: { type: 'string', maxLength: 300 },
    options: { type: 'array', minItems: 4, maxItems: 4, items: { type: 'string', maxLength: 100 } },
    correctAnswer: { type: 'string', maxLength: 100 },
    explanation: { type: 'string', maxLength: 400 },
    memorize: {
      anyOf: [
        { type: 'null' },
        {
          type: 'object',
          required: ['content', 'durationMs'],
          additionalProperties: false,
          properties: { content: { type: 'string', maxLength: 100 }, durationMs: { type: 'integer' } },
        },
      ],
    },
  },
} as const;

const idParams = { type: 'object', required: ['id'], properties: { id: { type: 'string', minLength: 1, maxLength: 100 } } } as const;
const uuidParams = { type: 'object', required: ['id'], properties: { id: { type: 'string', format: 'uuid' } } } as const;

/**
 * Admin-only endpoints for managing the question bank, generating new
 * questions with Gemini and managing user accounts. The admin role is re-checked in the database on every
 * request, so revoking a role takes effect immediately.
 */
export async function adminRoutes(app: FastifyInstance): Promise<void> {
  const { db, config, adminQuestions, adminUsers, settings } = app.deps;

  app.addHook('preHandler', app.authenticate);
  app.addHook('preHandler', async (request: FastifyRequest) => {
    const user = await findUserById(db, request.userId as string);
    if (!user || user.role !== 'admin') throw forbidden('Admin access required.');
  });

  // ---- Round timing (applies to rounds started after the change) ----
  app.get('/settings', async () => settings.getTiming());

  app.put<{ Body: GameTiming }>(
    '/settings',
    {
      schema: {
        body: {
          type: 'object',
          required: ['questionSeconds', 'memorizeSeconds'],
          additionalProperties: false,
          properties: {
            questionSeconds: { type: 'number', minimum: TIMING_LIMITS.questionSeconds.min, maximum: TIMING_LIMITS.questionSeconds.max },
            memorizeSeconds: { type: 'number', minimum: TIMING_LIMITS.memorizeSeconds.min, maximum: TIMING_LIMITS.memorizeSeconds.max },
          },
        },
      },
    },
    async (request) => settings.saveTiming(request.body, request.userId as string),
  );

  // ---- Users ----
  app.get<{ Querystring: Partial<UserFilters> }>(
    '/users',
    {
      schema: {
        querystring: {
          type: 'object',
          properties: {
            status: { type: 'string', enum: ['all', 'active', 'blocked'], default: 'all' },
            search: { type: 'string', maxLength: 100 },
            limit: { type: 'integer', minimum: 1, maximum: 100, default: 20 },
            offset: { type: 'integer', minimum: 0, default: 0 },
          },
        },
      },
    },
    async (request) => adminUsers.list({ ...request.query, limit: request.query.limit ?? 20, offset: request.query.offset ?? 0 }),
  );

  app.post<{ Params: { id: string }; Body: { blocked: boolean } }>(
    '/users/:id/blocked',
    {
      schema: {
        params: uuidParams,
        body: { type: 'object', required: ['blocked'], additionalProperties: false, properties: { blocked: { type: 'boolean' } } },
      },
    },
    async (request) => adminUsers.setBlocked(request.params.id, request.body.blocked, request.userId as string),
  );

  /** `blockLogin=true` also stops the email and Google account from registering again. */
  app.delete<{ Params: { id: string }; Querystring: { blockLogin: boolean } }>(
    '/users/:id',
    {
      schema: {
        params: uuidParams,
        querystring: { type: 'object', required: ['blockLogin'], properties: { blockLogin: { type: 'boolean' } } },
      },
    },
    async (request, reply) => {
      await adminUsers.remove(request.params.id, request.query.blockLogin, request.userId as string);
      return reply.status(204).send();
    },
  );

  app.get('/blocked-logins', async () => adminUsers.blockedLogins());

  app.delete<{ Params: { id: string } }>('/blocked-logins/:id', { schema: { params: uuidParams } }, async (request, reply) => {
    await adminUsers.allowLogin(request.params.id);
    return reply.status(204).send();
  });

  app.get('/ai/config', async (): Promise<AiConfig> => ({
    enabled: adminQuestions.aiEnabled,
    models: config.geminiModels,
    defaultModel: config.geminiDefaultModel,
    categories: [...AI_CATEGORIES],
    maxPerRequest: AI_MAX_PER_REQUEST,
  }));

  app.get('/questions/stats', async () => adminQuestions.stats());

  app.get<{
    Querystring: { status?: ListFilters['status']; category?: Category; difficulty?: Difficulty; examId?: string; source?: QuestionSource; search?: string; limit?: number; offset?: number };
  }>(
    '/questions',
    {
      schema: {
        querystring: {
          type: 'object',
          properties: {
            status: { type: 'string', enum: ['all', 'active', 'inactive', 'pending'], default: 'all' },
            category: { type: 'string', enum: CATEGORY_ENUM },
            difficulty: { type: 'string', enum: DIFFICULTY_ENUM },
            examId: EXAM_ID,
            source: { type: 'string', enum: ['seed', 'ai', 'manual'] },
            search: { type: 'string', maxLength: 100 },
            limit: { type: 'integer', minimum: 1, maximum: 100, default: 25 },
            offset: { type: 'integer', minimum: 0, default: 0 },
          },
        },
      },
    },
    async (request) => adminQuestions.list({ ...request.query, limit: request.query.limit ?? 25, offset: request.query.offset ?? 0 }),
  );

  app.post<{ Body: GenerateQuestionsRequest }>(
    '/questions/generate',
    {
      config: { rateLimit: { max: 10, timeWindow: '1 minute' } },
      schema: {
        body: {
          type: 'object',
          required: ['category', 'difficulty', 'count'],
          additionalProperties: false,
          properties: {
            category: { type: 'string', enum: CATEGORY_ENUM },
            examId: EXAM_ID,
            difficulty: { type: 'string', enum: DIFFICULTY_ENUM },
            count: { type: 'integer', minimum: 1, maximum: AI_MAX_PER_REQUEST },
            topic: { type: 'string', maxLength: 120 },
            model: { type: 'string', maxLength: 60 },
          },
        },
      },
    },
    async (request) => {
      const model = request.body.model ?? config.geminiDefaultModel;
      if (!config.geminiModels.includes(model)) throw badRequest(`Model must be one of: ${config.geminiModels.join(', ')}.`);
      return adminQuestions.generate(request.body, request.userId as string, model);
    },
  );

  app.post<{ Body: QuestionDraft }>('/questions', { schema: { body: draftSchema } }, async (request, reply) => {
    reply.status(201);
    return adminQuestions.create(request.body, request.userId as string);
  });

  app.put<{ Params: { id: string }; Body: QuestionDraft }>('/questions/:id', { schema: { params: idParams, body: draftSchema } }, async (request) =>
    adminQuestions.update(request.params.id, request.body),
  );

  app.post<{ Body: { category?: Category; examId?: string } }>(
    '/questions/approve-all',
    {
      schema: {
        body: { type: 'object', additionalProperties: false, properties: { category: { type: 'string', enum: CATEGORY_ENUM }, examId: EXAM_ID } },
      },
    },
    async (request) => ({ approved: await adminQuestions.approveAll(request.body.category, request.body.examId) }),
  );

  app.post<{ Params: { id: string } }>('/questions/:id/approve', { schema: { params: idParams } }, async (request) =>
    adminQuestions.approve(request.params.id),
  );

  app.post<{ Params: { id: string }; Body: { active: boolean } }>(
    '/questions/:id/active',
    {
      schema: {
        params: idParams,
        body: { type: 'object', required: ['active'], additionalProperties: false, properties: { active: { type: 'boolean' } } },
      },
    },
    async (request) => adminQuestions.setActive(request.params.id, request.body.active),
  );

  app.delete<{ Params: { id: string } }>('/questions/:id', { schema: { params: idParams } }, async (request, reply) => {
    await adminQuestions.remove(request.params.id);
    return reply.status(204).send();
  });
}
