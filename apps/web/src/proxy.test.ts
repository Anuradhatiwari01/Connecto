// @vitest-environment node
import { NextRequest } from 'next/server';
import { describe, expect, it } from 'vitest';

import { SESSION_COOKIE } from '@/lib/server/session';
import { config, proxy } from './proxy';

const call = (path: string, cookie?: string) =>
  proxy(new NextRequest(`http://localhost:3000${path}`, { headers: cookie ? { cookie } : {} }));

describe('proxy', () => {
  it('sends someone with no session to sign in, remembering where they were going', () => {
    const response = call('/schedule?week=2');

    expect(response.status).toBe(307);
    expect(response.headers.get('location')).toBe(
      'http://localhost:3000/auth/login?returnTo=%2Fschedule%3Fweek%3D2',
    );
  });

  it('lets someone with a session cookie through', () => {
    const response = call('/schedule', `${SESSION_COOKIE}=sealed`);

    expect(response.headers.get('x-middleware-next')).toBe('1');
  });

  it.each([
    '/auth/login',
    '/auth/callback',
    '/auth/token',
    '/signed-out',
    '/api/meetings',
    '/join/guest/abc',
  ])('lets %s through with no session', (path) => {
    expect(call(path).headers.get('x-middleware-next')).toBe('1');
  });

  it.each([
    '/',
    '/chat',
    '/schedule',
    '/settings',
    '/authors',
    '/auth-admin',
    '/signed-outside',
    '/apiary',
    '/join/k3mq-x7dp-2wzn-hb4a',
    '/join/guest',
    '/join/guestx/abc',
  ])('guards %s', (path) => {
    expect(call(path).status).toBe(307);
  });

  it('does not run for Next static files', () => {
    const matcher = new RegExp(`^${config.matcher[0]}$`);

    expect(matcher.test('/_next/static/chunk.js')).toBe(false);
    expect(matcher.test('/favicon.ico')).toBe(false);
    expect(matcher.test('/chat')).toBe(true);
  });
});
