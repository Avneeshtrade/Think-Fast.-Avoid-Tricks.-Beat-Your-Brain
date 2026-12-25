/**
 * Types shared by the frontend (React + Phaser) and the backend (Fastify + PostgreSQL).
 * Anything sent over the API is described here, so both sides always agree.
 */

// ---------------------------------------------------------------------------
// Questions
// ---------------------------------------------------------------------------

export type Category =
  | 'math'
  | 'logic'
  | 'visual'
  | 'memory'
  | 'knowledge'
  | 'word'
  | 'illusion'
  | 'unexpected'
  | 'science'
  | 'history'
  | 'geography'
  | 'sports'
  | 'technology'
  | 'entertainment'
  | 'nature'
  | 'food'
  /** Belongs to one exam or subject (see exams.ts); never part of a normal round. */
  | 'exam';

export type Difficulty = 'easy' | 'medium' | 'hard';

export type ColorName = 'red' | 'blue' | 'green' | 'yellow' | 'purple' | 'orange' | 'cyan' | 'white' | 'pink';

export type ShapeKind = 'circle' | 'square' | 'triangle' | 'star';

export interface ShapeItem {
  shape: ShapeKind;
  color: ColorName;
}

/** Optional picture drawn by Phaser above the question text (no image files). */
export type QuestionVisual =
  | { kind: 'shapes'; shapes: ShapeItem[] }
  | { kind: 'oddOneOut'; base: string; odd: string; rows: number; cols: number; oddIndex: number }
  | { kind: 'text'; lines: string[] }
  | { kind: 'stroop'; word: string; ink: ColorName }
  /** Müller-Lyer arrows. bottomScale = 1 means both shafts are identical. */
  | { kind: 'mullerLyer'; bottomScale: number }
  /** Ebbinghaus circles. rightScale = 1 means both centre circles are identical. */
  | { kind: 'ebbinghaus'; rightScale: number }
  | { kind: 'ponzo' }
  | { kind: 'verticalHorizontal' }
  | { kind: 'contrast' }
  | { kind: 'scintillatingGrid' }
  | { kind: 'cafeWall' };

/** Content flashed before the question appears (memory challenges). */
export interface MemorizeStep {
  content: string;
  durationMs: number;
}

/** A full question, as stored in PostgreSQL. Only the server ever holds the answer key before answering. */
export interface Question {
  id: string;
  category: Category;
  difficulty: Difficulty;
  text: string;
  options: [string, string, string, string];
  correctAnswer: string;
  explanation: string;
  visual?: QuestionVisual;
  memorize?: MemorizeStep;
  /** Exam questions only: the exam (id in exams.ts) and its section. */
  examId?: string;
  section?: string;
}

/** What the browser receives during a round: the question without its answer or explanation. */
export type PublicQuestion = Omit<Question, 'correctAnswer' | 'explanation'>;

// ---------------------------------------------------------------------------
// Game session
// ---------------------------------------------------------------------------

export type GameMode = 'classic' | 'daily' | 'exam';

export interface GameSessionStart {
  sessionId: string;
  mode: GameMode;
  difficulty: Difficulty;
  dateKey: string | null;
  /** Categories the player picked, or null when the round uses all of them. */
  categories: Category[] | null;
  /** Exam being tested (exam mode only). */
  examId: string | null;
  secondsPerQuestion: number;
  questions: PublicQuestion[];
}

export interface AnswerSubmission {
  questionId: string;
  /** null = timed out */
  selected: string | null;
  responseTimeMs: number | null;
}

/** Server verdict for one answer. */
export interface AnswerFeedback {
  questionId: string;
  isCorrect: boolean;
  timedOut: boolean;
  correctAnswer: string;
  explanation: string;
  pointsAwarded: number;
  basePoints: number;
  bonusPoints: number;
  score: number;
  streak: number;
}

export interface GameLaunchOptions {
  session: GameSessionStart;
  animationsEnabled: boolean;
}

export type GamePhase = 'intro' | 'memorize' | 'question' | 'checking' | 'feedback' | 'complete';

