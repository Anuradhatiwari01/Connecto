import { describe, expect, it } from 'vitest';

import { safeReturnTo } from './return-to';

describe('safeReturnTo', () => {
  it.each(['/', '/chat', '/schedule/new?x=1#top', '/a%20b'])('keeps the local path %s', (path) => {
    expect(safeReturnTo(path)).toBe(path);
  });

  it.each([
    null,
    undefined,
    '',
    'chat',
    'https://evil.example.com',
    '//evil.example.com',
    '/\\evil.example.com',
    'javascript:alert(1)',
    '/ok\r\nSet-Cookie: x=1',
    '/ok\u0000',
    '/auth/login',
    '/auth',
  ])('falls back to home for %j', (value) => {
    expect(safeReturnTo(value)).toBe('/');
  });
});
