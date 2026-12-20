import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from 'jose';
import { badRequest, unauthorized } from '../errors';

/**
 * Verifies Google ID tokens returned by "Sign in with Google" (Google Identity Services).
 * Checks the signature against Google's public keys, the issuer, the audience
 * (your OAuth client ID), expiry, and that the email is verified.
 */

export interface GoogleProfile {
  sub: string;
  email: string;
  name: string;
  picture: string | null;
}

export type GoogleVerifier = (credential: string) => Promise<GoogleProfile>;

const GOOGLE_ISSUERS = ['https://accounts.google.com', 'accounts.google.com'];
const GOOGLE_JWKS_URL = new URL('https://www.googleapis.com/oauth2/v3/certs');

export function createGoogleVerifier(clientId: string | null, keySet?: JWTVerifyGetKey): GoogleVerifier {
  // Keys are fetched lazily and cached by jose.
  const jwks = keySet ?? createRemoteJWKSet(GOOGLE_JWKS_URL);

  return async (credential: string): Promise<GoogleProfile> => {
    if (!clientId) throw badRequest('Google sign-in is not configured on this server.');
    let payload;
    try {
      ({ payload } = await jwtVerify(credential, jwks, { issuer: GOOGLE_ISSUERS, audience: clientId }));
    } catch {
      throw unauthorized('Google sign-in failed. Please try again.');
    }
    const emailVerified = payload.email_verified === true || payload.email_verified === 'true';
    if (typeof payload.sub !== 'string' || typeof payload.email !== 'string' || !emailVerified) {
      throw unauthorized('Your Google account email is not verified.');
    }
    const name = typeof payload.name === 'string' && payload.name.trim() ? payload.name.trim() : payload.email.split('@')[0];
    return {
      sub: payload.sub,
      email: payload.email.toLowerCase(),
      name,
      picture: typeof payload.picture === 'string' ? payload.picture : null,
    };
  };
}