export interface HudState {
  questionNumber: number;
  totalQuestions: number;
  score: number;
  streak: number;
  category: Category | null;
  difficulty: Difficulty | null;
  phase: GamePhase;
}

export interface AnswerRecord {
  question: Question;
  /** The option the player selected, or null on timeout. */
  selected: string | null;
  isCorrect: boolean;
  responseTimeMs: number | null;
  pointsAwarded: number;
}

export interface GameResult {
  sessionId: string;
  mode: GameMode;
  difficulty: Difficulty;
  dateKey: string | null;
  score: number;
  correct: number;
  incorrect: number;
  unanswered: number;
  totalQuestions: number;
  accuracy: number;
  highestStreak: number;
  averageResponseMs: number | null;
  answers: AnswerRecord[];
  completedAt: number;
  /** Exam mode only. */
  exam?: ExamReport;
}

/** How a player is doing on one exam. */
export interface ExamReport {
  examId: string;
  /** This test, per section. */
  sections: { name: string; correct: number; total: number }[];
  /** Tests finished for this exam, including this one. */
  testsTaken: number;
  /** Average accuracy (%) of the most recent tests, including this one. */
  recentAccuracy: number;
}

export type SoundEffect =
  | 'click'
  | 'correct'
  | 'wrong'
  | 'timeout'
  | 'tick'
  | 'bonus'
  | 'start'
  | 'complete'
  | 'achievement';

/** Callbacks Phaser uses to talk to React. Stored in the Phaser registry. */
export interface GameCallbacks {
  onReady: () => void;
  onHudUpdate: (hud: HudState) => void;
  onTimerTick: (secondsLeft: number, totalSeconds: number) => void;
  onSound: (effect: SoundEffect) => void;
  /** Sends an answer to the backend and resolves with the verdict. */
  submitAnswer: (submission: AnswerSubmission) => Promise<AnswerFeedback>;
  /** All questions answered; React finalises the session with the backend. */
  onComplete: () => void;
  onError: (message: string) => void;
}

// ---------------------------------------------------------------------------
// Player profile
// ---------------------------------------------------------------------------

export interface Settings {
  soundEnabled: boolean;
  musicEnabled: boolean;
  animationsEnabled: boolean;
  difficulty: Difficulty;
}

export interface PlayerStats {
  gamesPlayed: number;
  highestScore: number;
  totalCorrect: number;
  /** Questions where the player picked an option (excludes timeouts). */
  totalAnswered: number;
  /** Every question presented, including timeouts. */
  totalQuestionsPlayed: number;
  bestStreak: number;
  /** Consecutive games won (accuracy >= winAccuracy). */
  consecutiveWins: number;
  totalAchievements: number;
}

export type AchievementId =
  | 'first_game'
  | 'perfect_score'
  | 'speed_master'
  | 'brain_champion'
  | 'three_wins'
  | 'hundred_questions'
  | 'daily_devotee';

export const ACHIEVEMENT_IDS: readonly AchievementId[] = [
  'first_game',
  'perfect_score',
  'speed_master',
  'brain_champion',
  'three_wins',
  'hundred_questions',
  'daily_devotee',
];

/** Map of achievement id -> unlock timestamp (ms). */
export type UnlockedAchievements = Partial<Record<AchievementId, number>>;

export interface DailyChallengeRecord {
  dateKey: string;
  completed: boolean;
  bestScore: number;
  lastScore: number;
  attempts: number;
}

// ---------------------------------------------------------------------------
// Auth & API payloads
// ---------------------------------------------------------------------------

export type UserRole = 'player' | 'admin';

export interface PublicUser {
  id: string;
  role: UserRole;
  email: string;
  displayName: string;
  avatarUrl: string | null;
  hasPassword: boolean;
  hasGoogle: boolean;
  createdAt: string;
}

export interface AuthResponse {
  accessToken: string;
  /** Seconds until the access token expires. */
  expiresIn: number;
  user: PublicUser;
}

