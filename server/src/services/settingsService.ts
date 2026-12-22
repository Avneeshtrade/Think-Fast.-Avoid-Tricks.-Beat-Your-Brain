import type { Db } from '../db/pool';
import type { GameTiming } from '../shared/types';

/** Round timing: the values saved by an admin, or the environment's defaults until then. */
export class SettingsService {
  private readonly db: Db;
  private readonly defaults: GameTiming;

  constructor(db: Db, defaults: GameTiming) {
    this.db = db;
    this.defaults = defaults;
  }

  /** Read fresh every time, so a change applies at once on every server instance. */
  async getTiming(): Promise<GameTiming> {
    const { rows } = await this.db.query<{ question_seconds: number; memorize_seconds: number }>(
      'SELECT question_seconds, memorize_seconds FROM game_settings',
    );
    return rows[0] ? { questionSeconds: rows[0].question_seconds, memorizeSeconds: rows[0].memorize_seconds } : { ...this.defaults };
  }

  async saveTiming(timing: GameTiming, adminId: string): Promise<GameTiming> {
    await this.db.query(
      `INSERT INTO game_settings (question_seconds, memorize_seconds, updated_by) VALUES ($1, $2, $3)
       ON CONFLICT (id) DO UPDATE SET question_seconds = EXCLUDED.question_seconds, memorize_seconds = EXCLUDED.memorize_seconds,
         updated_by = EXCLUDED.updated_by, updated_at = now()`,
      [timing.questionSeconds, timing.memorizeSeconds, adminId],
    );
    return this.getTiming();
  }
}
