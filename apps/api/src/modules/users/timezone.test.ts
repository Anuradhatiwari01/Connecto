import { describe, expect, it } from 'vitest';

import { isValidTimeZone } from './timezone';

describe('isValidTimeZone', () => {
  it.each([
    'Europe/London',
    'Asia/Kolkata',
    'America/Argentina/Buenos_Aires',
    'America/Port-au-Prince',
    'UTC',
  ])('accepts %s', (input) => {
    expect(isValidTimeZone(input)).toBe(true);
  });

  it.each([
    '',
    'Mars/Olympus_Mons',
    'London',
    '+01:00',
    'GMT+1',
    'EST5EDT',
    'Europe/',
    'europe/london',
    'utc',
    42,
    null,
    undefined,
  ])('rejects %j', (input) => {
    expect(isValidTimeZone(input)).toBe(false);
  });

  it('rejects an oversized value without throwing', () => {
    expect(isValidTimeZone(`Europe/${'a'.repeat(100)}`)).toBe(false);
  });
});
