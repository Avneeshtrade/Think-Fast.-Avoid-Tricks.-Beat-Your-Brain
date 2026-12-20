/**
 * CrazyGames HTML5 SDK v3 wrapper.
 *
 * The CrazyGames build (`npm run build:crazygames`, VITE_PLATFORM=crazygames) follows the
 * CrazyGames account rules:
 *  - the player's identity comes from their CrazyGames account (no in-game username/avatar),
 *  - no other login flows (no email/password, no Google) and no in-game logout,
 *  - guests can always play; "Login with CrazyGames" is offered but never forced.
 *
 * In every other build these helpers are inert and the SDK script is never loaded.
 */

export const IS_CRAZYGAMES = import.meta.env.VITE_PLATFORM === 'crazygames';

const SDK_URL = 'https://sdk.crazygames.com/crazygames-sdk-v3.js';

export interface CrazyGamesUser {
  username: string;
  profilePictureUrl: string;
}

interface CrazyGamesSdk {
  init: () => Promise<void>;
  environment: 'local' | 'crazygames' | 'disabled';
  game: {
    loadingStart: () => void;
    loadingStop: () => void;
    gameplayStart: () => void;
    gameplayStop: () => void;
  };
  user: {
    isUserAccountAvailable: boolean;
    getUser: () => Promise<CrazyGamesUser | null>;
    getUserToken: () => Promise<string>;
    showAuthPrompt: () => Promise<CrazyGamesUser | null>;
    addAuthListener: (listener: (user: CrazyGamesUser | null) => void) => void;
    removeAuthListener: (listener: (user: CrazyGamesUser | null) => void) => void;
  };
}

declare global {
  interface Window {
    CrazyGames?: { SDK: CrazyGamesSdk };
  }
}

let sdkPromise: Promise<CrazyGamesSdk | null> | null = null;

/** The SDK must never block the game: every call gives up after a few seconds. */
const SDK_TIMEOUT_MS = 6000;
function withTimeout<T>(promise: Promise<T>, fallback: T, ms = SDK_TIMEOUT_MS): Promise<T> {
  return new Promise((resolve) => {
    const timer = window.setTimeout(() => resolve(fallback), ms);
    promise.then(
      (value) => {
        window.clearTimeout(timer);
        resolve(value);
      },
      () => {
        window.clearTimeout(timer);
        resolve(fallback);
      },
    );
  });
}

/** True only when the game really runs on CrazyGames (or the SDK's localhost test mode). */
function accountsUsable(sdk: CrazyGamesSdk | null): sdk is CrazyGamesSdk {
  return Boolean(sdk && sdk.environment !== 'disabled' && sdk.user.isUserAccountAvailable);
}

function loadScript(): Promise<void> {
  return new Promise((resolve, reject) => {
    if (window.CrazyGames?.SDK) return resolve();
    const script = document.createElement('script');
    script.src = SDK_URL;
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error('Could not load the CrazyGames SDK.'));
    document.head.appendChild(script);
  });
}

/** Loads and initializes the SDK once. Resolves null outside the CrazyGames build or if it fails. */
export function getSdk(): Promise<CrazyGamesSdk | null> {
  if (!IS_CRAZYGAMES) return Promise.resolve(null);
  sdkPromise ??= withTimeout(
    (async () => {
      try {
        await loadScript();
        const sdk = window.CrazyGames?.SDK;
        if (!sdk) return null;
        await sdk.init();
        return sdk;
      } catch (error) {
        console.warn('[crazygames] SDK unavailable:', error);
        return null;
      }
    })(),
    null,
  );
  return sdkPromise;
}

function errorCode(error: unknown): string | null {
  if (typeof error === 'object' && error !== null && 'code' in error) return String((error as { code: unknown }).code);
  return null;
}

/** True when the player can log in with CrazyGames here (false on some partner sites). */
export async function isAccountAvailable(): Promise<boolean> {
  return accountsUsable(await getSdk());
}

/**
 * JWT for the CrazyGames account that is logged in right now, or null for a guest
 * (`userNotAuthenticated`). The backend verifies it and maps the userId to a game account.
 */
export async function getUserToken(): Promise<string | null> {
  const sdk = await getSdk();
  if (!accountsUsable(sdk)) return null;
  try {
    return await withTimeout(sdk.user.getUserToken(), null);
  } catch (error) {
    if (errorCode(error) !== 'userNotAuthenticated') console.warn('[crazygames] getUserToken failed:', error);
    return null;
  }
}

/** Opens the CrazyGames login prompt. Only call this from a player's click, never automatically. */
export async function showAuthPrompt(): Promise<boolean> {
  const sdk = await getSdk();
  if (!accountsUsable(sdk)) return false;
  try {
    // No time limit here: the player may take a while to log in.
    return (await sdk.user.showAuthPrompt()) !== null;
  } catch (error) {
    // userCancelled is a normal outcome.
    if (errorCode(error) !== 'userCancelled') console.warn('[crazygames] showAuthPrompt failed:', error);
    return false;
  }
}

/** Calls `listener` when the player logs in on CrazyGames while playing. Returns an unsubscribe function. */
export function onAuthChange(listener: (user: CrazyGamesUser | null) => void): () => void {
  let active = true;
  let registered: ((user: CrazyGamesUser | null) => void) | null = null;
  void getSdk().then((sdk) => {
    if (!sdk || !active) return;
    registered = (user) => listener(user);
    sdk.user.addAuthListener(registered);
  });
  return () => {
    active = false;
    if (registered) void getSdk().then((sdk) => sdk?.user.removeAuthListener(registered as (user: CrazyGamesUser | null) => void));
  };
}

/** Gameplay events: CrazyGames uses them to time ads and measure play. */
let inGameplay = false;
export function gameplayStart(): void {
  if (inGameplay) return;
  inGameplay = true;
  void getSdk().then((sdk) => sdk?.game.gameplayStart());
}
export function gameplayStop(): void {
  if (!inGameplay) return;
  inGameplay = false;
  void getSdk().then((sdk) => sdk?.game.gameplayStop());
}

export function loadingStart(): void {
  void getSdk().then((sdk) => sdk?.game.loadingStart());
}
export function loadingStop(): void {
  void getSdk().then((sdk) => sdk?.game.loadingStop());
}
