/**
 * Someone in a meeting by invite link, with no account (ADR-016). Built from the database on
 * every request, so revoking the link or removing the invitee applies at once. It is scoped to one
 * meeting: nothing outside that meeting's chat ever accepts it.
 */
export interface GuestPrincipal {
  /** The invitee row. Also the guest's identity in the media room. */
  participantId: string;
  meetingId: string;
  /** Every tenant query is scoped by this. */
  organizationId: string;
  /** The name the guest gave. Never logged. */
  name: string;
}

/** What a guest credential says, and only what it says: nothing here is trusted until it is resolved. */
export interface GuestClaims {
  participantId: string;
  meetingId: string;
  /** When the credential stops being valid. Long-lived connections must end by then. */
  expiresAt: Date;
}
