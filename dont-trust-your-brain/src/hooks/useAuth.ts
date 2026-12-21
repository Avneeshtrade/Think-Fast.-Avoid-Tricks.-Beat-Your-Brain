import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { PublicUser } from '../game/types/game.types';
import { api, onAuthLost, refreshSession, setAccessToken, setReauthenticator } from '../services/apiClient';
import * as crazygames from '../platform/crazygames';
import { GAME_RULES } from '../game/config/gameConfig';

export type AuthStatus = 'loading' | 'authenticated' | 'anonymous';

export interface AuthController {
  status: AuthStatus;
  user: PublicUser | null;
  googleClientId: string | null;
  /** 'crazygames' in the CrazyGames build: identity comes only from the CrazyGames account. */
  platform: 'crazygames' | 'web';
  /** Players who are not logged in can play (always true on CrazyGames). */
  allowGuestPlay: boolean;
  /** Answer time per question, from the server (QUESTION_SECONDS). */
  secondsPerQuestion: number;
  /** CrazyGames build: the "Login with CrazyGames" button can be shown. */
  crazyGamesLoginAvailable: boolean;
  /** Opens the CrazyGames login prompt (CrazyGames build, from a click only). */
  loginWithCrazyGames: () => Promise<void>;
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
  // Guests can play unless the server says otherwise (ALLOW_GUEST_PLAY=false), even if it cannot be reached.
  const [allowGuestPlay, setAllowGuestPlay] = useState(true);
  const [secondsPerQuestion, setSecondsPerQuestion] = useState<number>(GAME_RULES.secondsPerQuestion);
  const [crazyGamesLoginAvailable, setCrazyGamesLoginAvailable] = useState(false);
  const statusRef = useRef<AuthStatus>('loading');
  statusRef.current = status;
  const syncPending = useRef(false);

  /** Re-reads the CrazyGames account (after a login during play). Deduplicated. */
  const resyncCrazyGames = useCallback(() => {
    if (syncPending.current) return;
    syncPending.current = true;
    setAttempt((n) => n + 1);
  }, []);

  // ---- CrazyGames build ------------------------------------------------------
  // At every game start, ask the SDK who is logged in right now and exchange that
  // token for the linked game account. Guests (userNotAuthenticated) play without an account.
  useEffect(() => {
    if (!crazygames.IS_CRAZYGAMES) return undefined;
    let cancelled = false;
    if (statusRef.current !== 'authenticated') setStatus('loading');
    setReauthenticator(async () => {
      const token = await crazygames.getUserToken();
      if (!token) return null;
      try {
        return await api.crazygames(token);
      } catch {
        return null;
      }
    });
    (async () => {
      const [available, config, token] = await Promise.all([
        crazygames.isAccountAvailable(),
        api.authConfig().catch(() => null),
        crazygames.getUserToken(),
      ]);
      if (cancelled) return;
      setCrazyGamesLoginAvailable(available);
      setAllowGuestPlay(true);
      if (config?.secondsPerQuestion) setSecondsPerQuestion(config.secondsPerQuestion);
      setServerUnavailable(config === null);
      if (!token) {
        setAccessToken(null);
        setUserState(null);
        setStatus('anonymous');
        return;
      }
      try {
        const auth = await api.crazygames(token);
        if (cancelled) return;
        setUserState(auth.user);
        setStatus('authenticated');
      } catch {
        if (cancelled) return;
        // Server unreachable or token rejected: still let them play as a guest.
        setServerUnavailable(true);
        setAccessToken(null);
        setUserState(null);
        setStatus('anonymous');
      }
    })().finally(() => {
      syncPending.current = false;
      crazygames.loadingStop();
    });
    return () => {
      cancelled = true;
    };
  }, [attempt]);

  // A guest who logs in on CrazyGames while playing: switch to their account.
  // (Logging out on CrazyGames reloads the whole page, so nothing is needed for that.)
  useEffect(() => {
    if (!crazygames.IS_CRAZYGAMES) return undefined;
    return crazygames.onAuthChange((cgUser) => {
      if (cgUser && statusRef.current !== 'authenticated') resyncCrazyGames();
    });
  }, [resyncCrazyGames]);

  const loginWithCrazyGames = useCallback(async () => {
    if (await crazygames.showAuthPrompt()) resyncCrazyGames();
  }, [resyncCrazyGames]);

  // ---- Own website build ------------------------------------------------------
  useEffect(() => {
    if (crazygames.IS_CRAZYGAMES) return undefined;
    let cancelled = false;
    setStatus('loading');
    (async () => {
      try {
        const [config, session] = await Promise.all([api.authConfig().catch(() => null), refreshSession()]);
        if (cancelled) return;
        setGoogleClientId(config?.googleClientId ?? null);
        setAllowGuestPlay(config?.allowGuestPlay ?? true);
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

  const platform: 'crazygames' | 'web' = crazygames.IS_CRAZYGAMES ? 'crazygames' : 'web';

  return useMemo(
    () => ({
      status,
      user,
      googleClientId,
      platform,
      allowGuestPlay,
      secondsPerQuestion,
      crazyGamesLoginAvailable,
      loginWithCrazyGames,
      serverUnavailable,
      login,
      signup,
      loginWithGoogle,
      logout,
      setUser: setUserState,
      retry,
    }),
    [
      status,
      user,
      googleClientId,
      platform,
      allowGuestPlay,
      secondsPerQuestion,
      crazyGamesLoginAvailable,
      loginWithCrazyGames,
      serverUnavailable,
      login,
      signup,
      loginWithGoogle,
      logout,
      retry,
    ],
  );
}
