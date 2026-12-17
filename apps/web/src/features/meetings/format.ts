const WHITESPACE = /\s/g;

interface FormatOptions {
  /** Defaults to now. The year is shown only when it differs from this one. */
  now?: Date;
  /** Defaults to the browser's time zone. */
  timeZone?: string;
}

/** "12 April 6:30 PM", the format DESIGN.md section 9 asks for, with the year when it is not this one. */
export function formatMeetingTime(iso: string, { now = new Date(), timeZone }: FormatOptions = {}) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';

  const year = (value: Date) =>
    new Intl.DateTimeFormat('en-GB', { year: 'numeric', timeZone }).format(value);
  const day = new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'long',
    ...(year(date) === year(now) ? {} : { year: 'numeric' }),
    timeZone,
  }).format(date);
  // Newer ICU data puts a narrow no-break space before AM and PM.
  const time = new Intl.DateTimeFormat('en-US', {
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
    timeZone,
  })
    .format(date)
    .replace(WHITESPACE, ' ');
  return `${day} ${time}`;
}

/** "6:30 PM", for a moment inside a meeting where the day is already known. */
export function formatClockTime(iso: string, timeZone?: string) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat('en-US', {
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
    timeZone,
  })
    .format(date)
    .replace(WHITESPACE, ' ');
}
