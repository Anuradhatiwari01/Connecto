const CODE_SYMBOLS = /^[a-z2-7]{16}$/;
const JOIN_PATH = /\/join\/([^/?#\s]+)/i;

/**
 * Turns what a person typed or pasted into a join code such as "k3mq-x7dp-2wzn-hb4a", or null when
 * it cannot be one. Accepts the bare code (any case, with spaces or dashes in any place) or a full
 * join link. This mirrors the API's own normalisation, so the page never sends an impossible code.
 */
export function parseJoinInput(input: string): string | null {
  let text = input.trim();
  if (text.length === 0 || text.length > 2048) return null;

  const fromLink = JOIN_PATH.exec(text)?.[1];
  if (fromLink) {
    try {
      text = decodeURIComponent(fromLink);
    } catch {
      return null;
    }
  }

  const compact = text.toLowerCase().replace(/[\s-]/g, '');
  if (!CODE_SYMBOLS.test(compact)) return null;
  return compact.match(/.{4}/g)?.join('-') ?? null;
}
