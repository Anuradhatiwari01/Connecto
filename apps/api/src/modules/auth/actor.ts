import type { GuestPrincipal } from './guest-principal';
import type { Principal } from './principal';

/** Who is calling a route that a guest may also use: a member of the organization, or a guest. */
export type Actor =
  { kind: 'member'; principal: Principal } | { kind: 'guest'; guest: GuestPrincipal };

/** The organization every query for this caller is scoped by. */
export const organizationOf = (actor: Actor): string =>
  actor.kind === 'member' ? actor.principal.organizationId : actor.guest.organizationId;
