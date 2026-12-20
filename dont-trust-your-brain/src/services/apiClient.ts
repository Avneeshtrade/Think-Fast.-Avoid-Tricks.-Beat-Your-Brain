import type {
  AdminQuestion,
  AdminQuestionList,
  AdminQuestionStats,
  AiConfig,
  AnswerFeedback,
  AnswerSubmission,
  ApiErrorBody,
  AuthConfig,
  AuthResponse,
  Category,
  Difficulty,
  GameCompletion,
  GenerateQuestionsRequest,
  GenerateQuestionsResponse,
  QuestionDraft,
  QuestionSource,
  GameMode,
  GameSessionStart,
  LeaderboardResponse,
  Profile,
  PublicUser,
  Settings,
} from '../game/types/game.types';

/**
 * Typed client for the backend API.
 *
 * - The JWT access token lives only in memory (never in LocalStorage).
 * - The refresh token is an httpOnly cookie the browser sends to /api/auth automatically.
 * - On a 401 the client refreshes the access token once (single-flight) and retries.
 */

const API_BASE = `${(import.meta.env.VITE_API_URL ?? '').replace(/\/$/, '')}/api`;
const REQUEST_TIMEOUT_MS = 15_000;

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }

  get isNetworkError(): boolean {
    return this.status === 0;
  }
}

let accessToken: string | null = null;
let refreshInFlight: Promise<AuthResponse | null> | null = null;
let authLostHandler: (() => void) | null = null;
/** How to get a new access token after a 401. Default: the refresh cookie. CrazyGames: a fresh SDK token. */
let reauthenticate: () => Promise<AuthResponse | null> = () => refreshSession();

export function setReauthenticator(fn: (() => Promise<AuthResponse | null>) | null): void {
  reauthenticate = fn ?? (() => refreshSession());
}

export function setAccessToken(token: string | null): void {
  accessToken = token;
}

export function hasAccessToken(): boolean {
  return accessToken !== null;
}

/** Called when the session cannot be refreshed (logged out elsewhere, expired). */
export function onAuthLost(handler: (() => void) | null): void {
  authLostHandler = handler;
}

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
  /** Attach the access token and retry once after refreshing on 401. */
  auth?: boolean;
  headers?: Record<string, string>;
}

async function rawFetch(path: string, options: RequestOptions): Promise<Response> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  const headers: Record<string, string> = { Accept: 'application/json', ...options.headers };
  if (options.body !== undefined) headers['Content-Type'] = 'application/json';
  if (options.auth && accessToken) headers.Authorization = `Bearer ${accessToken}`;
  try {
    return await fetch(`${API_BASE}${path}`, {
      method: options.method ?? 'GET',
      headers,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
      credentials: 'include',
      signal: controller.signal,
    });
  } catch (error) {
    const timedOut = error instanceof DOMException && error.name === 'AbortError';
    throw new ApiError(0, 'network', timedOut ? 'The server took too long to respond.' : 'Cannot reach the game server. Check your connection.');
  } finally {
    window.clearTimeout(timer);
  }
}

async function parse<T>(response: Response): Promise<T> {
  if (response.status === 204) return undefined as T;
  const text = await response.text();
  let data: unknown = null;
  if (text) {
    try {
      data = JSON.parse(text) as unknown;
    } catch {
      data = null;
    }
  }
  if (!response.ok) {
    const body = (data ?? {}) as Partial<ApiErrorBody>;
    throw new ApiError(response.status, body.error ?? 'error', body.message ?? `Request failed (${response.status}).`);
  }
  return data as T;
}

async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  let response = await rawFetch(path, options);
  if (response.status === 401 && options.auth) {
    const refreshed = await reauthenticate();
    if (refreshed) {
      response = await rawFetch(path, options);
    } else {
      authLostHandler?.();
    }
  }
  return parse<T>(response);
}

/** Exchanges the refresh cookie for a new access token. Resolves null when not logged in. */
export function refreshSession(): Promise<AuthResponse | null> {
  refreshInFlight ??= (async () => {
    try {
      const response = await rawFetch('/auth/refresh', { method: 'POST', headers: { 'X-Requested-With': 'dtby' } });
      if (response.status === 401) {
        accessToken = null;
        return null;
      }
      const auth = await parse<AuthResponse>(response);
      accessToken = auth.accessToken;
      return auth;
    } finally {
      refreshInFlight = null;
    }
  })();
  return refreshInFlight;
}

