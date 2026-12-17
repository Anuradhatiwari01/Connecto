'use client';

import { createContext, useContext, type ReactNode } from 'react';

import type { CurrentUser } from './types';

const CurrentUserContext = createContext<CurrentUser | null>(null);

export function CurrentUserProvider({
  user,
  children,
}: {
  user: CurrentUser;
  children: ReactNode;
}) {
  return <CurrentUserContext.Provider value={user}>{children}</CurrentUserContext.Provider>;
}

/** The signed-in user, inside the app shell. Null outside it (for example in a test). */
export function useCurrentUser(): CurrentUser | null {
  return useContext(CurrentUserContext);
}
