import { loadConfig } from './config';
import { createPool } from './db/pool';
import { runMigrations } from './db/migrate';
import { seedQuestions } from './db/seed';
import { buildApp } from './app';

/**
 * Server entry point.
 * On start it applies pending migrations and upserts the question bank
 * (disable with DB_AUTO_SETUP=false), then starts listening.
 */
async function main(): Promise<void> {
  const config = loadConfig();
  const db = createPool(config.databaseUrl);

  try {
    await db.query('SELECT 1');
  } catch (error) {
    console.error(`[server] Cannot connect to PostgreSQL at ${redact(config.databaseUrl)}.`);
    console.error('          Check DATABASE_URL in server/.env and that PostgreSQL is running.');
    throw error;
  }

  if (process.env.DB_AUTO_SETUP !== 'false') {
    await runMigrations(db);
    await seedQuestions(db);
  }

  const app = await buildApp({ config, db });

  const shutdown = async (signal: string): Promise<void> => {
    app.log.info(`${signal} received, shutting down`);
    await app.close();
    await db.end();
    process.exit(0);
  };
  process.once('SIGINT', () => void shutdown('SIGINT'));
  process.once('SIGTERM', () => void shutdown('SIGTERM'));

  await app.listen({ port: config.port, host: config.host });
  if (!config.googleClientId) app.log.warn('GOOGLE_CLIENT_ID is not set — "Sign in with Google" is disabled.');
  if (!config.geminiApiKey) app.log.warn('GEMINI_API_KEY is not set — AI question generation is disabled.');
  if (config.adminEmails.length === 0) app.log.info('ADMIN_EMAILS is empty — use "npm run make-admin -- <email>" to create an admin.');
}

function redact(url: string): string {
  return url.replace(/\/\/([^:]+):[^@]+@/, '//$1:****@');
}

main().catch((error: unknown) => {
  console.error('[server] failed to start:', error);
  process.exit(1);
});
