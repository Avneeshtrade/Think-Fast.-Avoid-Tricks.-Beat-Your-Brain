import { Award, CalendarCheck, Crown, Flag, ListChecks, Medal, Zap, type LucideIcon } from 'lucide-react';
import type { AchievementId } from '../game/types/game.types';

const ICONS: Record<AchievementId, LucideIcon> = {
  first_game: Flag,
  perfect_score: Crown,
  speed_master: Zap,
  brain_champion: Award,
  three_wins: Medal,
  hundred_questions: ListChecks,
  daily_devotee: CalendarCheck,
};

export function AchievementIcon({ id, size = 20 }: { id: AchievementId; size?: number }) {
  const Icon = ICONS[id];
  return <Icon size={size} aria-hidden="true" />;
}
