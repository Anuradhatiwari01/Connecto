import { useMemo } from 'react';

import type { ChatTransport } from '@/features/chat';
import { createApiClient } from '@/lib/api/client';

/**
 * Chat for a guest: the guest credential in place of a sign in, and the guest's own id so their
 * messages show as "You". The credential is held by the caller, in memory.
 */
export function useGuestChatTransport({
  credential,
  participantId,
  onSessionEnded,
}: {
  credential: string;
  participantId: string;
  /** The credential stopped working: the link was withdrawn, or the session ran out. */
  onSessionEnded: () => void;
}): ChatTransport {
  return useMemo(() => {
    const getToken = () => Promise.resolve(credential);
    return {
      api: createApiClient({
        getToken,
        clearToken: () => undefined,
        onSessionExpired: onSessionEnded,
      }),
      getToken,
      selfId: `guest:${participantId}`,
    };
  }, [credential, participantId, onSessionEnded]);
}
