import { describe, expect, it } from 'vitest';

import {
  addDays,
  addMonths,
  dayKeyOf,
  formatDay,
  formatTitle,
  rangeOf,
  startOfWeek,
  step,
  todayKey,
  weekdayOf,
  zonedMoment,
} from './calendar';

describe('day keys', () => {
  it('step across months and years', () => {
    expect(addDays('2027-02-28', 1)).toBe('2027-03-01');
    expect(addDays('2027-01-01', -1)).toBe('2026-12-31');
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
  });

  it('move by months, clamping to a shorter month', () => {
    expect(addMonths('2027-01-31', 1)).toBe('2027-02-28');
    expect(addMonths('2027-03-15', -3)).toBe('2026-12-15');
    expect(addMonths('2027-12-10', 1)).toBe('2028-01-10');
  });

  it('count weeks from Monday', () => {
    expect(weekdayOf('2027-03-01')).toBe(0); // a Monday
    expect(weekdayOf('2027-03-07')).toBe(6);
    expect(startOfWeek('2027-03-07')).toBe('2027-03-01');
    expect(startOfWeek('2027-03-01')).toBe('2027-03-01');
  });
});

describe('zones', () => {
  it('names the day a moment falls on in the zone, not in UTC', () => {
    const moment = new Date('2027-03-01T20:00:00Z');

    expect(dayKeyOf(moment, 'UTC')).toBe('2027-03-01');
    expect(dayKeyOf(moment, 'Asia/Kolkata')).toBe('2027-03-02'); // 01:30 next day
    expect(dayKeyOf(moment, 'America/Los_Angeles')).toBe('2027-03-01');
    expect(todayKey('Asia/Kolkata', moment)).toBe('2027-03-02');
  });

  it('finds the moment a zone’s clock shows a time', () => {
    expect(zonedMoment('2027-03-01', 9, 0, 'UTC').toISOString()).toBe('2027-03-01T09:00:00.000Z');
    expect(zonedMoment('2027-03-01', 0, 0, 'Asia/Kolkata').toISOString()).toBe(
      '2027-02-28T18:30:00.000Z',
    );
    expect(zonedMoment('2027-01-10', 0, 0, 'America/New_York').toISOString()).toBe(
      '2027-01-10T05:00:00.000Z',
    );
  });

  it('follows a clock change', () => {
    // New York moves to summer time on 14 March 2027, at 02:00.
    expect(zonedMoment('2027-03-13', 12, 0, 'America/New_York').toISOString()).toBe(
      '2027-03-13T17:00:00.000Z',
    );
    expect(zonedMoment('2027-03-14', 12, 0, 'America/New_York').toISOString()).toBe(
      '2027-03-14T16:00:00.000Z',
    );
    // Midnight after the change is still before it: the day is 23 hours long.
    const start = zonedMoment('2027-03-14', 0, 0, 'America/New_York').getTime();
    const next = zonedMoment('2027-03-15', 0, 0, 'America/New_York').getTime();
    expect((next - start) / 3_600_000).toBe(23);
  });

  it('round-trips a moment through its day', () => {
    for (const zone of ['UTC', 'Asia/Kolkata', 'Pacific/Auckland', 'America/Sao_Paulo']) {
      const midnight = zonedMoment('2027-06-15', 0, 0, zone);
      expect(dayKeyOf(midnight, zone)).toBe('2027-06-15');
      expect(dayKeyOf(new Date(midnight.getTime() - 1), zone)).toBe('2027-06-14');
    }
  });
});

describe('rangeOf', () => {
  it('pads a month to whole weeks, Monday to Sunday', () => {
    const { days } = rangeOf('month', '2027-03-15', 'UTC');

    expect(days[0]).toBe('2027-03-01'); // 1 March 2027 is a Monday
    expect(days.at(-1)).toBe('2027-04-04');
    expect(days).toHaveLength(35);
    expect(days.length % 7).toBe(0);
  });

  it('includes the neighbouring months’ days in the first and last week', () => {
    const { days } = rangeOf('month', '2027-02-10', 'UTC');

    expect(days[0]).toBe('2027-02-01');
    expect(days.at(-1)).toBe('2027-02-28');
    const may = rangeOf('month', '2027-05-10', 'UTC');
    expect(may.days[0]).toBe('2027-04-26');
    expect(may.days.at(-1)).toBe('2027-06-06');
    expect(may.days).toHaveLength(42);
  });

  it('is seven days for a week, whichever day inside it is picked', () => {
    const a = rangeOf('week', '2027-03-03', 'UTC');
    const b = rangeOf('week', '2027-03-07', 'UTC');

    expect(a.days).toEqual(b.days);
    expect(a.days[0]).toBe('2027-03-01');
    expect(a.days).toHaveLength(7);
  });

  it('asks the API for exactly the days shown, in the person’s zone', () => {
    const { from, to } = rangeOf('week', '2027-03-03', 'Asia/Kolkata');

    expect(from).toBe('2027-02-28T18:30:00.000Z'); // 1 March 00:00 in India
    expect(to).toBe('2027-03-07T18:30:00.000Z'); // 8 March 00:00 in India
  });

  it('never asks for more than the API allows', () => {
    for (let month = 1; month <= 12; month += 1) {
      const { from, to } = rangeOf(
        'month',
        `2027-${String(month).padStart(2, '0')}-10`,
        'Pacific/Auckland',
      );
      expect((Date.parse(to) - Date.parse(from)) / 86_400_000).toBeLessThanOrEqual(43);
    }
  });
});

describe('step', () => {
  it('moves a month or a week', () => {
    expect(step('month', '2027-03-31', 1)).toBe('2027-04-30');
    expect(step('month', '2027-03-15', -1)).toBe('2027-02-15');
    expect(step('week', '2027-03-15', 1)).toBe('2027-03-22');
    expect(step('week', '2027-03-15', -1)).toBe('2027-03-08');
  });
});

describe('labels', () => {
  it('name a day in full', () => {
    expect(formatDay('2027-03-01')).toBe('Monday 1 March 2027');
  });

  it('title a month', () => {
    expect(formatTitle('month', '2027-04-20')).toBe('April 2027');
  });

  it('title a week, with the month and year only where they change', () => {
    expect(formatTitle('week', '2027-04-14')).toBe('12 to 18 April 2027');
    expect(formatTitle('week', '2027-03-31')).toBe('29 March to 4 April 2027');
    expect(formatTitle('week', '2027-12-30')).toBe('27 December 2027 to 2 January 2028');
  });
});
