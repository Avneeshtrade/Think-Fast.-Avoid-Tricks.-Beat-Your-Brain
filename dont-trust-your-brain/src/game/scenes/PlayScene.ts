import Phaser from 'phaser';
import {
  CANVAS,
  CATEGORY_LABELS,
  DIFFICULTY_LABELS,
  GAME_RULES,
  PALETTE,
  REGISTRY_KEYS,
  SCENE_KEYS,
} from '../config/gameConfig';
import { EXAM_RULES } from '../../../shared/exams';
import { TimerManager } from '../systems/TimerManager';
import type {
  AnswerFeedback,
  AnswerSubmission,
  Difficulty,
  GameCallbacks,
  GameLaunchOptions,
  GamePhase,
  PublicQuestion,
} from '../types/game.types';
import { AnswerButton } from '../ui/AnswerButton';
import { addText, hex } from '../ui/text';
import { renderVisual } from '../ui/VisualRenderer';

const LAYOUT = {
  margin: 40,
  timerY: 96,
  timerHeight: 14,
  visualTop: 140,
  visualHeight: 330,
  questionYWithVisual: 548,
  questionYNoVisual: 340,
  answerRows: [722, 852],
  answerCols: [196, 524],
  answerWidth: 312,
  answerHeight: 112,
  feedbackTop: 930,
  feedbackHeight: 150,
} as const;

const BADGES = ['A', 'B', 'C', 'D'] as const;
const KEY_TO_INDEX: Record<string, number> = { '1': 0, '2': 1, '3': 2, '4': 3, a: 0, b: 1, c: 2, d: 3 };
const DIFFICULTY_COLORS: Record<Difficulty, number> = {
  easy: PALETTE.success,
  medium: PALETTE.warning,
  hard: PALETTE.danger,
};

/**
 * The main gameplay scene: renders questions, handles answers, runs the
 * countdown, awards points and reports progress to React through callbacks.
 */
export class PlayScene extends Phaser.Scene {
  private callbacks!: GameCallbacks;
  private options!: GameLaunchOptions;
  private questions: PublicQuestion[] = [];
  private index = 0;
  private phase: GamePhase = 'intro';
  private score = 0;
  private streak = 0;
  private readonly timer = new TimerManager();
  /** Set on shutdown so late server responses are ignored. */
  private destroyed = false;
  private buttons: AnswerButton[] = [];
  private feedbackReadyAt = 0;
  private advanceEvent: Phaser.Time.TimerEvent | null = null;
  private memorizeEndsAt = 0;
  private memorizeDuration = 0;

  // Persistent UI
  private timerBar!: Phaser.GameObjects.Graphics;
  private categoryChip!: Phaser.GameObjects.Graphics;
  private categoryText!: Phaser.GameObjects.Text;
  private difficultyText!: Phaser.GameObjects.Text;
  // Per-question UI, destroyed between questions
  private questionLayer!: Phaser.GameObjects.Container;
  private memorizeBar: Phaser.GameObjects.Graphics | null = null;
  private sparks: Phaser.GameObjects.Particles.ParticleEmitter | null = null;

  constructor() {
    super(SCENE_KEYS.play);
  }

  /** Scenes are reused by Phaser, so every field is reset here. */
  init(): void {
    this.questions = [];
    this.index = 0;
    this.phase = 'intro';
    this.score = 0;
    this.streak = 0;
    this.destroyed = false;
    this.timer.stop();
    this.buttons = [];
    this.feedbackReadyAt = 0;
    this.advanceEvent = null;
    this.memorizeBar = null;
    this.sparks = null;
  }

  create(): void {
    this.callbacks = this.registry.get(REGISTRY_KEYS.callbacks) as GameCallbacks;
    this.options = this.registry.get(REGISTRY_KEYS.launchOptions) as GameLaunchOptions;

    // Questions were fetched from the backend (without answers) before the game started.
    this.questions = this.options.session.questions;
    if (this.questions.length === 0) {
      this.callbacks.onError('No questions available.');
      return;
    }

    this.createStaticUi();
    this.questionLayer = this.add.container(0, 0);

    if (this.options.animationsEnabled) {
      this.sparks = this.add.particles(0, 0, 'spark', {
        speed: { min: 140, max: 420 },
        lifespan: 650,
        scale: { start: 0.9, end: 0 },
        alpha: { start: 1, end: 0 },
        tint: [PALETTE.cyan, PALETTE.purple, PALETTE.success],
        blendMode: Phaser.BlendModes.ADD,
        emitting: false,
      });
      this.sparks.setDepth(20);
    }

    this.input.keyboard?.on('keydown', this.handleKeyDown, this);
    this.input.on(Phaser.Input.Events.POINTER_DOWN, this.handleScenePointer, this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, this.cleanup, this);

    this.showQuestion(0);
  }

