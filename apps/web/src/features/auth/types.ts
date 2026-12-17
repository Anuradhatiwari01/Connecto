import type { UserRole } from '@connecto/shared';

/** Mirrors the API's MeDto (GET /me). */
export interface Me {
  user: {
    id: string;
    email: string;
    name: string;
    timezone: string;
    role: UserRole;
    createdAt: string;
  } | null;
  organization: { id: string; name: string } | null;
}

export type CurrentUser = NonNullable<Me['user']>;
