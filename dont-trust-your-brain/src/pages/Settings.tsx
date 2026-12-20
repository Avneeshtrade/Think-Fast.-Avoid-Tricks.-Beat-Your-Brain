import { useState, type ReactNode } from 'react';
import { LogOut, Music, RotateCcw, Save, Sparkles, Volume2 } from 'lucide-react';
import { Header } from '../components/Header';
import { Modal } from '../components/Modal';
import { DIFFICULTY_LABELS } from '../game/config/gameConfig';
import type { Difficulty, PublicUser, Settings as SettingsData } from '../game/types/game.types';
import { api } from '../services/apiClient';

interface SettingsProps {
  settings: SettingsData;
  user: PublicUser | null;
  platform: 'crazygames' | 'web';
  canLogin: boolean;
  onChange: (patch: Partial<SettingsData>) => void;
  onReset: () => Promise<void>;
  onUserUpdated: (user: PublicUser) => void;
  onLogout: () => void;
  onLogin: () => void;
  onBack: () => void;
}

const DIFFICULTY_HINTS: Record<Difficulty, string> = {
  easy: 'Mostly easy questions with a few medium ones.',
  medium: 'Starts easy and ramps up to hard.',
  hard: 'Medium warm-up, then hard questions only.',
};

interface ToggleProps {
  id: string;
  label: string;
  description: string;
  checked: boolean;
  icon: ReactNode;
  onChange: (value: boolean) => void;
}

function Toggle({ id, label, description, checked, icon, onChange }: ToggleProps) {
  return (
    <div className="setting-row">
      <div className="setting-row__icon">{icon}</div>
      <label htmlFor={id} className="setting-row__text">
        <strong>{label}</strong>
        <span>{description}</span>
      </label>
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        className={`switch ${checked ? 'switch--on' : ''}`}
        onClick={() => onChange(!checked)}
      >
        <span className="switch__thumb" />
      </button>
    </div>
  );
}

