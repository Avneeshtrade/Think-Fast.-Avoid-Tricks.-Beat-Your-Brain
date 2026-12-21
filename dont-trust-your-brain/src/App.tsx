import { Suspense, lazy, useCallback, useEffect, useState, type ReactNode } from 'react';
import { X } from 'lucide-react';
import { useAuth } from './hooks/useAuth';
import { useGame } from './hooks/useGame';
import { Admin } from './pages/Admin';
import { Auth } from './pages/Auth';
import { Home } from './pages/Home';
import { HowToPlay } from './pages/HowToPlay';
import { Leaderboard } from './pages/Leaderboard';
import { Result } from './pages/Result';
import { Settings } from './pages/Settings';
import type { GameMode } from './game/types/game.types';
import { audioService } from './services/audioService';
import * as crazygames from './platform/crazygames';

// Phaser (~1 MB) is only downloaded when the player first starts a round.
const Game = lazy(() => import('./pages/Game'));

type Page = 'home' | 'game' | 'result' | 'how-to-play' | 'settings' | 'leaderboard' | 'auth' | 'admin';
const PAGES: readonly Page[] = ['home', 'game', 'result', 'how-to-play', 'settings', 'leaderboard', 'auth', 'admin'];

function pageFromHash(): Page {
  const value = window.location.hash.replace(/^#\/?/, '');
  const page = PAGES.find((p) => p === value);
  // A refresh during a game or on the result screen has no live session: go home.
  if (!page || page === 'game' || page === 'result') return 'home';
  return page;
}

/**
 * Application shell: hash-based navigation (so the browser Back button works),
 * authentication state and game state.
 */
export default function App() {
  const auth = useAuth();
  const game = useGame(auth.user, auth.status, auth.allowGuestPlay);
  const onCrazyGames = auth.platform === 'crazygames';
  const [page, setPage] = useState<Page>(() => pageFromHash());

  const navigate = useCallback((next: Page, replace = false) => {
    setPage(next);
    const hash = next === 'home' ? '#/' : `#/${next}`;
    if (replace) window.history.replaceState(null, '', hash);
    else window.history.pushState(null, '', hash);
    window.scrollTo({ top: 0 });
  }, []);

  useEffect(() => {
    const onPop = (): void => setPage(pageFromHash());
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  // Unlock Web Audio on the first user interaction (required by mobile browsers).
  useEffect(() => {
    const unlock = (): void => audioService.unlock();
    window.addEventListener('pointerdown', unlock);
    window.addEventListener('keydown', unlock);
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
  }, []);

  // Prefetch the game chunk once the home screen is idle so the first Start is instant.
  useEffect(() => {
    const id = window.setTimeout(() => {
      void import('./pages/Game').catch(() => undefined);
    }, 2500);
    return () => window.clearTimeout(id);
  }, []);

  useEffect(() => {
    const onClick = (event: MouseEvent): void => {
      if (event.target instanceof Element && event.target.closest('button')) audioService.play('click');
    };
    document.addEventListener('click', onClick);
    return () => document.removeEventListener('click', onClick);
  }, []);

  // If the session is lost while on a page that needs it, go home (only when guests cannot play).
  useEffect(() => {
    if (!auth.allowGuestPlay && auth.status === 'anonymous' && (page === 'game' || page === 'result')) navigate('home', true);
  }, [auth.status, auth.allowGuestPlay, page, navigate]);

  // CrazyGames: report when the player is actually playing a round.
  useEffect(() => {
    if (page === 'game' && game.launch) crazygames.gameplayStart();
    else crazygames.gameplayStop();
  }, [page, game.launch]);

  // CrazyGames allows no in-game login page: send anyone landing on #/auth back home.
  useEffect(() => {
    if (onCrazyGames && page === 'auth') navigate('home', true);
  }, [onCrazyGames, page, navigate]);

  const { startGame, completeGame, abandonGame, lastSummary } = game;

  const handleStart = useCallback(
    async (mode: GameMode) => {
      // Guests may start while sign-in is still being checked; a login that lands
      // mid-round is handled (the round is saved to the account when it ends).
      if (auth.status === 'loading' && !auth.allowGuestPlay) return;
      if (auth.status !== 'authenticated' && !auth.allowGuestPlay) {
        navigate('auth');
        return;
      }
      if (await startGame(mode)) navigate('game');
    },
    [auth.status, auth.allowGuestPlay, startGame, navigate],
  );

  const handlePlayAgain = useCallback(async () => {
    if (await startGame(lastSummary?.result.mode ?? 'classic')) navigate('game', true);
  }, [startGame, lastSummary, navigate]);

  const handleComplete = useCallback(async () => {
    await completeGame();
    navigate('result', true);
  }, [completeGame, navigate]);

  const handleQuit = useCallback(() => {
    abandonGame();
    navigate('home', true);
  }, [abandonGame, navigate]);

  const handleLogout = useCallback(async () => {
    await auth.logout();
    navigate('home', true);
  }, [auth, navigate]);

  const goHome = useCallback(() => navigate('home', true), [navigate]);

  // On CrazyGames the only login is the CrazyGames prompt; elsewhere it is the in-game login page.
  const handleLogin = useCallback(() => {
    if (onCrazyGames) void auth.loginWithCrazyGames();
    else navigate('auth');
  }, [onCrazyGames, auth, navigate]);
  const canLogin = onCrazyGames ? auth.crazyGamesLoginAvailable : true;

  const homePage = (
    <Home
      user={auth.user}
      platform={auth.platform}
      canLogin={canLogin}
      allowGuestPlay={auth.allowGuestPlay}
      authLoading={auth.status === 'loading'}
      starting={game.starting}
      bestScore={game.bestScore}
      stats={game.stats}
      achievements={game.achievements}
      settings={game.settings}
      daily={game.daily}
      isDailyCompletedToday={game.isDailyCompletedToday}
      onStart={() => void handleStart('classic')}
      onDaily={() => void handleStart('daily')}
      onHowToPlay={() => navigate('how-to-play')}
      onSettings={() => navigate('settings')}
      onLeaderboard={() => navigate('leaderboard')}
      onLogin={handleLogin}
      onLogout={() => void handleLogout()}
      onAdmin={() => navigate('admin')}
    />
  );

  let content: ReactNode;
  switch (page) {
    case 'game':
      content = game.launch ? (
        <Suspense
          fallback={
            <div className="page loading-page" role="status">
              <span className="spinner" aria-hidden="true" />
              <span>Loading brain circuits…</span>
            </div>
          }
        >
          <Game
            launch={game.launch}
            launchKey={game.launchKey}
            submitAnswer={game.submitAnswer}
            onComplete={handleComplete}
            onQuit={handleQuit}
          />
        </Suspense>
      ) : (
        homePage
      );
      break;
    case 'result':
      content = (
        <Result summary={game.lastSummary} bestScore={game.bestScore} onPlayAgain={() => void handlePlayAgain()} onHome={goHome} />
      );
      break;
    case 'how-to-play':
      content = <HowToPlay onBack={goHome} onStart={() => void handleStart('classic')} secondsPerQuestion={auth.secondsPerQuestion} />;
      break;
    case 'admin':
      // Admin-only; the backend re-checks the role on every request.
      content = auth.status === 'loading' ? homePage : auth.user?.role === 'admin' ? <Admin onBack={goHome} /> : homePage;
      break;
    case 'leaderboard':
      content = <Leaderboard onBack={goHome} />;
      break;
    case 'auth':
      content =
        auth.status === 'authenticated' || onCrazyGames ? (
          homePage
        ) : (
          <Auth auth={auth} onBack={goHome} onSuccess={goHome} />
        );
      break;
    case 'settings':
      content = (
        <Settings
          settings={game.settings}
          user={auth.user}
          platform={auth.platform}
          canLogin={canLogin}
          onChange={game.updateSettings}
          onReset={game.resetProgress}
          onUserUpdated={auth.setUser}
          onLogout={() => void handleLogout()}
          onLogin={handleLogin}
          onBack={goHome}
        />
      );
      break;
    default:
      content = homePage;
  }

  return (
    <div className="app">
      <div className="bg-orbs" aria-hidden="true">
        <span />
        <span />
        <span />
      </div>
      <div className="bg-particles" aria-hidden="true" />
      {game.error && page !== 'game' && (
        <div className="toast" role="alert">
          <span>{game.error}</span>
          <button type="button" className="icon-button" onClick={game.clearError} aria-label="Dismiss">
            <X size={16} />
          </button>
        </div>
      )}
      <div className="app__content" key={page}>
        {content}
      </div>
    </div>
  );
}
