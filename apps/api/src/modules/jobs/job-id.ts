const MAX_LENGTH = 200;
// BullMQ stores the id inside Redis keys: it forbids ":" and ids that are plain integers.
const ALLOWED = /^[A-Za-z0-9._@+=-]+$/;

/**
 * A job id is how a duplicate enqueue is recognised, so callers build it from what makes the work
 * unique (for example meeting, recipient and offset). Returns the id when it is acceptable.
 */
export function assertJobId(id: string): string {
  if (id.length === 0 || id.length > MAX_LENGTH || !ALLOWED.test(id) || /^\d+$/.test(id)) {
    throw new Error(
      `Invalid job id: use 1 to ${MAX_LENGTH} letters, digits or . _ @ + = -, and not digits only`,
    );
  }
  return id;
}
