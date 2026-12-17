import type { UserRole } from '@connecto/shared';

import type { GuestPrincipal } from './guest-principal';
import type { Identity } from './identity';

/**
 * A caller who belongs to an organization. Built from the database, not the token, so a
 * role change or removal applies on the very next request.
 */
export interface Principal {
  userId: string;
  /** The identity provider's user id (the token `sub`). */
  subject: string;
  /** Every tenant query is scoped by this. */
  organizationId: string;
  role: UserRole;
  email: string;
  name: string;
}

/** The part of the HTTP request the guards read and write. */
export interface AuthenticatedRequest {
  headers: Record<string, string | string[] | undefined>;
  /** Set for every authenticated request. */
  identity?: Identity;
  /** Set when the identity has an account. Absent for someone who has not joined an organization. */
  principal?: Principal;
  /** Set instead of identity and principal for a guest, on a route marked @AllowGuest() only. */
  guest?: GuestPrincipal;
}