  update(_time: number, delta: number): void {
    if (this.phase === 'question') {
      this.timer.tick(delta);
      this.drawTimerBar(this.timer.getProgress());
    } else if (this.phase === 'memorize' && this.memorizeBar) {
      const remaining = Math.max(0, this.memorizeEndsAt - this.time.now);
      this.drawMemorizeBar(remaining / this.memorizeDuration);
    }
  }

  // -------------------------------------------------------------------------
  // UI construction
  // -------------------------------------------------------------------------

  private createStaticUi(): void {
    this.categoryChip = this.add.graphics();
    this.categoryText = addText(this, LAYOUT.margin + 18, 44, '', {
      fontSize: '22px',
      fontStyle: '700',
      color: hex(PALETTE.cyan),
    }).setOrigin(0, 0.5);

    this.difficultyText = addText(this, CANVAS.width - LAYOUT.margin, 44, '', {
      fontSize: '22px',
      fontStyle: '700',
    }).setOrigin(1, 0.5);

    this.timerBar = this.add.graphics();
    this.drawTimerBar(1);
  }

  private updateHeader(question: PublicQuestion): void {
    const name = question.section ?? CATEGORY_LABELS[question.category];
    // Long section names would run into the difficulty on the right.
    const label = (name.length > 25 ? `${name.slice(0, 24).trimEnd()}…` : name).toUpperCase();
    this.categoryText.setText(label);
    const chipWidth = this.categoryText.width + 36;
    this.categoryChip.clear();
    this.categoryChip.fillStyle(PALETTE.cyan, 0.12);
    this.categoryChip.fillRoundedRect(LAYOUT.margin, 24, chipWidth, 40, 20);
    this.categoryChip.lineStyle(2, PALETTE.cyan, 0.6);
    this.categoryChip.strokeRoundedRect(LAYOUT.margin, 24, chipWidth, 40, 20);

    const level = ['easy', 'medium', 'hard'].indexOf(question.difficulty) + 1;
    const dots = '●'.repeat(level) + '○'.repeat(3 - level);
    this.difficultyText.setText(`${dots}  ${DIFFICULTY_LABELS[question.difficulty].toUpperCase()}`);
    this.difficultyText.setColor(hex(DIFFICULTY_COLORS[question.difficulty]));
  }

  private drawTimerBar(progress: number): void {
    const width = CANVAS.width - LAYOUT.margin * 2;
    const color = progress > 0.5 ? PALETTE.cyan : progress > 0.28 ? PALETTE.warning : PALETTE.danger;
    this.timerBar.clear();
    this.timerBar.fillStyle(0xffffff, 0.08);
    this.timerBar.fillRoundedRect(LAYOUT.margin, LAYOUT.timerY, width, LAYOUT.timerHeight, 7);
    const filled = Math.max(0, width * progress);
    if (filled > 1) {
      this.timerBar.fillStyle(color, 0.25);
      this.timerBar.fillRoundedRect(LAYOUT.margin, LAYOUT.timerY - 4, filled, LAYOUT.timerHeight + 8, 11);
      this.timerBar.fillStyle(color, 1);
      this.timerBar.fillRoundedRect(LAYOUT.margin, LAYOUT.timerY, filled, LAYOUT.timerHeight, Math.min(7, filled / 2));
    }
  }

  private drawMemorizeBar(progress: number): void {
    if (!this.memorizeBar) return;
    const width = 420;
    const x = CANVAS.width / 2 - width / 2;
    const y = 640;
    this.memorizeBar.clear();
    this.memorizeBar.fillStyle(0xffffff, 0.1);
    this.memorizeBar.fillRoundedRect(x, y, width, 10, 5);
    if (progress > 0.01) {
      this.memorizeBar.fillStyle(PALETTE.purple, 1);
      this.memorizeBar.fillRoundedRect(x, y, width * progress, 10, 5);
    }
  }

  // -------------------------------------------------------------------------
  // Question flow
  // -------------------------------------------------------------------------

