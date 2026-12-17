import { describe, expect, it } from 'vitest';

import { checkGuestName, INVITE_TOKEN, MAX_GUEST_NAME_LENGTH } from './guest-name';

describe('checkGuestName', () => {
  it('trims the name and accepts ordinary names, including accents and other scripts', () => {
    expect(checkGuestName('  Priya  ')).toEqual({ ok: true, name: 'Priya' });
    expect(checkGuestName('José Núñez-O’Brien')).toMatchObject({ ok: true });
    expect(checkGuestName('李小龍')).toMatchObject({ ok: true });
  });

  it.each(['', '   ', '\t\n'])('asks for a name when given %j', (input) => {
    const check = checkGuestName(input);
    expect(check).toMatchObject({ ok: false });
    expect(check.ok === false && check.message).toMatch(/Enter your name/);
  });

  it('allows the longest name and refuses one more character', () => {
    expect(checkGuestName('a'.repeat(MAX_GUEST_NAME_LENGTH))).toMatchObject({ ok: true });
    expect(checkGuestName('a'.repeat(MAX_GUEST_NAME_LENGTH + 1))).toMatchObject({ ok: false });
  });

  it.each(['Pri\u0000ya', 'Pri‮ya', 'Pri\nya', 'Pri​ya'])(
    'refuses control and formatting characters in %j',
    (input) => {
      expect(checkGuestName(input)).toMatchObject({ ok: false });
    },
  );
});

describe('INVITE_TOKEN', () => {
  it('matches only the 43 URL-safe characters a token has', () => {
    expect(INVITE_TOKEN.test('a'.repeat(43))).toBe(true);
    expect(INVITE_TOKEN.test('A-_0'.repeat(10) + 'abc')).toBe(true);
    expect(INVITE_TOKEN.test('a'.repeat(42))).toBe(false);
    expect(INVITE_TOKEN.test('a'.repeat(44))).toBe(false);
    expect(INVITE_TOKEN.test(`${'a'.repeat(42)}/`)).toBe(false);
    expect(INVITE_TOKEN.test(`${'a'.repeat(42)}\n`)).toBe(false);
  });
});
