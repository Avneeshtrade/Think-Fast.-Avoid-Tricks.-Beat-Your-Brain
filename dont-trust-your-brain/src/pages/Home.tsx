import { BarChart3, BookOpen, ShieldCheck, Brain, CalendarDays, Gamepad2, LogIn, LogOut, Play, Settings as SettingsIcon, Trophy } from 'lucide-react';
import { AchievementIcon } from '../components/AchievementIcon';
import { DIFFICULTY_LABELS } from '../game/config/gameConfig';
import type { DailyChallengeRecord, PlayerStats, PublicUser, Settings, UnlockedAchievements } from '../game/types/game.types';
import { ACHIEVEMENTS } from '../services/progressService';
import { calculateAccuracy, formatNumber } from '../utils/helpers';

interface HomeProps {
  user: PublicUser | null;
  platform: 'crazygames' | 'web';
  /** False on CrazyGames when accounts are not available on that site. */
  canLogin: boolean;
  allowGuestPlay: boolean;
  authLoading: boolean;
  starting: boolean;
  bestScore: number;
  stats: PlayerStats;
  achievements: UnlockedAchievements;
  settings: Settings;
  daily: DailyChallengeRecord | null;
  isDailyCompletedToday: boolean;
  onStart: () => void;
  onDaily: () => void;
  onHowToPlay: () => void;
  onSettings: () => void;
  onLeaderboard: () => void;
  onLogin: () => void;
  onLogout: () => void;
  onAdmin: () => void;
}

export function Home({
  user,
  platform,
  canLogin,
  allowGuestPlay,
  authLoading,
  starting,
  bestScore,
  stats,
  achievements,
  settings,
  daily,
  isDailyCompletedToday,
  onStart,
  onDaily,
  onHowToPlay,
  onSettings,
  onLeaderboard,
  onLogin,
  onLogout,
  onAdmin,
}: HomeProps) {
  const unlockedCount = ACHIEVEMENTS.filter((a) => achievements[a.id]).length;
  const onCrazyGames = platform === 'crazygames';
  const lifetimeAccuracy = calculateAccuracy(stats.totalCorrect, stats.totalQuestionsPlayed);

  return (
    <main className="page home">
      <div className="account-bar">
        {authLoading ? (
          <span className="account-bar__loading">Signing in…</span>
        ) : user ? (
          <>
            {user.role === 'admin' && (
              <button type="button" className="btn btn--ghost btn--small" onClick={onAdmin}>
                <ShieldCheck size={18} aria-hidden="true" /> Admin
              </button>
            )}
            <span className="account-chip" title={user.email ?? user.displayName}>
              {user.avatarUrl ? (
                <img src={user.avatarUrl} alt="" referrerPolicy="no-referrer" />
              ) : (
                <span className="account-chip__initial" aria-hidden="true">{user.displayName.charAt(0).toUpperCase()}</span>
              )}
              <span>{user.displayName}</span>
            </span>
            {/* CrazyGames rule: no in-game logout (players log out on CrazyGames itself). */}
            {!onCrazyGames && (
              <button type="button" className="icon-button" onClick={onLogout} aria-label="Log out" title="Log out">
                <LogOut size={18} />
              </button>
            )}
          </>
        ) : canLogin ? (
          // Top-right, small, never blocking play (CrazyGames rule for the login button).
          <button type="button" className="btn btn--ghost btn--small" onClick={onLogin}>
            <LogIn size={18} aria-hidden="true" /> {onCrazyGames ? 'Login with CrazyGames' : 'Log in / Sign up'}
          </button>
        ) : null}
      </div>

      <section className="hero">
        <div className="logo" aria-hidden="true">
          <Brain size={56} strokeWidth={1.6} />
        </div>
        <h1 className="title">
          <span>Don&apos;t Trust</span>
          <span className="title__accent">Your Brain</span>
        </h1>
        <p className="tagline">Think Fast. Avoid Tricks. Beat Your Brain.</p>
      </section>

      <nav className="menu" aria-label="Main menu">
        <button type="button" className="btn btn--primary btn--large" onClick={onStart} disabled={starting}>
          {starting ? <span className="spinner spinner--small" aria-hidden="true" /> : <Play size={22} aria-hidden="true" />}
          {starting ? 'Loading questions…' : 'Start Game'}
          <span className="btn__hint">{DIFFICULTY_LABELS[settings.difficulty]}</span>
        </button>
        <button type="button" className="btn btn--secondary" onClick={onDaily} disabled={starting}>
          <CalendarDays size={20} aria-hidden="true" /> Daily Challenge
          <span className="btn__hint">
            {isDailyCompletedToday && daily ? `Done • best ${formatNumber(daily.bestScore)}` : 'New today'}
          </span>
        </button>
        <div className="menu__row menu__row--three">
          <button type="button" className="btn btn--ghost" onClick={onHowToPlay}>
            <BookOpen size={20} aria-hidden="true" /> How To Play
          </button>
          <button type="button" className="btn btn--ghost" onClick={onLeaderboard}>
            <BarChart3 size={20} aria-hidden="true" /> Leaderboard
          </button>
          <button type="button" className="btn btn--ghost" onClick={onSettings}>
            <SettingsIcon size={20} aria-hidden="true" /> Settings
          </button>
        </div>
        {!user && !authLoading && (
          <p className="muted menu__note">
            {allowGuestPlay
              ? canLogin
                ? 'Playing as a guest — progress is saved on this device. Log in to keep it on your account.'
                : 'Playing as a guest — progress is saved on this device.'
              : 'Log in or sign up to play — your scores are saved to your account.'}
          </p>
        )}
      </nav>

      <section className="stats-grid" aria-label="Your progress">
        <div className="stat-tile">
          <Trophy size={20} aria-hidden="true" />
          <span className="stat-tile__value">{formatNumber(bestScore)}</span>
          <span className="stat-tile__label">Best score</span>
        </div>
        <div className="stat-tile">
          <Gamepad2 size={20} aria-hidden="true" />
          <span className="stat-tile__value">{formatNumber(stats.gamesPlayed)}</span>
          <span className="stat-tile__label">Games played</span>
        </div>
        <div className="stat-tile">
          <Brain size={20} aria-hidden="true" />
          <span className="stat-tile__value">{stats.gamesPlayed > 0 ? `${lifetimeAccuracy}%` : '—'}</span>
          <span className="stat-tile__label">Accuracy</span>
        </div>
      </section>

      <section className="achievements-summary" aria-label="Achievements">
        <div className="section-title">
          <h2>Achievements</h2>
          <span>
            {unlockedCount}/{ACHIEVEMENTS.length}
          </span>
        </div>
        {stats.gamesPlayed === 0 ? (
          <p className="empty-state">
            {user || allowGuestPlay
              ? 'No games yet — your brain is waiting. Finish a round to start unlocking badges.'
              : 'Sign in to track achievements across devices.'}
          </p>
        ) : null}
        <ul className="badge-list">
          {ACHIEVEMENTS.map((achievement) => {
            const unlocked = Boolean(achievements[achievement.id]);
            return (
              <li
                key={achievement.id}
                className={`badge ${unlocked ? 'badge--unlocked' : ''}`}
                title={`${achievement.title}: ${achievement.description}`}
              >
                <AchievementIcon id={achievement.id} size={18} />
                <span>{achievement.title}</span>
                <span className="sr-only">{unlocked ? '(unlocked)' : '(locked)'}</span>
              </li>
            );
          })}
        </ul>
      </section>
    </main>
  );
}
