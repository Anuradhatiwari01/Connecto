/**
 * Where to go after signing in. Only a path on this site is allowed, so a crafted sign-in link
 * cannot send someone to another site afterwards (an open redirect).
 */
export function safeReturnTo(value: string | null | undefined): string {
  if (!value || !value.startsWith('/') || value.startsWith('//') || value.startsWith('/\\')) {
    return '/';
  }
  // Control characters could be used to smuggle a second line into a header.
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f\u007f]/.test(value)) return '/';
  // Never bounce back into the sign-in routes themselves.
  if (value === '/auth' || value.startsWith('/auth/')) return '/';
  return value;
}
