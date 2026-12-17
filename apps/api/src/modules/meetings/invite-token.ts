import { createHash, randomBytes } from 'node:crypto';

/** 256 random bits, so a token cannot be guessed and need not be slow to hash. */
const TOKEN_BYTES = 32;

/** What a token looks like on the wire: URL safe, so it can sit in a link. */
export const INVITE_TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

export function generateInviteToken(): { token: string; hash: string } {
  const token = randomBytes(TOKEN_BYTES).toString('base64url');
  return { token, hash: hashInviteToken(token) };
}

/** The only form of a token that is stored. SHA-256 is enough because the input is already random. */
export function hashInviteToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}
