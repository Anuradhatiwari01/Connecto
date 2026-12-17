/** Mirrors the API's MessageDto. */
export interface ChatMessage {
  id: string;
  meetingId: string;
  /** `guest` is true for someone who joined by invite link without an account. */
  sender: { id: string; name: string; guest?: boolean };
  text: string;
  /** ISO time. */
  createdAt: string;
}

/** Mirrors the API's MessageListDto: oldest first. */
export interface MessageList {
  items: ChatMessage[];
  nextCursor: string | null;
}

/** What the gateway answers every event with. */
export type Ack<T> =
  { ok: true; data: T } | { ok: false; error: { status: number; message: string } };
