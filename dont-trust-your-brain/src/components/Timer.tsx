import { memo } from 'react';

interface TimerProps {
  secondsLeft: number;
  totalSeconds: number;
  active: boolean;
}

/**
 * Circular countdown badge. It only re-renders once per second because
 * Phaser reports whole-second changes, not every frame.
 */
function TimerComponent({ secondsLeft, totalSeconds, active }: TimerProps) {
  const radius = 20;
  const circumference = 2 * Math.PI * radius;
  const progress = totalSeconds > 0 ? secondsLeft / totalSeconds : 0;
  const level = secondsLeft <= 2 ? 'danger' : secondsLeft <= 4 ? 'warning' : 'ok';

  return (
    <div className={`timer timer--${level} ${active ? '' : 'timer--idle'}`} role="timer" aria-label={`${secondsLeft} seconds left`}>
      <svg viewBox="0 0 48 48" aria-hidden="true">
        <circle className="timer__track" cx="24" cy="24" r={radius} />
        <circle
          className="timer__value"
          cx="24"
          cy="24"
          r={radius}
          strokeDasharray={circumference}
          strokeDashoffset={circumference * (1 - progress)}
        />
      </svg>
      <span>{secondsLeft}</span>
    </div>
  );
}

export const Timer = memo(TimerComponent);
