import { useCallback, useEffect, useMemo, useState } from 'react';
import type { PublicUser } from '../game/types/game.types';
import { api, onAuthLost, refreshSession, setAccessToken } from '../services/apiClient';
import { GAME_RULES } from '../game/config/gameConfig';

export type AuthStatus = 'loading' | 'authenticated' | 'anonymous';

export interface AuthController {
  status: AuthStatus;
  user: PublicUser | null;
  googleClientId: string | null;
  /** Answer time per question, from the server (set on the Admin page). */
  secondsPerQuestion: number;
  setSecondsPerQuestion: (seconds: number) => void;
  /** True when the server could not be reached while restoring the session. */
  serverUnavailable: boolean;
  login: (email: string, password: string) => Promise<void>;
  signup: (email: string, password: string, displayName: string) => Promise<void>;
  loginWithGoogle: (credential: string) => Promise<void>;
  logout: () => Promise<void>;
  setUser: (user: PublicUser) => void;
  retry: () => void;
}

/**
 * Session management. On load it silently exchanges the httpOnly refresh
 * cookie for a JWT access token, so players stay signed in across refreshes.
 */
export function useAuth(): AuthController {
  const [status, setStatus] = useState<AuthStatus>('loading');
  const [user, setUserState] = useState<PublicUser | null>(null);
  const [googleClientId, setGoogleClientId] = useState<string | null>(null);
  const [serverUnavailable, setServerUnavailable] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [secondsPerQuestion, setSecondsPerQuestion] = useState<number>(GAME_RULES.secondsPerQuestion);

  useEffect(() => {
    let cancelled = false;
    setStatus('loading');
    (async () => {
      try {
        const [config, session] = await Promise.all([api.authConfig().catch(() => null), refreshSession()]);
        if (cancelled) return;
        setGoogleClientId(config?.googleClientId ?? null);
        if (config?.secondsPerQuestion) setSecondsPerQuestion(config.secondsPerQuestion);
        setServerUnavailable(false);
        if (session) {
          setUserState(session.user);
          setStatus('authenticated');
        } else {
          setStatus('anonymous');
        }
      } catch {
        if (cancelled) return;
        setServerUnavailable(true);
        setStatus('anonymous');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [attempt]);

  // If a request finds the session is gone (e.g. logged out on another device), drop to anonymous.
  useEffect(() => {
    onAuthLost(() => {
      setAccessToken(null);
      setUserState(null);
      setStatus('anonymous');
    });
    return () => onAuthLost(null);
  }, []);

  const login = useCallback(async (email: string, password: string) => {
    const auth = await api.login(email, password);
    setUserState(auth.user);
    setStatus('authenticated');
  }, []);

  const signup = useCallback(async (email: string, password: string, displayName: string) => {
    const auth = await api.signup(email, password, displayName);
    setUserState(auth.user);
    setStatus('authenticated');
  }, []);

  const loginWithGoogle = useCallback(async (credential: string) => {
    const auth = await api.google(credential);
    setUserState(auth.user);
    setStatus('authenticated');
  }, []);

  const logout = useCallback(async () => {
    try {
      await api.logout();
    } catch {
      // Even if the server is unreachable, forget the session locally.
    }
    setUserState(null);
    setStatus('anonymous');
  }, []);

  const retry = useCallback(() => setAttempt((n) => n + 1), []);

  return useMemo(
    () => ({ status, user, googleClientId, secondsPerQuestion, setSecondsPerQuestion, serverUnavailable, login, signup, loginWithGoogle, logout, setUser: setUserState, retry }),
    [status, user, googleClientId, secondsPerQuestion, serverUnavailable, login, signup, loginWithGoogle, logout, retry],
  );
}
