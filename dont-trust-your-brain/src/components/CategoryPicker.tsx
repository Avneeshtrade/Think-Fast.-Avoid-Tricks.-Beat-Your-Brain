import { useCallback, useEffect, useState } from 'react';
import {
  Brain,
  Calculator,
  Check,
  Clapperboard,
  Cpu,
  Eye,
  FlaskConical,
  Globe,
  Landmark,
  Lightbulb,
  Medal,
  PawPrint,
  Play,
  Puzzle,
  RotateCcw,
  ScanEye,
  Shuffle,
  Sparkles,
  UtensilsCrossed,
  type LucideIcon,
} from 'lucide-react';
import { CATEGORY_LABELS } from '../game/config/gameConfig';
import type { Category } from '../game/types/game.types';
import { api } from '../services/apiClient';
import { Modal } from './Modal';

const ICONS: Record<Exclude<Category, 'exam'>, LucideIcon> = {
  math: Calculator,
  logic: Lightbulb,
  visual: Eye,
  memory: Brain,
  knowledge: Sparkles,
  word: Puzzle,
  illusion: ScanEye,
  unexpected: Shuffle,
  science: FlaskConical,
  history: Landmark,
  geography: Globe,
  sports: Medal,
  technology: Cpu,
  entertainment: Clapperboard,
  nature: PawPrint,
  food: UtensilsCrossed,
};

interface CategoryPickerProps {
  /** Categories ticked when the dialog opens (the player's last choice); null = all. */
  initial: readonly Category[] | null;
  starting: boolean;
  /** null = every category. */
  onStart: (categories: Category[] | null) => void;
  onClose: () => void;
}

/** Dialog shown before a classic round: choose which question categories to play. */
export function CategoryPicker({ initial, starting, onStart, onClose }: CategoryPickerProps) {
  /** Categories that have enough questions to play; null while loading. */
  const [available, setAvailable] = useState<Category[] | null>(null);
  const [selected, setSelected] = useState<ReadonlySet<Category>>(new Set());
  const [error, setError] = useState<string | null>(null);
  const options = available ?? [];
  const allSelected = options.length > 0 && selected.size === options.length;

  const load = useCallback(() => {
    setError(null);
    api
      .categories()
      .then((list) => {
        const kept = initial ? list.filter((category) => initial.includes(category)) : list;
        setAvailable(list);
        setSelected(new Set(kept.length > 0 ? kept : list));
      })
      .catch((err: unknown) => setError(err instanceof Error ? err.message : 'Could not load the categories.'));
  }, [initial]);

  // Load once per opening.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(load, []);

  const toggle = (category: Category): void => {
    setSelected((current) => {
      const next = new Set(current);
      if (!next.delete(category)) next.add(category);
      return next;
    });
  };

  return (
    <Modal
      open
      title="Choose your categories"
      onClose={onClose}
      actions={
        <button
          type="button"
          className="btn btn--primary"
          disabled={starting || selected.size === 0}
          onClick={() => onStart(allSelected ? null : options.filter((category) => selected.has(category)))}
        >
          {starting ? <span className="spinner spinner--small" aria-hidden="true" /> : <Play size={20} aria-hidden="true" />}
          {starting ? 'Preparing new questions…' : 'Start Game'}
        </button>
      }
    >
      {error && (
        <div className="empty-state" role="alert">
          <p>{error}</p>
          <button type="button" className="btn btn--secondary btn--small" onClick={load}>
            <RotateCcw size={16} aria-hidden="true" /> Try again
          </button>
        </div>
      )}
      {!available && !error && (
        <div className="loading-inline" role="status">
          <span className="spinner" aria-hidden="true" /> Loading categories…
        </div>
      )}
      {available && (
        <>
          <div className="category-picker__bar">
            <span aria-live="polite">
              {selected.size === 0 ? 'Pick at least one category' : `${selected.size} of ${options.length} selected`}
            </span>
            <button type="button" className="link-button" onClick={() => setSelected(new Set(allSelected ? [] : options))}>
              {allSelected ? 'Clear all' : 'Select all'}
            </button>
          </div>
          <div className="category-picker" role="group" aria-label="Question categories">
            {options.map((category) => {
              const Icon = category === 'exam' ? Sparkles : ICONS[category];
              const isOn = selected.has(category);
              return (
                <button
                  key={category}
                  type="button"
                  className={`category-option ${isOn ? 'is-selected' : ''}`}
                  aria-pressed={isOn}
                  onClick={() => toggle(category)}
                >
                  <Icon size={20} aria-hidden="true" />
                  <span>{CATEGORY_LABELS[category]}</span>
                  <span className="category-option__check" aria-hidden="true">
                    {isOn && <Check size={14} strokeWidth={3} />}
                  </span>
                </button>
              );
            })}
          </div>
        </>
      )}
    </Modal>
  );
}
