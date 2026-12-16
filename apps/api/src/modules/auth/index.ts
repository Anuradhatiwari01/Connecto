export { AuthGuard } from './auth.guard';
export { AuthModule } from './auth.module';
export { AllowUnprovisioned } from './decorators/allow-unprovisioned.decorator';
export { CurrentIdentity, MaybePrincipal } from './decorators/current-identity.decorator';
export { CurrentPrincipal } from './decorators/current-principal.decorator';
export { Public } from './decorators/public.decorator';
export { Roles } from './decorators/roles.decorator';
export {
  InvalidTokenError,
  JWKS_RESOLVER,
  JwtVerifierService,
  VerifierUnavailableError,
} from './jwt-verifier.service';
export type { Identity } from './identity';
export type { AuthenticatedRequest, Principal } from './principal';
export { PRINCIPAL_RESOLVER } from './principal-resolver';
export type { PrincipalResolver } from './principal-resolver';
export { RolesGuard } from './roles.guard';
