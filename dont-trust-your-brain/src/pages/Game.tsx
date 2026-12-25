import { useCallback, useEffect, useMemo, useState } from 'react';
import { LogOut, Pause, RotateCcw } from 'lucide-react';
import { GameCanvas } from '../components/GameCanvas';
import { Modal } from '../components/Modal';
import { ScoreBoard } from '../components/ScoreBoard';
import { Timer } from '../components/Timer';
import { CATEGORY_LABELS, GAME_RULES } from '../game/config/gameConfig';
import { findExam } from '../../shared/exams';
import type { AnswerFeedback, AnswerSubmission, GameCallbacks, GameLaunchOptions, HudState } from '../game/types/game.types';
import { audioService } from '../services/audioService';

interface GameProps {
  launch: GameLaunchOptions;
  launchKey: number;
  /** Sends one answer to the backend. */
  submitAnswer: (submission: AnswerSubmission) => Promise<AnswerFeedback>;
  /** Finalises the round with the backend and shows the results. */
  onComplete: () => Promise<void>;
  onQuit: () => void;
}

const INITIAL_HUD: HudState = {
  questionNumber: 1,
  totalQuestions: GAME_RULES.questionsPerRound,
  score: 0,
  streak: 0,
  category: null,
  difficulty: null,
  phase: 'intro',
};

/** Gameplay page: React HUD around the Phaser canvas. Default export for React.lazy. */
export default function Game({ launch, launchKey, submitAnswer, onComplete, onQuit }: GameProps) {
  const [hud, setHud] = useState<HudState>(INITIAL_HUD);
  // Answer time comes from the server with each round (set on the Admin page).
  const totalSeconds = launch.session.secondsPerQuestion;
  const [secondsLeft, setSecondsLeft] = useState<number>(totalSeconds);
  const [confirmQuit, setConfirmQuit] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  // Reset the HUD whenever a new round starts.
  useEffect(() => {
    setHud(INITIAL_HUD);
    setSecondsLeft(totalSeconds);
    setError(null);
  }, [launchKey, totalSeconds]);

  // Escape opens the quit dialog (the dialog itself handles Escape to close).
  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape' && !confirmQuit) setConfirmQuit(true);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [confirmQuit]);

  // Pause the game automatically when the tab is hidden.
  useEffect(() => {
    const onVisibility = (): void => {
      if (document.hidden) setConfirmQuit(true);
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, []);

  const finishRound = useCallback(async () => {
    setSaving(true);
    setSaveError(null);
    try {
      await onComplete();
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Could not save your results.');
    } finally {
      setSaving(false);
    }
  }, [onComplete]);

  const callbacks = useMemo<GameCallbacks>(
    () => ({
      onReady: () => undefined,
      onHudUpdate: setHud,
      onTimerTick: (seconds) => setSecondsLeft(seconds),
      onSound: (effect) => audioService.play(effect),
      submitAnswer,
      onComplete: () => void finishRound(),
      onError: setError,
    }),
    [submitAnswer, finishRound],
  );

  const { session } = launch;
  const classicLabel = !session.categories
    ? 'Classic Mode'
    : session.categories.length === 1
      ? CATEGORY_LABELS[session.categories[0]]
      : `Classic • ${session.categories.length} categories`;
  const modeLabel =
    session.mode === 'daily'
      ? `Daily Challenge • ${session.dateKey ?? ''}`
      : session.mode === 'exam'
        ? (findExam(session.examId)?.name ?? 'Exam Practice')
        : classicLabel;

  return (
    <main className="page game-page">
      <div className="game-hud">
        <div className="game-hud__top">
          <button
            type="button"
            className="icon-button"
            onClick={() => setConfirmQuit(true)}
            aria-label="Pause or quit"
            title="Pause / Quit (Esc)"
          >
            <Pause size={20} />
          </button>
          <span className="game-hud__mode">{modeLabel}</span>
          <Timer secondsLeft={secondsLeft} totalSeconds={totalSeconds} active={hud.phase === 'question'} />
        </div>
        <ScoreBoard
          questionNumber={hud.questionNumber}
          totalQuestions={hud.totalQuestions}
          score={hud.score}
          streak={hud.streak}
        />
      </div>

      {(saving || saveError) && (
        <div className="game-overlay" role="status">
          {saving ? (
            <>
              <span className="spinner" aria-hidden="true" />
              <p>Saving your results…</p>
            </>
          ) : (
            <>
              <p>{saveError}</p>
              <button type="button" className="btn btn--primary" onClick={() => void finishRound()}>
                <RotateCcw size={18} aria-hidden="true" /> Try again
              </button>
              <button type="button" className="btn btn--ghost" onClick={onQuit}>
                Back to Home
              </button>
            </>
          )}
        </div>
      )}

      {error ? (
        <div className="empty-state empty-state--error" role="alert">
          <p>Something went wrong: {error}</p>
          <button type="button" className="btn btn--primary" onClick={onQuit}>
            Back to Home
          </button>
        </div>
      ) : (
        <GameCanvas options={launch} launchKey={launchKey} paused={confirmQuit} callbacks={callbacks} />
      )}

      <p className="game-page__keys" aria-hidden="true">
        Keys: 1–4 or A–D to answer • Enter to continue • Esc to pause
      </p>

      <Modal
        open={confirmQuit}
        title="Game paused"
        onClose={() => setConfirmQuit(false)}
        actions={
          <>
            <button type="button" className="btn btn--danger" onClick={onQuit}>
              <LogOut size={18} aria-hidden="true" /> Quit round
            </button>
            <button type="button" className="btn btn--primary" onClick={() => setConfirmQuit(false)}>
              Resume
            </button>
          </>
        }
      >
        <p>The timer is frozen. If you quit now, this round&apos;s progress will be lost.</p>
      </Modal>
    </main>
  );
}
