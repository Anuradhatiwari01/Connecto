/** Mirrors the API's MessageDto. */
export interface ChatMessage {
  id: string;
  meetingId: string;
  sender: { id: string; name: string };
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
