import { describe, expect, it } from 'vitest';

import { generateInviteToken, hashInviteToken, INVITE_TOKEN_PATTERN } from './invite-token';

describe('invite tokens', () => {
  it('are URL safe and long enough to be unguessable', () => {
    const { token } = generateInviteToken();

    expect(token).toMatch(INVITE_TOKEN_PATTERN);
    expect(token).toHaveLength(43);
  });

  it('are different every time', () => {
    const tokens = new Set(Array.from({ length: 200 }, () => generateInviteToken().token));

    expect(tokens.size).toBe(200);
  });

  it('are stored only as a hash that does not contain the token', () => {
    const { token, hash } = generateInviteToken();

    expect(hash).toBe(hashInviteToken(token));
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    expect(hash).not.toContain(token);
    expect(hashInviteToken(`${token}x`)).not.toBe(hash);
  });

  it('are matched by shape before they are hashed', () => {
    expect(INVITE_TOKEN_PATTERN.test('short')).toBe(false);
    expect(INVITE_TOKEN_PATTERN.test(`${'a'.repeat(42)}!`)).toBe(false);
    expect(INVITE_TOKEN_PATTERN.test('a'.repeat(44))).toBe(false);
  });
});
