export interface ShareInfo {
  /** Who is sharing. Stable while they share, so a viewer's choice survives re-renders. */
  id: string;
  name: string;
  isLocal: boolean;
}

/**
 * The share to show large. Several people can share at once, so a viewer can pick one; if their
 * pick stopped sharing (or they never picked), it is the first.
 */
export function chooseShare<T extends { id: string }>(
  shares: readonly T[],
  selectedId: string | null,
): T | null {
  return shares.find((share) => share.id === selectedId) ?? shares[0] ?? null;
}

export function shareLabel(share: ShareInfo): string {
  return share.isLocal ? 'Your screen' : `${share.name}'s screen`;
}

/** For screen readers: the layout changes under them, so say what happened. Empty when nobody shares. */
export function sharingAnnouncement(shares: readonly ShareInfo[]): string {
  if (shares.length === 0) return '';
  if (shares.length > 1) return `${shares.length} people are sharing their screens`;
  const [only] = shares;
  return only!.isLocal ? 'You are sharing your screen' : `${only!.name} is sharing their screen`;
}
