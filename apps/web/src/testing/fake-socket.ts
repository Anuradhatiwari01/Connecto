type Handler = (...args: unknown[]) => void;

export interface Emitted {
  event: string;
  payload: unknown;
  ack?: (reply: unknown) => void;
}

/**
 * A stand-in for a Socket.IO client: it records what the app emits and lets a test play the
 * server by calling `receive`. Build it inside `vi.hoisted` and return it from a `socket.io-client`
 * mock that also stores the options: `io: (_url, options) => ((fake.options = options), fake)`.
 */
export function createFakeSocket() {
  const fake = {
    handlers: new Map<string, Handler>(),
    emitted: [] as Emitted[],
    active: true,
    /** The options the app passed to `io`, so a test can run its `auth` function. */
    options: undefined as undefined | Record<string, unknown>,
    connect: () => fake,
    disconnect: () => fake,
    removeAllListeners: () => {
      fake.handlers.clear();
      return fake;
    },
    on(event: string, handler: Handler) {
      fake.handlers.set(event, handler);
      return fake;
    },
    emit(event: string, payload: unknown, ack?: (reply: unknown) => void) {
      fake.emitted.push({ event, payload, ack });
      return fake;
    },
    /** What the server does: an event reaches the handler the app registered. */
    receive(event: string, ...args: unknown[]) {
      fake.handlers.get(event)?.(...args);
    },
    /** The latest emit of an event, for answering its acknowledgement. */
    last(event: string): Emitted | undefined {
      return fake.emitted.filter((e) => e.event === event).at(-1);
    },
    reset() {
      fake.handlers.clear();
      fake.emitted.length = 0;
      fake.options = undefined;
    },
  };
  return fake;
}
