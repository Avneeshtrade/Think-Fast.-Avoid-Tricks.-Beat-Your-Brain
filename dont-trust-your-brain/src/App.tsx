import { Suspense, lazy, useCallback, useEffect, useState, type ReactNode } from 'react';
import { X } from 'lucide-react';
import { CategoryPicker } from './components/CategoryPicker';
import { SiteFooter } from './components/SiteLinks';
import { useAuth } from './hooks/useAuth';
import { useGame } from './hooks/useGame';
import { Admin } from './pages/Admin';
import { Auth } from './pages/Auth';
import { Exams } from './pages/Exams';
import { Home } from './pages/Home';
import { HowToPlay } from './pages/HowToPlay';
import { Leaderboard } from './pages/Leaderboard';
import { Result } from './pages/Result';
import { Settings } from './pages/Settings';
import type { Category, GameMode } from './game/types/game.types';
import { audioService } from './services/audioService';

// Phaser (~1 MB) is only downloaded when the player first starts a round.
const Game = lazy(() => import('./pages/Game'));

type Page = 'home' | 'game' | 'result' | 'how-to-play' | 'settings' | 'leaderboard' | 'auth' | 'admin' | 'exams';
const PAGES: readonly Page[] = ['home', 'game', 'result', 'how-to-play', 'settings', 'leaderboard', 'auth', 'admin', 'exams'];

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
  const game = useGame(auth.user, auth.status);
  const [page, setPage] = useState<Page>(() => pageFromHash());
  const [pickerOpen, setPickerOpen] = useState(false);

  const navigate = useCallback((next: Page, replace = false) => {
    setPage(next);
    const hash = next === 'home' ? '#/' : `#/${next}`;
    if (replace) window.history.replaceState(null, '', hash);
    else window.history.pushState(null, '', hash);
    window.scrollTo({ top: 0 });
  }, []);

  useEffect(() => {
    const onPop = (): void => {
      setPickerOpen(false);
      setPage(pageFromHash());
    };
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

  // If the session is lost while on a page that needs it, go home.
  useEffect(() => {
    if (auth.status === 'anonymous' && (page === 'game' || page === 'result')) navigate('home', true);
  }, [auth.status, page, navigate]);

  const { startGame, completeGame, abandonGame, lastSummary } = game;

  const handleStart = useCallback(
    async (mode: GameMode, categories?: Category[] | null) => {
      if (auth.status !== 'authenticated') {
        setPickerOpen(false);
        navigate('auth');
        return;
      }
      const started = await startGame(mode, categories);
      setPickerOpen(false);
      if (started) navigate('game');
    },
    [auth.status, startGame, navigate],
  );

  /** Classic rounds ask which categories to play first. */
  const openPicker = useCallback(() => {
    if (auth.status === 'authenticated') setPickerOpen(true);
    else navigate('auth');
  }, [auth.status, navigate]);

  const handleExam = useCallback(
    async (examId: string) => {
      if (auth.status !== 'authenticated') navigate('auth');
      else if (await startGame('exam', undefined, examId)) navigate('game');
    },
    [auth.status, startGame, navigate],
  );

  const handlePlayAgain = useCallback(async () => {
    const last = lastSummary?.result;
    if (await startGame(last?.mode ?? 'classic', undefined, last?.exam?.examId)) navigate('game', true);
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

  const homePage = (
    <Home
      user={auth.user}
      authLoading={auth.status === 'loading'}
      starting={game.starting}
      bestScore={game.bestScore}
      stats={game.stats}
      achievements={game.achievements}
      settings={game.settings}
      daily={game.daily}
      isDailyCompletedToday={game.isDailyCompletedToday}
      onStart={openPicker}
      onDaily={() => void handleStart('daily')}
      onExams={() => navigate('exams')}
      onHowToPlay={() => navigate('how-to-play')}
      onSettings={() => navigate('settings')}
      onLeaderboard={() => navigate('leaderboard')}
      onLogin={() => navigate('auth')}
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
        <Result summary={game.lastSummary} bestScore={game.bestScore} starting={game.starting} onPlayAgain={() => void handlePlayAgain()} onHome={goHome} onExams={() => navigate('exams')} />
      );
      break;
    case 'exams':
      content = <Exams starting={game.starting} signedIn={auth.status === 'authenticated'} onStart={(examId) => void handleExam(examId)} onBack={goHome} />;
      break;
    case 'how-to-play':
      content = <HowToPlay onBack={goHome} onStart={openPicker} secondsPerQuestion={auth.secondsPerQuestion} />;
      break;
    case 'admin':
      // Admin-only; the backend re-checks the role on every request.
      content = auth.status === 'loading' ? homePage : auth.user?.role === 'admin' ? <Admin currentUserId={auth.user.id} onBack={goHome} onTimingSaved={(timing) => auth.setSecondsPerQuestion(timing.questionSeconds)} /> : homePage;
      break;
    case 'leaderboard':
      content = <Leaderboard onBack={goHome} />;
      break;
    case 'auth':
      content =
        auth.status === 'authenticated' ? (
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
          onChange={game.updateSettings}
          onReset={game.resetProgress}
          onUserUpdated={auth.setUser}
          onLogout={() => void handleLogout()}
          onLogin={() => navigate('auth')}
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
        {page !== 'game' && <SiteFooter />}
      </div>
      {pickerOpen && (
        <CategoryPicker
          initial={game.categories}
          starting={game.starting}
          onStart={(categories) => void handleStart('classic', categories)}
          onClose={() => setPickerOpen(false)}
        />
      )}
    </div>
  );
}
