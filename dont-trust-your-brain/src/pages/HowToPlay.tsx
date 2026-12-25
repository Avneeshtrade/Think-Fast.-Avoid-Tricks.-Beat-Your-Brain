import { Brain, Calculator, Eye, Lightbulb, Puzzle, ScanEye, Shuffle, Sparkles } from 'lucide-react';
import { Header } from '../components/Header';
import { GAME_RULES } from '../game/config/gameConfig';
import { EXAM_RULES } from '../../shared/exams';

interface HowToPlayProps {
  /** Answer time from the server (set on the Admin page). */
  secondsPerQuestion?: number;
  onBack: () => void;
  onStart: () => void;
}

const CATEGORIES = [
  { icon: Calculator, name: 'Mathematical tricks', text: 'Order of operations and number traps.' },
  { icon: Lightbulb, name: 'Logical reasoning', text: 'Sequences, deductions and family puzzles.' },
  { icon: Eye, name: 'Visual observation', text: 'Count shapes and spot hidden letters.' },
  { icon: Brain, name: 'Memory challenges', text: 'Memorize a flash, then answer from memory.' },
  { icon: Sparkles, name: 'General knowledge', text: 'Science, nature and the world.' },
  { icon: Puzzle, name: 'Word puzzles', text: 'Anagrams, palindromes and spelling.' },
  { icon: ScanEye, name: 'Optical illusions', text: 'Your eyes lie. Sometimes the obvious is right!' },
  { icon: Shuffle, name: 'Unexpected questions', text: 'Read every word — the trick is in the wording.' },
];

export function HowToPlay({ onBack, onStart, secondsPerQuestion = GAME_RULES.secondsPerQuestion }: HowToPlayProps) {
  return (
    <main className="page info-page">
      <Header title="How To Play" subtitle="Learn the rules, then beat your brain" onBack={onBack} />

      <section className="card">
        <h2>The rules</h2>
        <ul className="rule-list">
          <li>Each round has <strong>{GAME_RULES.questionsPerRound} questions</strong> that get harder as you go.</li>
          <li>Every question has <strong>4 options</strong> and a <strong>{secondsPerQuestion}-second</strong> countdown.</li>
          <li>Memory questions show something to memorize first — the timer starts after it disappears.</li>
          <li>You get one answer per question. After answering you see the correct answer and a short explanation.</li>
          <li>Run out of time and the question counts as unanswered.</li>
        </ul>
      </section>

      <section className="card">
        <h2>Scoring</h2>
        <div className="score-table">
          <div><span>Correct answer</span><strong>+{GAME_RULES.pointsCorrect}</strong></div>
          <div><span>Wrong answer</span><strong>{GAME_RULES.pointsWrong}</strong></div>
          <div><span>Timeout</span><strong>{GAME_RULES.pointsTimeout}</strong></div>
          <div><span>Every {GAME_RULES.streakForBonus} correct in a row</span><strong>+{GAME_RULES.streakBonus} bonus</strong></div>
        </div>
        <p className="muted">A perfect round scores 1,150 points (1,000 + three streak bonuses).</p>
      </section>

      <section className="card">
        <h2>Question categories</h2>
        <p className="muted category-list__intro">Pick one, a few or all of them when you start a game. Themes such as Science, History or Sports join the list as questions are added.</p>
        <ul className="category-list">
          {CATEGORIES.map(({ icon: Icon, name, text }) => (
            <li key={name}>
              <Icon size={22} aria-hidden="true" />
              <div>
                <strong>{name}</strong>
                <span>{text}</span>
              </div>
            </li>
          ))}
        </ul>
      </section>

      <section className="card">
        <h2>Controls</h2>
        <ul className="rule-list">
          <li><strong>Tap / click</strong> an answer, or press <kbd>1</kbd>–<kbd>4</kbd> or <kbd>A</kbd>–<kbd>D</kbd>.</li>
          <li>Press <kbd>Enter</kbd> or tap to skip the explanation.</li>
          <li>Press <kbd>Esc</kbd> to pause (the timer freezes).</li>
        </ul>
      </section>

      <section className="card">
        <h2>Exam Practice</h2>
        <p>
          Choose an exam or a computer science subject and answer {EXAM_RULES.questionsPerTest} questions with{' '}
          {EXAM_RULES.secondsPerQuestion} seconds each. You see how ready you are and which sections need work. Exam tests do not count for
          your score, achievements or the leaderboard.
        </p>
      </section>

      <section className="card">
        <h2>Daily Challenge</h2>
        <p>
          Everyone gets the same 10 questions on the same date. If you have already had one of them, you get a new one
          instead. Come back tomorrow for a new set — and try to beat your best daily score.
        </p>
      </section>

      <button type="button" className="btn btn--primary btn--large btn--block" onClick={onStart}>
        I&apos;m ready — Start Game
      </button>
    </main>
  );
}
