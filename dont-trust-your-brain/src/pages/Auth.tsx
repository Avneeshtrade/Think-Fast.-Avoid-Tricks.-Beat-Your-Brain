import { useState, type FormEvent } from 'react';
import { Eye, EyeOff, LogIn, UserPlus } from 'lucide-react';
import { Header } from '../components/Header';
import { GoogleSignInButton } from '../components/GoogleSignInButton';
import type { AuthController } from '../hooks/useAuth';

interface AuthProps {
  auth: AuthController;
  initialMode?: 'login' | 'signup';
  onBack: () => void;
  onSuccess: () => void;
}

const EMAIL_PATTERN = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

function validate(mode: 'login' | 'signup', email: string, password: string, displayName: string): string | null {
  if (!EMAIL_PATTERN.test(email.trim())) return 'Enter a valid email address.';
  if (mode === 'login') return password ? null : 'Enter your password.';
  if (displayName.trim().length < 2 || displayName.trim().length > 30) return 'Display name must be 2–30 characters.';
  if (password.length < 8) return 'Password must be at least 8 characters.';
  if (!/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) return 'Password must contain a letter and a number.';
  return null;
}

/** Login / Sign up screen with email + password and "Continue with Google". */
export function Auth({ auth, initialMode = 'login', onBack, onSuccess }: AuthProps) {
  const [mode, setMode] = useState<'login' | 'signup'>(initialMode);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = async (action: () => Promise<void>): Promise<void> => {
    setSubmitting(true);
    setError(null);
    try {
      await action();
      onSuccess();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = (event: FormEvent): void => {
    event.preventDefault();
    const problem = validate(mode, email, password, displayName);
    if (problem) {
      setError(problem);
      return;
    }
    void run(() =>
      mode === 'login' ? auth.login(email.trim(), password) : auth.signup(email.trim(), password, displayName.trim()),
    );
  };

  const switchMode = (next: 'login' | 'signup'): void => {
    setMode(next);
    setError(null);
  };

  return (
    <main className="page info-page auth-page">
      <Header
        title={mode === 'login' ? 'Welcome back' : 'Create account'}
        subtitle="Sign in to save scores and climb the leaderboard"
        onBack={onBack}
      />

      {auth.serverUnavailable && (
        <div className="notice notice--warning" role="alert">
          The game server is not reachable right now.{' '}
          <button type="button" className="link-button" onClick={auth.retry}>
            Try again
          </button>
        </div>
      )}

      <section className="card">
        <div className="segmented" role="tablist" aria-label="Account">
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'login'}
            className={`segmented__option ${mode === 'login' ? 'is-active' : ''}`}
            onClick={() => switchMode('login')}
          >
            Log in
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'signup'}
            className={`segmented__option ${mode === 'signup' ? 'is-active' : ''}`}
            onClick={() => switchMode('signup')}
          >
            Sign up
          </button>
        </div>

        {auth.googleClientId ? (
          <>
            <GoogleSignInButton
              clientId={auth.googleClientId}
              disabled={submitting}
              onCredential={(credential) => void run(() => auth.loginWithGoogle(credential))}
            />
            <div className="divider">
              <span>or use email</span>
            </div>
          </>
        ) : null}

        <form className="auth-form" onSubmit={handleSubmit} noValidate>
          {mode === 'signup' && (
            <label className="field">
              <span>Display name</span>
              <input
                type="text"
                autoComplete="nickname"
                value={displayName}
                maxLength={30}
                onChange={(event) => setDisplayName(event.target.value)}
                placeholder="Shown on the leaderboard"
                required
              />
            </label>
          )}
          <label className="field">
            <span>Email</span>
            <input
              type="email"
              autoComplete="email"
              inputMode="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="you@example.com"
              required
            />
          </label>
          <label className="field">
            <span>Password</span>
            <div className="field__password">
              <input
                type={showPassword ? 'text' : 'password'}
                autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                placeholder={mode === 'signup' ? 'At least 8 characters, a letter and a number' : 'Your password'}
                required
              />
              <button
                type="button"
                className="field__toggle"
                onClick={() => setShowPassword((value) => !value)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
              >
                {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </div>
          </label>

          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}

          <button type="submit" className="btn btn--primary btn--large btn--block" disabled={submitting}>
            {submitting ? (
              <span className="spinner spinner--small" aria-hidden="true" />
            ) : mode === 'login' ? (
              <LogIn size={20} aria-hidden="true" />
            ) : (
              <UserPlus size={20} aria-hidden="true" />
            )}
            {mode === 'login' ? 'Log in' : 'Create account'}
          </button>
        </form>

        <p className="muted auth-switch">
          {mode === 'login' ? "Don't have an account? " : 'Already have an account? '}
          <button type="button" className="link-button" onClick={() => switchMode(mode === 'login' ? 'signup' : 'login')}>
            {mode === 'login' ? 'Sign up' : 'Log in'}
          </button>
        </p>
      </section>
    </main>
  );
}
