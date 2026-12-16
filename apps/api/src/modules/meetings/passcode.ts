import { randomBytes, scrypt as scryptCallback, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const scrypt = promisify(scryptCallback) as (
  password: string,
  salt: Buffer,
  keylen: number,
) => Promise<Buffer>;

const KEY_LENGTH = 32;
const SCHEME = 'scrypt';

/** Stored as "scrypt$<salt>$<hash>" (hex). A passcode is never stored or logged in clear. */
export async function hashPasscode(passcode: string): Promise<string> {
  const salt = randomBytes(16);
  const hash = await scrypt(passcode, salt, KEY_LENGTH);
  return `${SCHEME}$${salt.toString('hex')}$${hash.toString('hex')}`;
}

/** Constant-time check. A malformed stored value never matches. */
export async function verifyPasscode(passcode: string, stored: string): Promise<boolean> {
  const [scheme, saltHex, hashHex] = stored.split('$');
  if (scheme !== SCHEME || !saltHex || !hashHex) {
    return false;
  }
  const expected = Buffer.from(hashHex, 'hex');
  if (expected.length !== KEY_LENGTH) {
    return false;
  }
  const actual = await scrypt(passcode, Buffer.from(saltHex, 'hex'), KEY_LENGTH);
  return timingSafeEqual(actual, expected);
}