  private showQuestion(index: number): void {
    this.index = index;
    this.clearQuestionLayer();
    const question = this.questions[index];
    this.updateHeader(question);
    this.drawTimerBar(1);
    const seconds = this.options.session.secondsPerQuestion;
    this.callbacks.onTimerTick(seconds, seconds);

    if (question.memorize) {
      this.phase = 'memorize';
      this.emitHud();
      this.showMemorize(question);
    } else {
      this.presentQuestion(question);
    }
  }

  private showMemorize(question: PublicQuestion): void {
    const step = question.memorize;
    if (!step) return;
    const cx = CANVAS.width / 2;
    const title = addText(this, cx, 300, 'MEMORIZE!', {
      fontSize: '46px',
      fontStyle: '800',
      color: hex(PALETTE.purple),
    }).setOrigin(0.5);
    const content = addText(this, cx, 480, step.content, {
      fontSize: step.content.length > 16 ? '52px' : '64px',
      fontStyle: '700',
      color: hex(PALETTE.text),
      align: 'center',
      lineSpacing: 12,
    }).setOrigin(0.5);
    this.memorizeBar = this.add.graphics();
    this.questionLayer.add([title, content, this.memorizeBar]);

    this.memorizeDuration = step.durationMs;
    this.memorizeEndsAt = this.time.now + step.durationMs;
    this.drawMemorizeBar(1);

    if (this.options.animationsEnabled) {
      content.setScale(0.85).setAlpha(0);
      this.tweens.add({ targets: content, scale: 1, alpha: 1, duration: 250, ease: 'Back.Out' });
    }

    this.time.delayedCall(step.durationMs, () => {
      if (this.phase !== 'memorize') return;
      this.clearQuestionLayer();
      this.presentQuestion(question);
    });
  }

  private presentQuestion(question: PublicQuestion): void {
    const cx = CANVAS.width / 2;
    let questionY: number = LAYOUT.questionYNoVisual;

    if (question.visual) {
      const visual = renderVisual(this, question.visual, {
        centerX: cx,
        top: LAYOUT.visualTop,
        width: CANVAS.width - LAYOUT.margin * 2,
        height: LAYOUT.visualHeight,
      });
      this.questionLayer.add(visual);
      questionY = LAYOUT.questionYWithVisual;
    } else if (question.memorize) {
      const hint = addText(this, cx, 230, 'What do you remember?', {
        fontSize: '26px',
        color: hex(PALETTE.muted),
      }).setOrigin(0.5);
      this.questionLayer.add(hint);
    }

    const length = question.text.length;
    const fontSize = length > 160 ? 27 : length > 95 ? 30 : length > 60 ? 34 : 40;
    const questionText = addText(this, cx, questionY, question.text, {
      fontSize: `${fontSize}px`,
      fontStyle: '700',
      align: 'center',
      lineSpacing: 6,
      wordWrap: { width: CANVAS.width - LAYOUT.margin * 2 - 20, useAdvancedWrap: true },
    }).setOrigin(0.5);
    this.questionLayer.add(questionText);

    this.buttons = question.options.map((option, i) => {
      const x = LAYOUT.answerCols[i % 2];
      const y = LAYOUT.answerRows[Math.floor(i / 2)];
      const button = new AnswerButton(this, x, y, LAYOUT.answerWidth, LAYOUT.answerHeight, BADGES[i], option, (b) =>
        this.handleAnswer(b.option),
      );
      this.questionLayer.add(button);
      return button;
    });

    if (this.options.animationsEnabled) {
      questionText.setAlpha(0).setY(questionY + 20);
      this.tweens.add({ targets: questionText, alpha: 1, y: questionY, duration: 260, ease: 'Cubic.Out' });
      this.buttons.forEach((button, i) => {
        button.setScale(0.9).setAlpha(0);
        this.tweens.add({ targets: button, scale: 1, alpha: 1, duration: 220, delay: 60 + i * 50, ease: 'Back.Out' });
      });
    }

    this.phase = 'question';
    this.emitHud();
    const seconds = this.options.session.secondsPerQuestion;
    this.timer.start(seconds * 1000, {
      onSecond: (secondsLeft) => {
        this.callbacks.onTimerTick(secondsLeft, seconds);
        if (secondsLeft > 0 && secondsLeft <= 3) this.callbacks.onSound('tick');
      },
      onExpire: () => this.handleTimeout(),
    });
  }

  private handleAnswer(selected: string): void {
    if (this.phase !== 'question') return; // prevents double answers
    const responseTimeMs = Math.round(this.timer.getElapsedMs());
    this.timer.stop();
    this.callbacks.onSound('click');
    this.lockButtons(selected);
    void this.sendAnswer({ questionId: this.questions[this.index].id, selected, responseTimeMs });
  }

