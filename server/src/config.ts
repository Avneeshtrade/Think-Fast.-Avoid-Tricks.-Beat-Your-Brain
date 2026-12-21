import { existsSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { GAME_RULES } from './shared/rules';

/**
 * Configuration from environment variables. A `.env` file in the server folder
 * is loaded automatically with Node's built-in loader (no dotenv dependency).
 */

const serverRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const envFile = path.join(serverRoot, '.env');
if (existsSync(envFile) && !process.env.DTBY_SKIP_ENV_FILE) {
  process.loadEnvFile(envFile);
}

function intFromEnv(name: string, fallback: number): number {
  const raw = process.env[name];
  if (raw === undefined || raw === '') return fallback;
  const value = Number.parseInt(raw, 10);
  if (!Number.isFinite(value) || value <= 0) throw new Error(`${name} must be a positive integer.`);
  return value;
}

/** Free-tier Gemini text models offered in the admin panel (override with GEMINI_MODELS). */
const DEFAULT_GEMINI_MODELS = ['gemini-3.5-flash-lite', 'gemini-3.8-flash', 'gemini-3.6-flash', 'gemini-3.1-flash-lite'];

/** A number (decimals allowed) within [min, max]; empty means the fallback. */
function numberFromEnv(name: string, fallback: number, min: number, max: number): number {
  const raw = process.env[name];
  if (raw === undefined || raw.trim() === '') return fallback;
  const value = Number(raw);
  if (!Number.isFinite(value) || value < min || value > max) throw new Error(`${name} must be a number from ${min} to ${max}.`);
  return value;
}

function geminiModels(): string[] {
  const list = (process.env.GEMINI_MODELS ?? '')
    .split(',')
    .map((model) => model.trim())
    .filter(Boolean);
  return list.length > 0 ? list : DEFAULT_GEMINI_MODELS;
}

export interface AppConfig {
  nodeEnv: string;
  isProduction: boolean;
  port: number;
  host: string;
  databaseUrl: string;
  jwtSecret: string;
  accessTokenTtlSeconds: number;
  refreshTokenTtlDays: number;
  corsOrigins: string[];
  googleClientId: string | null;
  /** CrazyGames game id; tokens from the CrazyGames SDK must carry this gameId. */
  crazyGamesGameId: string | null;
  /** Development only: accept unverified CrazyGames tokens (e.g. the SDK's localhost demo token). */
  crazyGamesInsecureDevTokens: boolean;
  /** Seconds a player has to answer each question (QUESTION_SECONDS). */
  questionSeconds: number;
  /** Seconds the "Memorize!" screen of every memory question is shown (MEMORIZE_SECONDS). */
  memorizeSeconds: number;
  /** Let players who are not logged in play (their progress stays on their device). */
  allowGuestPlay: boolean;
  /** Allow browser calls from CrazyGames-hosted game files (https://*.crazygames.com). */
  allowCrazyGamesOrigins: boolean;
  serveFrontend: boolean;
  /** Max login/signup attempts per IP per minute. */
  authRateLimitPerMinute: number;
  /** Emails that are automatically given the admin role when they sign in. */
  adminEmails: string[];
  geminiApiKey: string | null;
  geminiModels: string[];
  geminiDefaultModel: string;
  frontendDist: string;
}

export function loadConfig(overrides: Partial<AppConfig> = {}): AppConfig {
  const nodeEnv = process.env.NODE_ENV ?? 'development';
  const isProduction = nodeEnv === 'production';

  let jwtSecret = process.env.JWT_SECRET ?? '';
  if (jwtSecret.length < 32) {
    if (isProduction) throw new Error('JWT_SECRET must be set to at least 32 characters in production.');
    // Development convenience: a random secret means tokens reset on restart.
    jwtSecret = randomBytes(48).toString('base64url');
    if (!overrides.jwtSecret) console.warn('[config] JWT_SECRET missing or too short — using a random development secret.');
  }

  const config: AppConfig = {
    nodeEnv,
    isProduction,
    port: intFromEnv('PORT', 3001),
    host: process.env.HOST ?? '0.0.0.0',
    databaseUrl: process.env.DATABASE_URL ?? 'postgres://postgres:postgres@localhost:5432/dtby',
    jwtSecret,
    accessTokenTtlSeconds: intFromEnv('ACCESS_TOKEN_TTL_SECONDS', 900),
    refreshTokenTtlDays: intFromEnv('REFRESH_TOKEN_TTL_DAYS', 30),
    corsOrigins: (process.env.CORS_ORIGIN ?? 'http://localhost:5173')
      .split(',')
      .map((origin) => origin.trim())
      .filter(Boolean),
    googleClientId: process.env.GOOGLE_CLIENT_ID?.trim() || null,
    crazyGamesGameId: process.env.CRAZYGAMES_GAME_ID?.trim() || null,
    crazyGamesInsecureDevTokens: !isProduction && process.env.CRAZYGAMES_INSECURE_DEV_TOKENS === 'true',
    allowGuestPlay: process.env.ALLOW_GUEST_PLAY !== 'false',
    questionSeconds: numberFromEnv('QUESTION_SECONDS', GAME_RULES.secondsPerQuestion, 3, 120),
    memorizeSeconds: numberFromEnv('MEMORIZE_SECONDS', 5, 1, 30),
    allowCrazyGamesOrigins: process.env.ALLOW_CRAZYGAMES_ORIGINS !== 'false',
    serveFrontend: process.env.SERVE_FRONTEND === 'true',
    authRateLimitPerMinute: intFromEnv('AUTH_RATE_LIMIT_PER_MINUTE', 10),
    adminEmails: (process.env.ADMIN_EMAILS ?? '')
      .split(',')
      .map((email) => email.trim().toLowerCase())
      .filter(Boolean),
    geminiApiKey: process.env.GEMINI_API_KEY?.trim() || null,
    geminiModels: geminiModels(),
    geminiDefaultModel: process.env.GEMINI_MODEL?.trim() || geminiModels()[0],
    // Built frontend to serve when SERVE_FRONTEND=true (default: the sibling dont-trust-your-brain/dist folder).
    frontendDist: process.env.FRONTEND_DIST?.trim()
      ? path.resolve(serverRoot, process.env.FRONTEND_DIST.trim())
      : path.resolve(serverRoot, '..', 'dont-trust-your-brain', 'dist'),
    ...overrides,
  };
  return config;
}
