import { useQuery } from '@tanstack/react-query';

import { api } from './api';
import type { Me } from './types';

export const ME_KEY = ['me'] as const;

/** The signed-in user and organization. `user` is null until they create or join one. */
export function useMe() {
  return useQuery({ queryKey: ME_KEY, queryFn: ({ signal }) => api.get<Me>('/me', { signal }) });
}
