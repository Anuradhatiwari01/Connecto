import { describe, expect, it } from 'vitest';

import { makeMeeting } from '@/testing/app-render';
import { groupByDay, startOf, suggestedStart } from './days';

describe('groupByDay', () => {
  it('puts each meeting on its day in the zone, earliest first, and leaves out cancelled ones', () => {
    const meetings = [
      makeMeeting({ title: 'Late', scheduledAt: '2027-03-01T20:00:00Z' }),
      makeMeeting({ title: 'Early', scheduledAt: '2027-03-01T08:00:00Z' }),
      makeMeeting({ title: 'Gone', scheduledAt: '2027-03-01T09:00:00Z', status: 'cancelled' }),
      makeMeeting({ title: 'Next day in India', scheduledAt: '2027-03-01T19:00:00Z' }),
    ];

    const utc = groupByDay(meetings, 'UTC');
    expect([...utc.keys()]).toEqual(['2027-03-01']);
    expect(utc.get('2027-03-01')?.map((m) => m.title)).toEqual([
      'Early',
      'Next day in India',
      'Late',
    ]);

    const india = groupByDay(meetings, 'Asia/Kolkata');
    expect(india.get('2027-03-01')?.map((m) => m.title)).toEqual(['Early']);
    expect(india.get('2027-03-02')?.map((m) => m.title)).toEqual(['Next day in India', 'Late']);
  });

  it('places an instant meeting by when it was created', () => {
    const instant = makeMeeting({ scheduledAt: null, createdAt: '2027-03-05T10:00:00Z' });

    expect(startOf(instant)).toBe('2027-03-05T10:00:00Z');
    expect([...groupByDay([instant], 'UTC').keys()]).toEqual(['2027-03-05']);
  });
});

describe('suggestedStart', () => {
  const now = new Date('2027-03-01T10:10:00Z');

  it('is 09:00 on a later day, in the zone', () => {
    expect(suggestedStart('2027-03-04', '2027-03-01', 'UTC', now)?.toISOString()).toBe(
      '2027-03-04T09:00:00.000Z',
    );
    expect(suggestedStart('2027-03-04', '2027-03-01', 'Asia/Kolkata', now)?.toISOString()).toBe(
      '2027-03-04T03:30:00.000Z',
    );
  });

  it('is the next whole hour, at least half an hour away, for today', () => {
    expect(suggestedStart('2027-03-01', '2027-03-01', 'UTC', now)?.toISOString()).toBe(
      '2027-03-01T11:00:00.000Z',
    );
    const late = new Date('2027-03-01T10:40:00Z');
    expect(suggestedStart('2027-03-01', '2027-03-01', 'UTC', late)?.toISOString()).toBe(
      '2027-03-01T12:00:00.000Z',
    );
  });

  it('is nothing when the rest of today is too short, or the day is over', () => {
    const night = new Date('2027-03-01T23:45:00Z');
    expect(suggestedStart('2027-03-01', '2027-03-01', 'UTC', night)).toBeNull();
    expect(suggestedStart('2027-02-28', '2027-03-01', 'UTC', now)).toBeNull();
  });
});