  private handleTimeout(): void {
    if (this.phase !== 'question') return;
    this.drawTimerBar(0);
    this.lockButtons(null);
    void this.sendAnswer({ questionId: this.questions[this.index].id, selected: null, responseTimeMs: null });
  }

  /** Disables input while the backend checks the answer; the picked option stays highlighted. */
  private lockButtons(selected: string | null): void {
    this.phase = 'checking';
    this.emitHud();
    for (const button of this.buttons) {
      button.disable();
      this.tweens.killTweensOf(button);
      button.setScale(1).setAlpha(1);
      button.setVisualState(button.option === selected ? 'hover' : 'dimmed');
    }
  }

  /** Sends the answer to the backend, which validates and scores it. */
  private async sendAnswer(submission: AnswerSubmission): Promise<void> {
    let feedback: AnswerFeedback;
    try {
      feedback = await this.callbacks.submitAnswer(submission);
    } catch (error) {
      if (!this.destroyed) this.callbacks.onError(error instanceof Error ? error.message : 'Could not submit your answer.');
      return;
    }
    if (this.destroyed || this.phase !== 'checking') return;
    this.phase = 'feedback';
    this.score = feedback.score;
    this.streak = feedback.streak;

    const question = this.questions[this.index];
    this.revealAnswer(feedback.correctAnswer, submission.selected);
    if (feedback.timedOut) this.callbacks.onSound('timeout');
    else if (feedback.isCorrect) this.callbacks.onSound(feedback.bonusPoints > 0 ? 'bonus' : 'correct');
    else this.callbacks.onSound('wrong');
    this.showFeedback(question, feedback);
  }

  /** Disables every button, highlights the right answer and the wrong pick (if any). */
  private revealAnswer(correctAnswer: string, selected: string | null): void {
    for (const button of this.buttons) {
      this.tweens.killTweensOf(button);
      button.setScale(1).setAlpha(1);
      if (button.option === correctAnswer) {
        button.setVisualState('correct');
        if (this.options.animationsEnabled) {
          this.tweens.add({ targets: button, scale: 1.06, duration: 140, yoyo: true, ease: 'Quad.Out' });
        }
      } else if (button.option === selected) {
        button.setVisualState('wrong');
        if (this.options.animationsEnabled) {
          this.tweens.add({ targets: button, x: button.x + 10, duration: 50, yoyo: true, repeat: 3 });
        }
      } else {
        button.setVisualState('dimmed');
      }
    }

    const correctButton = this.buttons.find((button) => button.option === correctAnswer);
    if (selected === correctAnswer && correctButton && this.sparks) {
      this.sparks.explode(26, correctButton.x, correctButton.y);
    }
  }

  private showFeedback(_question: PublicQuestion, outcome: AnswerFeedback): void {
    this.emitHud();
    const result: 'correct' | 'wrong' | 'timeout' = outcome.timedOut ? 'timeout' : outcome.isCorrect ? 'correct' : 'wrong';
    const cx = CANVAS.width / 2;
    const color = result === 'correct' ? PALETTE.success : result === 'wrong' ? PALETTE.danger : PALETTE.warning;
    let title = result === 'correct' ? `Correct!  +${outcome.basePoints}` : result === 'wrong' ? 'Wrong!' : "Time's up!";
    if (outcome.bonusPoints > 0) title += `  (+${outcome.bonusPoints} streak bonus)`;

    const panel = this.add.graphics();
    const width = CANVAS.width - LAYOUT.margin * 2;
    panel.fillStyle(0x120a26, 0.96);
    panel.fillRoundedRect(LAYOUT.margin, LAYOUT.feedbackTop, width, LAYOUT.feedbackHeight, 20);
    panel.lineStyle(2, color, 0.9);
    panel.strokeRoundedRect(LAYOUT.margin, LAYOUT.feedbackTop, width, LAYOUT.feedbackHeight, 20);

    const titleText = addText(this, cx, LAYOUT.feedbackTop + 30, title, {
      fontSize: '26px',
      fontStyle: '800',
      color: hex(color),
    }).setOrigin(0.5);
    const explanation = addText(this, cx, LAYOUT.feedbackTop + 84, outcome.explanation, {
      fontSize: outcome.explanation.length > 90 ? '19px' : '21px',
      color: hex(PALETTE.text),
      align: 'center',
      wordWrap: { width: width - 40, useAdvancedWrap: true },
    }).setOrigin(0.5);
    const hint = addText(this, cx, LAYOUT.feedbackTop + LAYOUT.feedbackHeight - 16, 'Tap or press Enter to continue', {
      fontSize: '15px',
      color: hex(PALETTE.muted),
    }).setOrigin(0.5);
    this.questionLayer.add([panel, titleText, explanation, hint]);

    if (result === 'correct' && this.options.animationsEnabled) {
      const popup = addText(this, cx, LAYOUT.questionYWithVisual - 40, `+${outcome.pointsAwarded}`, {
        fontSize: '56px',
        fontStyle: '800',
        color: hex(PALETTE.success),
      }).setOrigin(0.5).setDepth(30);
      this.tweens.add({
        targets: popup,
        y: popup.y - 90,
        alpha: 0,
        duration: 900,
        ease: 'Cubic.Out',
        onComplete: () => popup.destroy(),
      });
    }

    if (this.options.animationsEnabled) {
      const fadeTargets = [panel, titleText, explanation, hint];
      fadeTargets.forEach((target) => target.setAlpha(0));
      this.tweens.add({ targets: fadeTargets, alpha: 1, duration: 200 });
    }

    // Ignore the same tap that selected the answer.
    this.feedbackReadyAt = this.time.now + 450;
    const delay = this.options.session.mode === 'exam' ? EXAM_RULES.feedbackDelayMs : GAME_RULES.feedbackDelayMs;
    this.advanceEvent = this.time.delayedCall(delay, () => this.advance());
  }

