import { randomInt } from 'node:crypto';

// RFC 4648 base32, lowercase: 32 symbols, so each pick is an unbiased 5 bits.
const ALPHABET = 'abcdefghijklmnopqrstuvwxyz234567';
const GROUPS = 4;
const GROUP_LENGTH = 4;

/**
 * An unguessable join code such as "k3mq-x7dp-2wzn-hb4a": 16 symbols from a
 * cryptographic generator, which is 80 bits. It is never derived from the meeting
 * id or the time, so one code reveals nothing about another.
 */
export function generateJoinCode(): string {
  const groups: string[] = [];
  for (let g = 0; g < GROUPS; g += 1) {
    let group = '';
    for (let i = 0; i < GROUP_LENGTH; i += 1) {
      group += ALPHABET[randomInt(ALPHABET.length)];
    }
    groups.push(group);
  }
  return groups.join('-');
}

const CODE_SYMBOLS = /^[a-z2-7]{16}$/;

/**
 * Turns what a person typed or pasted ("K3MQ X7DP-2wzn hb4a") into the stored form, or
 * null if it cannot be a join code. Callers treat null like an unknown code.
 */
export function normalizeJoinCode(input: string): string | null {
  if (input.length > 64) {
    return null;
  }
  const compact = input.toLowerCase().replace(/[\s-]/g, '');
  if (!CODE_SYMBOLS.test(compact)) {
    return null;
  }
  return compact.match(/.{4}/g)?.join('-') ?? null;
}
