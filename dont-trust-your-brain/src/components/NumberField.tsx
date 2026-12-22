import { useState } from 'react';

interface NumberFieldProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  disabled?: boolean;
  onChange: (value: number) => void;
}

/** Number input that can be cleared while typing and settles on a valid value when you leave it. */
export function NumberField({ label, value, min, max, step = 1, disabled, onChange }: NumberFieldProps) {
  const [draft, setDraft] = useState<string | null>(null);
  const clamp = (raw: string): number => {
    const number = Number(raw);
    if (raw.trim() === '' || !Number.isFinite(number)) return value;
    return Math.min(max, Math.max(min, Math.round(number / step) * step));
  };
  return (
    <label className="field">
      <span>{label}</span>
      <input
        type="number"
        min={min}
        max={max}
        step={step}
        disabled={disabled}
        value={draft ?? value}
        onChange={(e) => {
          setDraft(e.target.value);
          onChange(clamp(e.target.value));
        }}
        onBlur={() => setDraft(null)}
      />
    </label>
  );
}
