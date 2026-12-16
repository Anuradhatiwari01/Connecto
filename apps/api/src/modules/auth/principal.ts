import type { UserRole } from '@connecto/shared';

/** The verified caller. Built from token claims only, so it is as fresh as the token. */
export interface Principal {
  /** The identity provider's stable user id (the token `sub`). Matches `users.external_id`. */
  subject: string;
  /** Connecto's organization id. Every tenant query is scoped by it. */
  organizationId: string;
  role: UserRole;
  /** Present when the provider puts them in the token. Used to provision the user row. */
  email?: string;
  name?: string;
}

/** The part of the HTTP request the guards read and write. */
export interface AuthenticatedRequest {
  headers: Record<string, string | string[] | undefined>;
  principal?: Principal;
}
