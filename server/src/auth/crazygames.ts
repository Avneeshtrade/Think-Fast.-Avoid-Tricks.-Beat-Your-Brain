import { decodeJwt, importSPKI, jwtVerify, type CryptoKey } from 'jose';
import { badRequest, unauthorized } from '../errors';

/**
 * Verifies the JWT returned by the CrazyGames SDK's `user.getUserToken()`.
 *
 * - Signature: RS256, public key from https://sdk.crazygames.com/publicKey.json.
 *   CrazyGames may rotate the key, so it is cached briefly and re-fetched once
 *   whenever a token fails to verify.
 * - The token's `gameId` must match CRAZYGAMES_GAME_ID (CrazyGames requirement).
 */

export interface CrazyGamesProfile {
  /** Stable, unique CrazyGames user id. Always link accounts on this, never on username. */
  userId: string;
  gameId: string;
  username: string;
  profilePictureUrl: string | null;
}

export type CrazyGamesVerifier = (token: string) => Promise<CrazyGamesProfile>;

export const CRAZYGAMES_PUBLIC_KEY_URL = 'https://sdk.crazygames.com/publicKey.json';
const KEY_CACHE_MS = 10 * 60 * 1000;

export interface CrazyGamesVerifierOptions {
  /** Your CrazyGames game id. Required in production. */
  gameId: string | null;
  isProduction: boolean;
  /**
   * Development only: accept tokens without checking the signature/expiry, e.g. the
   * demo token the SDK returns on localhost. Ignored when isProduction is true.
   */
  insecureDevTokens?: boolean;
  /** Override key loading (tests). */
  loadPublicKey?: () => Promise<string>;
}

async function fetchPublicKeyPem(): Promise<string> {
  const response = await fetch(CRAZYGAMES_PUBLIC_KEY_URL, { signal: AbortSignal.timeout(10_000) });
  if (!response.ok) throw new Error(`CrazyGames public key request failed (${response.status}).`);
  const body = (await response.json()) as { publicKey?: unknown };
  if (typeof body.publicKey !== 'string' || !body.publicKey.includes('PUBLIC KEY')) {
    throw new Error('CrazyGames public key response is malformed.');
  }
  return body.publicKey;
}

function toProfile(payload: Record<string, unknown>): CrazyGamesProfile {
  const { userId, gameId, username, profilePictureUrl } = payload;
  if (typeof userId !== 'string' || userId.length === 0 || userId.length > 200) throw unauthorized('Invalid CrazyGames token.');
  return {
    userId,
    gameId: gameId === undefined || gameId === null ? '' : String(gameId),
    username: typeof username === 'string' && username.trim() ? username.trim() : 'Player',
    profilePictureUrl: typeof profilePictureUrl === 'string' && /^https:\/\//.test(profilePictureUrl) ? profilePictureUrl : null,
  };
}

export function createCrazyGamesVerifier(options: CrazyGamesVerifierOptions): CrazyGamesVerifier {
  const loadPem = options.loadPublicKey ?? fetchPublicKeyPem;
  const insecure = Boolean(options.insecureDevTokens) && !options.isProduction;
  let cached: { key: CryptoKey; at: number } | null = null;

  const getKey = async (forceRefresh: boolean): Promise<CryptoKey> => {
    if (!forceRefresh && cached && Date.now() - cached.at < KEY_CACHE_MS) return cached.key;
    const key = await importSPKI(await loadPem(), 'RS256');
    cached = { key, at: Date.now() };
    return key;
  };

  const checkGame = (profile: CrazyGamesProfile): CrazyGamesProfile => {
    if (options.gameId) {
      if (profile.gameId !== options.gameId) throw unauthorized('This CrazyGames token belongs to a different game.');
    } else if (options.isProduction) {
      throw badRequest('CrazyGames sign-in is not configured on this server (set CRAZYGAMES_GAME_ID).');
    }
    return profile;
  };

  return async (token: string): Promise<CrazyGamesProfile> => {
    if (insecure) {
      try {
        return checkGame(toProfile(decodeJwt(token)));
      } catch (error) {
        if (error instanceof Error && 'statusCode' in error) throw error;
        throw unauthorized('Invalid CrazyGames token.');
      }
    }

    const verify = async (forceRefresh: boolean) =>
      (await jwtVerify(token, await getKey(forceRefresh), { algorithms: ['RS256'] })).payload as Record<string, unknown>;

    let payload: Record<string, unknown>;
    try {
      payload = await verify(false);
    } catch {
      // The key may have been rotated: fetch it again and retry once.
      try {
        payload = await verify(true);
      } catch {
        throw unauthorized('CrazyGames sign-in failed. Please try again.');
      }
    }
    return checkGame(toProfile(payload));
  };
}
