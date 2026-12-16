// Region/City style names only (Europe/London, America/Argentina/Buenos_Aires) plus UTC.
// Every segment starts with a capital, so "europe/london" is refused instead of being
// stored in a spelling that clients would have to repair. Offsets such as "+01:00" are
// valid for Intl but meaningless for scheduling across daylight saving changes.
const IANA_NAME = /^(UTC|[A-Z][A-Za-z_]*(\/[A-Z][A-Za-z0-9_+-]*)+)$/;

/**
 * True when the value is an IANA time zone this runtime knows. The name is
 * stored exactly as sent: which spelling Intl treats as canonical (Asia/Calcutta
 * or Asia/Kolkata) depends on the ICU version, so it cannot be relied on.
 */
export function isValidTimeZone(value: unknown): value is string {
  if (typeof value !== 'string' || value.length > 64 || !IANA_NAME.test(value)) {
    return false;
  }
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: value });
    return true;
  } catch {
    return false;
  }
}
