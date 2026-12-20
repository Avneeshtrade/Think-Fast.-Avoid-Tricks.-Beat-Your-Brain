import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadConfig } from '../config';
import { QUESTION_BANK } from '../data/questions';
import { createPool, withTransaction, type Db } from './pool';

/**
 * Upserts the built-in question bank into the `questions` table.
 * Safe to run repeatedly: existing rows are updated (unless an admin edited them), nothing is deleted.
 * (To retire a question, set is_active = false in the database.)
 */
export async function seedQuestions(pool: Db, log: (message: string) => void = console.log): Promise<number> {
  await withTransaction(pool, async (client) => {
    for (const q of QUESTION_BANK) {
      await client.query(
        `INSERT INTO questions (id, category, difficulty, text, options, correct_answer, explanation, visual, memorize)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
         ON CONFLICT (id) DO UPDATE SET
           category = EXCLUDED.category,
           difficulty = EXCLUDED.difficulty,
           text = EXCLUDED.text,
           options = EXCLUDED.options,
           correct_answer = EXCLUDED.correct_answer,
           explanation = EXCLUDED.explanation,
           visual = EXCLUDED.visual,
           memorize = EXCLUDED.memorize,
           updated_at = now()
         WHERE NOT questions.edited_by_admin`,
        [
          q.id,
          q.category,
          q.difficulty,
          q.text,
          JSON.stringify(q.options),
          q.correctAnswer,
          q.explanation,
          q.visual ? JSON.stringify(q.visual) : null,
          q.memorize ? JSON.stringify(q.memorize) : null,
        ],
      );
    }
  });
  log(`[seed] upserted ${QUESTION_BANK.length} questions`);
  return QUESTION_BANK.length;
}

// CLI: npm run db:seed
if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const config = loadConfig();
  const pool = createPool(config.databaseUrl);
  seedQuestions(pool)
    .catch((error: unknown) => {
      console.error('[seed] failed:', error);
      process.exitCode = 1;
    })
    .finally(() => pool.end());
}
