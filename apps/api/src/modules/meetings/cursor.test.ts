import { BadRequestException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';

import { decodeCursor, encodeCursor } from './cursor';

const id = '0192f6a0-0000-7000-8000-000000000001';

describe('meeting cursor', () => {
  it('round-trips', () => {
    const startTime = new Date('2027-01-05T10:30:00.123Z');
    expect(decodeCursor(encodeCursor({ startTime, id }))).toEqual({ startTime, id });
  });

  it.each([
    ['not base64 json', '%%%'],
    ['json of the wrong type', Buffer.from('42').toString('base64url')],
    ['null', Buffer.from('null').toString('base64url')],
    ['a bad date', Buffer.from(JSON.stringify({ t: 'tomorrow', id })).toString('base64url')],
    [
      'a missing id',
      Buffer.from(JSON.stringify({ t: '2027-01-05T10:30:00Z' })).toString('base64url'),
    ],
    [
      'an id that is not a uuid',
      Buffer.from(JSON.stringify({ t: '2027-01-05T10:30:00Z', id: "1' OR '1'='1" })).toString(
        'base64url',
      ),
    ],
  ])('rejects %s', (_label, cursor) => {
    expect(() => decodeCursor(cursor)).toThrow(BadRequestException);
  });
});
