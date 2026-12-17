import type { GuestClaims, GuestPrincipal } from './guest-principal';

export const GUEST_RESOLVER = Symbol('GUEST_RESOLVER');

/**
 * Turns a verified guest credential into a guest who may still take part. Auth defines the
 * contract and the meetings module implements it, so auth never depends on the meetings tables.
 * Returns null when the invitee is gone, the link was revoked or the person has since signed in.
 */
export interface GuestResolver {
  resolve(claims: GuestClaims): Promise<GuestPrincipal | null>;
}
