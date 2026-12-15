import { describe, expect, it } from 'vitest';

import { resolveRequestId } from './request-id';

describe('resolveRequestId', () => {
  it('keeps a safe incoming id', () => {
    expect(resolveRequestId('abc12345-req_id')).toBe('abc12345-req_id');
  });

  it.each([undefined, '', 'short', 'has spaces in it', 'new\nline-injection', 'x'.repeat(65)])(
    'replaces an unsafe id (%j) with a generated uuid',
    (value) => {
      expect(resolveRequestId(value)).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-/);
    },
  );

  it('ignores a repeated header', () => {
    expect(resolveRequestId(['abc12345', 'def67890'])).toMatch(/^[0-9a-f]{8}-/);
  });
});
