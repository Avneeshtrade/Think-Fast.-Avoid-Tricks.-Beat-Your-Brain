import type { FastifyInstance } from 'fastify';
import { withTransaction } from '../db/pool';
import { getProfile, resetProgress, saveSettings, toPublicUser, updateDisplayName, cleanDisplayName } from '../services/userService';
import type { Difficulty, Profile, PublicUser, Settings } from '../shared/types';

/** Endpoints for the signed-in player's own profile. All require a valid access token. */
export async function meRoutes(app: FastifyInstance): Promise<void> {
  const { db, tokens } = app.deps;
  app.addHook('preHandler', app.authenticate);

  app.get('/', async (request): Promise<Profile> => getProfile(db, request.userId as string));

  app.patch<{ Body: { displayName: string } }>(
    '/',
    {
      schema: {
        body: {
          type: 'object',
          required: ['displayName'],
          additionalProperties: false,
          properties: { displayName: { type: 'string', minLength: 2, maxLength: 30 } },
        },
      },
    },
    async (request): Promise<{ user: PublicUser; accessToken: string }> => {
      const user = await updateDisplayName(db, request.userId as string, cleanDisplayName(request.body.displayName, ''));
      // Issue a fresh access token so the new name is reflected in its claims.
      const accessToken = await tokens.signAccessToken({ sub: user.id, email: user.email ?? '', name: user.display_name });
      return { user: toPublicUser(user), accessToken };
    },
  );

  app.put<{ Body: Settings }>(
    '/settings',
    {
      schema: {
        body: {
          type: 'object',
          required: ['soundEnabled', 'musicEnabled', 'animationsEnabled', 'difficulty'],
          additionalProperties: false,
          properties: {
            soundEnabled: { type: 'boolean' },
            musicEnabled: { type: 'boolean' },
            animationsEnabled: { type: 'boolean' },
            difficulty: { type: 'string', enum: ['easy', 'medium', 'hard'] satisfies Difficulty[] },
          },
        },
      },
    },
    async (request): Promise<Settings> => saveSettings(db, request.userId as string, request.body),
  );

  app.delete('/progress', async (request): Promise<Profile> => {
    const userId = request.userId as string;
    await withTransaction(db, (client) => resetProgress(client, userId));
    return getProfile(db, userId);
  });
}