async function authRequest(path: string, body: unknown): Promise<AuthResponse> {
  const auth = await request<AuthResponse>(path, { method: 'POST', body });
  accessToken = auth.accessToken;
  return auth;
}

export const api = {
  // ---- Auth ----
  authConfig: () => request<AuthConfig>('/auth/config'),
  signup: (email: string, password: string, displayName: string) => authRequest('/auth/signup', { email, password, displayName }),
  login: (email: string, password: string) => authRequest('/auth/login', { email, password }),
  google: (credential: string) => authRequest('/auth/google', { credential }),
  /** Exchanges a CrazyGames SDK user token for a session of the linked game account. */
  crazygames: (token: string) => authRequest('/auth/crazygames', { token }),
  logout: async (): Promise<void> => {
    try {
      await request<void>('/auth/logout', { method: 'POST', headers: { 'X-Requested-With': 'dtby' } });
    } finally {
      accessToken = null;
    }
  },

  // ---- Profile ----
  getProfile: () => request<Profile>('/me', { auth: true }),
  updateDisplayName: async (displayName: string): Promise<PublicUser> => {
    const result = await request<{ user: PublicUser; accessToken: string }>('/me', { method: 'PATCH', body: { displayName }, auth: true });
    accessToken = result.accessToken;
    return result.user;
  },
  saveSettings: (settings: Settings) => request<Settings>('/me/settings', { method: 'PUT', body: settings, auth: true }),
  resetProgress: () => request<Profile>('/me/progress', { method: 'DELETE', auth: true }),

  // ---- Games ----
  startGame: (mode: GameMode, difficulty: Difficulty, dateKey: string) =>
    request<GameSessionStart>('/games', { method: 'POST', body: { mode, difficulty, dateKey }, auth: true }),
  submitAnswer: (sessionId: string, submission: AnswerSubmission) =>
    request<AnswerFeedback>(`/games/${sessionId}/answers`, { method: 'POST', body: submission, auth: true }),
  completeGame: (sessionId: string) => request<GameCompletion>(`/games/${sessionId}/complete`, { method: 'POST', auth: true }),
  abandonGame: (sessionId: string) => request<void>(`/games/${sessionId}/abandon`, { method: 'POST', auth: true }),

  // ---- Admin (requires the admin role) ----
  admin: {
    aiConfig: () => request<AiConfig>('/admin/ai/config', { auth: true }),
    stats: () => request<AdminQuestionStats>('/admin/questions/stats', { auth: true }),
    list: (filters: { status?: string; category?: Category | ''; source?: QuestionSource | ''; search?: string; limit?: number; offset?: number }) => {
      const params = new URLSearchParams();
      for (const [key, value] of Object.entries(filters)) {
        if (value !== undefined && value !== '') params.set(key, String(value));
      }
      return request<AdminQuestionList>(`/admin/questions?${params.toString()}`, { auth: true });
    },
    generate: (body: GenerateQuestionsRequest) =>
      request<GenerateQuestionsResponse>('/admin/questions/generate', { method: 'POST', body, auth: true }),
    create: (draft: QuestionDraft) => request<AdminQuestion>('/admin/questions', { method: 'POST', body: draft, auth: true }),
    update: (id: string, draft: QuestionDraft) =>
      request<AdminQuestion>(`/admin/questions/${encodeURIComponent(id)}`, { method: 'PUT', body: draft, auth: true }),
    approve: (id: string) => request<AdminQuestion>(`/admin/questions/${encodeURIComponent(id)}/approve`, { method: 'POST', auth: true }),
    setActive: (id: string, active: boolean) =>
      request<AdminQuestion>(`/admin/questions/${encodeURIComponent(id)}/active`, { method: 'POST', body: { active }, auth: true }),
    remove: (id: string) => request<void>(`/admin/questions/${encodeURIComponent(id)}`, { method: 'DELETE', auth: true }),
  },

  // ---- Leaderboard (public; includes "me" when logged in) ----
  leaderboard: (scope: 'all' | 'daily', dateKey?: string) =>
    request<LeaderboardResponse>(`/leaderboard?scope=${scope}${dateKey ? `&date=${dateKey}` : ''}&limit=20`, { auth: true }),
};
