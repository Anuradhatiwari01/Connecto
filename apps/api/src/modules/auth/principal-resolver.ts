import type { Identity } from './identity';
import type { Principal } from './principal';

export const PRINCIPAL_RESOLVER = Symbol('PRINCIPAL_RESOLVER');

/**
 * Turns a verified identity into a member of an organization. Auth defines the contract
 * and the users and onboarding modules implement it, so auth never depends on them.
 * Returns null for an identity that has no account yet.
 */
export interface PrincipalResolver {
  resolve(identity: Identity): Promise<Principal | null>;
}
