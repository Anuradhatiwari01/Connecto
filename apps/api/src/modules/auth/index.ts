export { AuthGuard } from './auth.guard';
export { AuthModule } from './auth.module';
export { AllowGuest } from './decorators/allow-guest.decorator';
export { AllowUnprovisioned } from './decorators/allow-unprovisioned.decorator';
export { CurrentIdentity, MaybePrincipal } from './decorators/current-identity.decorator';
export { CurrentActor } from './decorators/current-actor.decorator';
export { CurrentPrincipal } from './decorators/current-principal.decorator';
export { Public } from './decorators/public.decorator';
export { Roles } from './decorators/roles.decorator';
export {
  InvalidTokenError,
  JWKS_RESOLVER,
  JwtVerifierService,
  VerifierUnavailableError,
} from './jwt-verifier.service';
export { organizationOf } from './actor';
export type { Actor } from './actor';
export {
  GUEST_CREDENTIAL_TTL_SECONDS,
  GuestCredentialService,
  isGuestToken,
} from './guest-credential.service';
export type { GuestClaims, GuestPrincipal } from './guest-principal';
export { GUEST_RESOLVER } from './guest-resolver';
export type { GuestResolver } from './guest-resolver';
export type { Identity } from './identity';
export type { AuthenticatedRequest, Principal } from './principal';
export { PRINCIPAL_RESOLVER } from './principal-resolver';
export type { PrincipalResolver } from './principal-resolver';
export { RolesGuard } from './roles.guard';
