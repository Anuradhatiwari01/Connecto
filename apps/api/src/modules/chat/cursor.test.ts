import { BadRequestException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';

import { decodeCursor, encodeCursor } from './cursor';

const id = '0192f6a0-0000-7000-8000-000000000001';

describe('message cursor', () => {
  it('round trips', () => {
    const createdAt = new Date('2026-12-16T10:00:00.123Z');
    expect(decodeCursor(encodeCursor({ createdAt, id }))).toEqual({ createdAt, id });
  });

  const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');

  it.each([
    ['not base64 json', 'not a cursor!'],
    ['json that is not an object', encode('text')],
    ['null', encode(null)],
    ['a bad time', encode({ t: 'yesterday', id })],
    ['a missing time', encode({ id })],
    ['an id that is not a uuid', encode({ t: '2026-12-16T10:00:00.000Z', id: "1' OR '1'='1" })],
    ['a missing id', encode({ t: '2026-12-16T10:00:00.000Z' })],
  ])('rejects %s with a 400', (_label, value) => {
    expect(() => decodeCursor(value)).toThrow(BadRequestException);
  });
});