export function Settings({ settings, user, platform, canLogin, onChange, onReset, onUserUpdated, onLogout, onLogin, onBack }: SettingsProps) {
  const [confirmReset, setConfirmReset] = useState(false);
  const [resetDone, setResetDone] = useState(false);
  const [resetError, setResetError] = useState<string | null>(null);
  const [resetting, setResetting] = useState(false);
  const [name, setName] = useState(user?.displayName ?? '');
  const [nameStatus, setNameStatus] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const [savingName, setSavingName] = useState(false);
  const onCrazyGames = platform === 'crazygames';

  const saveName = async (): Promise<void> => {
    const trimmed = name.trim();
    if (trimmed.length < 2 || trimmed.length > 30) {
      setNameStatus({ kind: 'error', text: 'Display name must be 2–30 characters.' });
      return;
    }
    setSavingName(true);
    try {
      onUserUpdated(await api.updateDisplayName(trimmed));
      setNameStatus({ kind: 'ok', text: 'Display name saved.' });
    } catch (err) {
      setNameStatus({ kind: 'error', text: err instanceof Error ? err.message : 'Could not save.' });
    } finally {
      setSavingName(false);
    }
  };

  const doReset = async (): Promise<void> => {
    setResetting(true);
    setResetError(null);
    try {
      await onReset();
      setResetDone(true);
      setConfirmReset(false);
    } catch (err) {
      setResetError(err instanceof Error ? err.message : 'Could not reset progress.');
      setConfirmReset(false);
    } finally {
      setResetting(false);
    }
  };

  return (
    <main className="page info-page">
      <Header title="Settings" subtitle={user ? 'Saved to your account' : 'Saved on this device'} onBack={onBack} />

      <section className="card">
        <h2>Account</h2>
        {user && onCrazyGames ? (
          // CrazyGames rule: name and avatar come from the CrazyGames account; no in-game editing or logout.
          <p className="muted account-email">
            Logged in as <strong>{user.displayName}</strong> with your CrazyGames account. Change your name or avatar on CrazyGames.
          </p>
        ) : user ? (
          <>
            <p className="muted account-email">
              {user.email ?? user.displayName} · {[user.hasPassword && 'Email & password', user.hasGoogle && 'Google'].filter(Boolean).join(' + ')}
            </p>
            <label className="field">
              <span>Display name</span>
              <div className="field__inline">
                <input type="text" value={name} maxLength={30} onChange={(event) => setName(event.target.value)} />
                <button type="button" className="btn btn--secondary" onClick={() => void saveName()} disabled={savingName}>
                  <Save size={18} aria-hidden="true" /> Save
                </button>
              </div>
            </label>
            {nameStatus && <p className={nameStatus.kind === 'ok' ? 'success-text' : 'form-error'}>{nameStatus.text}</p>}
            <button type="button" className="btn btn--ghost account-logout" onClick={onLogout}>
              <LogOut size={18} aria-hidden="true" /> Log out
            </button>
          </>
        ) : (
          <>
            <p className="muted">
              You are playing as a guest; your progress is saved on this device.
              {canLogin && ' Log in to save your scores, achievements and settings to your account.'}
            </p>
            {canLogin && (
              <button type="button" className="btn btn--ghost account-logout" onClick={onLogin}>
                {onCrazyGames ? 'Login with CrazyGames' : 'Log in / Sign up'}
              </button>
            )}
          </>
        )}
      </section>

      <section className="card">
        <h2>Audio &amp; display</h2>
        <Toggle
          id="sound-toggle"
          label="Sound effects"
          description="Answer, timer and achievement sounds."
          checked={settings.soundEnabled}
          icon={<Volume2 size={20} />}
          onChange={(value) => onChange({ soundEnabled: value })}
        />
        <Toggle
          id="music-toggle"
          label="Music"
          description="Soft synth background loop."
          checked={settings.musicEnabled}
          icon={<Music size={20} />}
          onChange={(value) => onChange({ musicEnabled: value })}
        />
        <Toggle
          id="animation-toggle"
          label="Animations"
          description="Particles, transitions and countdown effects."
          checked={settings.animationsEnabled}
          icon={<Sparkles size={20} />}
          onChange={(value) => onChange({ animationsEnabled: value })}
        />
      </section>

      <section className="card">
        <h2>Difficulty</h2>
        <div className="segmented" role="radiogroup" aria-label="Difficulty">
          {(['easy', 'medium', 'hard'] as const).map((level) => (
            <button
              key={level}
              type="button"
              role="radio"
              aria-checked={settings.difficulty === level}
              className={`segmented__option ${settings.difficulty === level ? 'is-active' : ''}`}
              onClick={() => onChange({ difficulty: level })}
            >
              {DIFFICULTY_LABELS[level]}
            </button>
          ))}
        </div>
        <p className="muted">{DIFFICULTY_HINTS[settings.difficulty]} The Daily Challenge always uses Medium.</p>
      </section>

      <section className="card card--danger">
        <h2>Reset progress</h2>
        <p className="muted">
          {user
            ? 'Clears your best score, statistics, achievements, daily records and game history. Your account and settings are kept.'
            : 'Clears your best score, statistics, achievements and daily records on this device. Your settings are kept.'}
        </p>
        {resetDone && <p className="success-text" role="status">Progress has been reset.</p>}
        {resetError && <p className="form-error" role="alert">{resetError}</p>}
        <button type="button" className="btn btn--danger" onClick={() => setConfirmReset(true)}>
          <RotateCcw size={18} aria-hidden="true" /> Reset game progress
        </button>
      </section>

      <Modal
        open={confirmReset}
        title="Reset all progress?"
        onClose={() => setConfirmReset(false)}
        actions={
          <>
            <button type="button" className="btn btn--ghost" onClick={() => setConfirmReset(false)}>
              Cancel
            </button>
            <button
              type="button"
              className="btn btn--danger"
              disabled={resetting}
              onClick={() => void doReset()}
            >
              {resetting ? 'Resetting…' : 'Yes, reset'}
            </button>
          </>
        }
      >
        <p>This permanently deletes your best score, statistics, achievements and game history from your account. It cannot be undone.</p>
      </Modal>
    </main>
  );
}
