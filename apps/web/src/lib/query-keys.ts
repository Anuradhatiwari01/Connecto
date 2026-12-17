/**
 * Query keys that more than one feature needs. A feature that changes another feature's data
 * (ending a meeting from the call screen) invalidates by key, so the key lives here, not in either.
 */
export const MEETINGS_KEY = ['meetings'] as const;