  private advance(): void {
    if (this.phase !== 'feedback') return;
    this.advanceEvent?.remove(false);
    this.advanceEvent = null;
    const next = this.index + 1;
    if (next >= this.questions.length) {
      this.finish();
    } else {
      this.showQuestion(next);
    }
  }

  private finish(): void {
    this.phase = 'complete';
    this.clearQuestionLayer();
    this.emitHud();
    this.callbacks.onSound('complete');

    const cx = CANVAS.width / 2;
    const banner = addText(this, cx, CANVAS.height / 2 - 40, 'ROUND\nCOMPLETE', {
      fontSize: '72px',
      fontStyle: '800',
      align: 'center',
      color: hex(PALETTE.cyan),
    }).setOrigin(0.5);
    this.questionLayer.add(banner);
    if (this.options.animationsEnabled) {
      banner.setScale(0.6).setAlpha(0);
      this.tweens.add({ targets: banner, scale: 1, alpha: 1, duration: 400, ease: 'Back.Out' });
    }

    // React finalises the round with the backend (stats, achievements, best score).
    this.time.delayedCall(this.options.animationsEnabled ? 1100 : 400, () => {
      if (!this.destroyed) this.callbacks.onComplete();
    });
  }

  // -------------------------------------------------------------------------
  // Input
  // -------------------------------------------------------------------------

  private handleKeyDown(event: KeyboardEvent): void {
    if (this.sys.isPaused()) return;
    const key = event.key.toLowerCase();
    if (this.phase === 'question' && key in KEY_TO_INDEX) {
      const button = this.buttons[KEY_TO_INDEX[key]];
      if (button?.isEnabled()) this.handleAnswer(button.option);
      return;
    }
    if (this.phase === 'feedback' && (key === 'enter' || key === ' ') && this.time.now >= this.feedbackReadyAt) {
      this.advance();
    }
  }

  private handleScenePointer(): void {
    if (this.phase === 'feedback' && this.time.now >= this.feedbackReadyAt) {
      this.advance();
    }
  }

  // -------------------------------------------------------------------------
  // Helpers / lifecycle
  // -------------------------------------------------------------------------

  private emitHud(): void {
    const question = this.questions[this.index];
    this.callbacks.onHudUpdate({
      questionNumber: Math.min(this.index + 1, this.questions.length),
      totalQuestions: this.questions.length,
      score: this.score,
      streak: this.streak,
      category: question?.category ?? null,
      difficulty: question?.difficulty ?? null,
      phase: this.phase,
    });
  }

  private clearQuestionLayer(): void {
    this.questionLayer.removeAll(true);
    this.buttons = [];
    this.memorizeBar = null;
  }

  /** Removes listeners and stops the timer so nothing leaks when the game is destroyed. */
  private cleanup(): void {
    this.destroyed = true;
    this.timer.stop();
    this.advanceEvent?.remove(false);
    this.advanceEvent = null;
    this.input.keyboard?.off('keydown', this.handleKeyDown, this);
    this.input.off(Phaser.Input.Events.POINTER_DOWN, this.handleScenePointer, this);
  }
}
