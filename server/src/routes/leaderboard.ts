import type { FastifyInstance } from 'fastify';
import { getLeaderboard } from '../services/leaderboardService';
import { resolveDailyDateKey } from '../services/gameService';
import type { LeaderboardResponse } from '../shared/types';

/** Public leaderboard. If an access token is sent, the caller's own rank is included. */
export async function leaderboardRoutes(app: FastifyInstance): Promise<void> {
  const { db } = app.deps;

  app.get<{ Querystring: { scope?: 'all' | 'daily'; date?: string; limit?: number } }>(
    '/',
    {
      preHandler: app.optionalAuth,
      schema: {
        querystring: {
          type: 'object',
          properties: {
            scope: { type: 'string', enum: ['all', 'daily'], default: 'all' },
            date: { type: 'string', pattern: '^\\d{4}-\\d{2}-\\d{2}$' },
            limit: { type: 'integer', minimum: 1, maximum: 100, default: 20 },
          },
        },
      },
    },
    async (request): Promise<LeaderboardResponse> => {
      const scope = request.query.scope ?? 'all';
      const dateKey = scope === 'daily' ? resolveDailyDateKey(request.query.date) : null;
      return getLeaderboard(db, scope, dateKey, request.query.limit ?? 20, request.userId);
    },
  );
}
