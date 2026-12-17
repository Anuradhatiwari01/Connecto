import { describe, expect, it } from 'vitest';

import { helpers, useApp } from '../../testing/meeting-harness';

describe('POST /meetings/join/guest rate limit (integration)', () => {
  const h = useApp({ rateLimit: true });
  const { http } = helpers(h);

  it('stops guessing after 10 attempts a minute from one address', async () => {
    const attempt = () =>
      http()
        .post('/meetings/join/guest')
        .send({ token: 'a'.repeat(43), name: 'Priya' });

    for (let i = 0; i < 10; i += 1) {
      await attempt().expect(404);
    }
    const blocked = await attempt().expect(429);
    expect(JSON.stringify(blocked.body)).not.toContain('a'.repeat(43));
  });
});
