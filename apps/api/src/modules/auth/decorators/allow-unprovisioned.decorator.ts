import { SetMetadata } from '@nestjs/common';

export const ALLOW_UNPROVISIONED_KEY = 'auth:allowUnprovisioned';

/**
 * Lets a signed-in identity that has no account yet use this route, for example to
 * create an organization. Without it such a caller gets 403. The route then has only
 * the identity, never a principal.
 */
export const AllowUnprovisioned = (): MethodDecorator & ClassDecorator =>
  SetMetadata(ALLOW_UNPROVISIONED_KEY, true);
