/**
 * What the meetings module announces when a meeting changes after it was created. Other modules
 * (invitation emails, reminders, the schedule) subscribe with `@OnEvent` and never read the
 * meetings tables. Delivery is in-process and after the change is saved, so a listener that fails
 * cannot undo or block the change.
 *
 * Times are ISO strings so a payload can be handed to a background job unchanged. Payloads carry
 * invitee email addresses: do not log them.
 */
export const MEETING_EVENTS = {
  rescheduled: 'meeting.rescheduled',
  cancelled: 'meeting.cancelled',
  inviteesChanged: 'meeting.invitees_changed',
} as const;

interface MeetingEventBase {
  meetingId: string;
  organizationId: string;
  hostId: string;
  /** Who made the change: the host or an organization admin. */
  changedById: string;
  occurredAt: string;
}

export interface MeetingRescheduledEvent extends MeetingEventBase {
  /** Null for an instant meeting that had no time yet. */
  previousScheduledAt: string | null;
  scheduledAt: string;
}

export interface MeetingCancelledEvent extends MeetingEventBase {
  scheduledAt: string | null;
}

export interface MeetingInviteesChangedEvent extends MeetingEventBase {
  /** Lowercase email addresses, newly invited. */
  added: string[];
  /** Lowercase email addresses, no longer invited. */
  removed: string[];
}
