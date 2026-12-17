import { useMutation, useQueryClient } from '@tanstack/react-query';

import { api } from '@/features/auth/api';
import type { Me } from '@/features/auth/types';
import { ME_KEY } from '@/features/auth/use-me';

/** Creates the organization and makes the caller its first admin (POST /organizations). */
export function useCreateOrganization() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (name: string) => api.post<Me>('/organizations', { name }),
    // The response is the new profile, so the app can open without another round trip.
    onSuccess: (me) => queryClient.setQueryData(ME_KEY, me),
  });
}
