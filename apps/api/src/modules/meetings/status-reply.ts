/** The one thing a controller needs from the reply object, kept framework-neutral. */
export interface StatusReply {
  code(statusCode: number): unknown;
}