export interface AuthConfig {
  googleClientId: string | null;
  /** Seconds to answer each question (set by an admin, else QUESTION_SECONDS). */
  secondsPerQuestion: number;
  /** Seconds the memorize screen is shown (set by an admin, else MEMORIZE_SECONDS). */
  memorizeSeconds: number;
}

export interface Profile {
  user: PublicUser;
  settings: Settings;
  stats: PlayerStats;
  bestScore: number;
  achievements: UnlockedAchievements;
  daily: DailyChallengeRecord | null;
}

export interface GameCompletion {
  result: GameResult;
  newAchievements: AchievementId[];
  previousBest: number;
  isNewBest: boolean;
  profile: Profile;
}

export interface LeaderboardEntry {
  rank: number;
  userId: string;
  displayName: string;
  avatarUrl: string | null;
  score: number;
  isMe: boolean;
}

export interface LeaderboardResponse {
  scope: 'all' | 'daily';
  dateKey: string | null;
  entries: LeaderboardEntry[];
  me: LeaderboardEntry | null;
}

export interface ApiErrorBody {
  error: string;
  message: string;
  details?: unknown;
}

// ---------------------------------------------------------------------------
// Admin: question management & AI generation
// ---------------------------------------------------------------------------

/** Round timing an admin can change while the game is live. */
export interface GameTiming {
  /** Seconds to answer each question. */
  questionSeconds: number;
  /** Seconds the memorize screen is shown. */
  memorizeSeconds: number;
}

export type QuestionSource = 'seed' | 'ai' | 'manual';
export type ReviewStatus = 'pending' | 'approved';

/** Editable fields of a question (used for manual create and edits). */
export interface QuestionDraft {
  category: Category;
  difficulty: Difficulty;
  text: string;
  options: [string, string, string, string];
  correctAnswer: string;
  explanation: string;
  memorize?: MemorizeStep | null;
}

export interface AdminQuestion extends Question {
  source: QuestionSource;
  reviewStatus: ReviewStatus;
  isActive: boolean;
  aiModel: string | null;
  createdAt: string;
  updatedAt: string;
  timesPlayed: number;
  /** Percentage of plays answered correctly, null if never played. */
  correctRate: number | null;
}

export interface AdminQuestionList {
  items: AdminQuestion[];
  total: number;
}

export interface AdminQuestionStats {
  total: number;
  active: number;
  pending: number;
  bySource: Record<QuestionSource, number>;
  byCategory: Record<Category, number>;
  /** Active + pending questions per category and difficulty (used to fill gaps with AI). */
  coverage: Record<Category, Record<Difficulty, number>>;
  /** Active + pending questions per exam id. Exams without questions are left out. */
  exams: Record<string, number>;
}

export interface AiConfig {
  enabled: boolean;
  models: string[];
  defaultModel: string;
  /** Categories the AI can generate (picture-based categories are hand-made). */
  categories: Category[];
  /** Questions per Gemini request; larger runs are split into batches. */
  maxPerRequest: number;
}

export interface GenerateQuestionsRequest {
  category: Category;
  /** Needed when the category is 'exam'. */
  examId?: string;
  /** Not used for exams: each batch mixes difficulties. */
  difficulty: Difficulty;
  count: number;
  topic?: string;
  model?: string;
}

export interface GenerateQuestionsResponse {
  model: string;
  created: AdminQuestion[];
  rejected: { text: string; reason: string }[];
}

// ---------------------------------------------------------------------------
// Admin: user accounts
// ---------------------------------------------------------------------------

export interface AdminUser {
  id: string;
  email: string;
  displayName: string;
  avatarUrl: string | null;
  role: UserRole;
  isBlocked: boolean;
  createdAt: string;
  lastLoginAt: string | null;
  gamesPlayed: number;
  bestScore: number;
}

export interface AdminUserList {
  items: AdminUser[];
  total: number;
}

/** A deleted account whose email may not register again. */
export interface BlockedLogin {
  id: string;
  email: string;
  blockedAt: string;
}
