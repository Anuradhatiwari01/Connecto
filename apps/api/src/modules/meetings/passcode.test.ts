import { describe, expect, it } from 'vitest';

import { hashPasscode, verifyPasscode } from './passcode';

describe('passcode hashing', () => {
  it('accepts the right passcode and rejects a wrong one', async () => {
    const stored = await hashPasscode('482913');

    await expect(verifyPasscode('482913', stored)).resolves.toBe(true);
    await expect(verifyPasscode('482914', stored)).resolves.toBe(false);
    await expect(verifyPasscode('', stored)).resolves.toBe(false);
  });

  it('does not contain the passcode and differs between calls', async () => {
    const a = await hashPasscode('482913');
    const b = await hashPasscode('482913');

    expect(a).not.toContain('482913');
    expect(a).not.toBe(b);
  });

  it.each(['', 'plaintext', 'scrypt$$', 'scrypt$zz$zz', 'md5$aa$bb', 'scrypt$aa$bb'])(
    'never matches the malformed stored value %j',
    async (stored) => {
      await expect(verifyPasscode('482913', stored)).resolves.toBe(false);
    },
  );
});
