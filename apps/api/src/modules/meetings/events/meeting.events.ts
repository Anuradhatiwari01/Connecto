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
  waitingStarted: 'meeting.waiting_started',
  waitingLeft: 'meeting.waiting_left',
  admissionDecided: 'meeting.admission_decided',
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

/**
 * Waiting-room events carry a person's display name and go only to the host's connection and the
 * waiter's own. Do not log them.
 */
interface WaitingEventBase {
  meetingId: string;
  organizationId: string;
  /** The invitee's row id: also their identity in the room when they are a guest. */
  participantId: string;
}

export interface MeetingWaitingStartedEvent extends WaitingEventBase {
  name: string;
  guest: boolean;
  waitingSince: string;
}

/** A waiter gave up (closed the page or cancelled) before the host decided. */
export type MeetingWaitingLeftEvent = WaitingEventBase;

export interface MeetingAdmissionDecidedEvent extends WaitingEventBase {
  decision: 'admitted' | 'denied';
  /** False when the host decided about someone who was not in the waiting list. */
  wasWaiting: boolean;
}

export interface MeetingInviteesChangedEvent extends MeetingEventBase {
  /** Lowercase email addresses, newly invited. */
  added: string[];
  /** Lowercase email addresses, no longer invited. */
  removed: string[];
}
