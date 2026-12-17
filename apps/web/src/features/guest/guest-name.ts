/** The longest name the API takes. */
export const MAX_GUEST_NAME_LENGTH = 60;

/** Control and formatting characters can hide or reorder text on someone else's screen. */
const FORBIDDEN = /[\p{Cc}\p{Cf}]/u;

export type NameCheck = { ok: true; name: string } | { ok: false; message: string };

/** The same rules the API applies, so a bad name is caught before the call. */
export function checkGuestName(input: string): NameCheck {
  const name = input.trim();
  if (name.length === 0) {
    return { ok: false, message: 'Enter your name so the others know who you are.' };
  }
  if (name.length > MAX_GUEST_NAME_LENGTH) {
    return { ok: false, message: `Use at most ${MAX_GUEST_NAME_LENGTH} characters.` };
  }
  if (FORBIDDEN.test(name)) {
    return { ok: false, message: 'Use letters, numbers and ordinary punctuation only.' };
  }
  return { ok: true, name };
}

/** A link's token: 43 URL-safe characters. Anything else cannot work, so no request is made. */
export const INVITE_TOKEN = /^[A-Za-z0-9_-]{43}$/;
