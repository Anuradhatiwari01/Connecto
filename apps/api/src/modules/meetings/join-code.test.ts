import { describe, expect, it } from 'vitest';

import { generateJoinCode, normalizeJoinCode } from './join-code';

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

describe('normalizeJoinCode', () => {
  it.each([
    ['k3mq-x7dp-2wzn-hb4a', 'k3mq-x7dp-2wzn-hb4a'],
    ['K3MQ-X7DP-2WZN-HB4A', 'k3mq-x7dp-2wzn-hb4a'],
    ['k3mqx7dp2wznhb4a', 'k3mq-x7dp-2wzn-hb4a'],
    ['  k3mq x7dp 2wzn hb4a ', 'k3mq-x7dp-2wzn-hb4a'],
  ])('accepts %j', (input, expected) => {
    expect(normalizeJoinCode(input)).toBe(expected);
  });

  it.each([
    '',
    'k3mq-x7dp-2wzn',
    'k3mq-x7dp-2wzn-hb4a-zzzz',
    'k3mq-x7dp-2wzn-hb4!',
    'k3mq-x7dp-2wzn-hb41', // 1 is not in the alphabet
    "k3mq' OR '1'='1",
    '../../etc/passwd',
  ])('rejects %j', (input) => {
    expect(normalizeJoinCode(input)).toBeNull();
  });

  it('accepts every code the generator makes', () => {
    for (let i = 0; i < 200; i += 1) {
      const code = generateJoinCode();
      expect(normalizeJoinCode(code)).toBe(code);
    }
  });
});
