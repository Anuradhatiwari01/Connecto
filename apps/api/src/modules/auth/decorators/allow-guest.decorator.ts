import { SetMetadata } from '@nestjs/common';

export const ALLOW_GUEST_KEY = 'auth:allowGuest';

/**
 * Lets a guest, someone who joined by invite link, call this route as well as a member. Only
 * the chat routes of a meeting use it. Without it a guest credential is refused like any bad token.
 * Such a route reads the caller with @CurrentActor().
 */
export const AllowGuest = (): MethodDecorator & ClassDecorator =>
  SetMetadata(ALLOW_GUEST_KEY, true);
