import { describe, expect, it } from 'vitest';

import { generateJoinCode } from './join-code';

describe('generateJoinCode', () => {
  it('produces four dash-separated groups of four lowercase base32 characters', () => {
    expect(generateJoinCode()).toMatch(/^([a-z2-7]{4}-){3}[a-z2-7]{4}$/);
  });

  it('does not repeat across many codes', () => {
    const codes = new Set(Array.from({ length: 5_000 }, generateJoinCode));
    expect(codes.size).toBe(5_000);
  });

  it('uses the whole alphabet, not a biased subset', () => {
    const seen = new Set(
      Array.from({ length: 2_000 }, generateJoinCode).join('').replaceAll('-', ''),
    );
    expect(seen.size).toBe(32);
  });
});
