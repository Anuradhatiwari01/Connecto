import { z } from 'zod';

import type { CreateMeetingBody, Meeting, UpdateMeetingBody } from './types';

export const MAX_INVITEES = 50;
const TWO_YEARS_MS = 2 * 365 * 24 * 60 * 60 * 1000;
const email = z.email();

/** Splits what was typed on commas, semicolons, spaces and new lines. Lower case, no repeats. */
export function parseInvitees(text: string): string[] {
  const seen = new Set<string>();
  for (const part of text.split(/[\s,;]+/)) {
    const address = part.trim().toLowerCase();
    if (address) seen.add(address);
  }
  return [...seen];
}

/** A datetime-local value (no zone, minute precision) for a moment, in the browser's time zone. */
export function toLocalInput(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/**
 * The form's rules, matching the API's so most mistakes are caught before a request is sent. The
 * time rules need the current time, so it is passed in. `keepTime` is a time the meeting already
 * has: leaving it alone is always allowed, even if it has slipped into the past, because the API
 * also ignores an unchanged time.
 */
export function createMeetingSchema(now: () => number = Date.now, keepTime?: string) {
  return z
    .object({
      title: z.string().trim().min(1, 'Enter a title.').max(200, 'Use 200 characters or fewer.'),
      when: z.enum(['now', 'later']),
      /** The value of a datetime-local input, in the person's own time zone. */
      scheduledAt: z.string(),
      invitees: z.string(),
      waitingRoom: z.boolean(),
    })
    .superRefine((value, ctx) => {
      if (value.when === 'later' && value.scheduledAt !== keepTime) {
        const time = value.scheduledAt ? new Date(value.scheduledAt).getTime() : NaN;
        if (Number.isNaN(time)) {
          ctx.addIssue({
            code: 'custom',
            path: ['scheduledAt'],
            message: 'Choose a date and time.',
          });
        } else if (time < now()) {
          ctx.addIssue({
            code: 'custom',
            path: ['scheduledAt'],
            message: 'Choose a time in the future.',
          });
        } else if (time > now() + TWO_YEARS_MS) {
          ctx.addIssue({
            code: 'custom',
            path: ['scheduledAt'],
            message: 'Choose a time within the next two years.',
          });
        }
      }

      const invitees = parseInvitees(value.invitees);
      const invalid = invitees.filter((address) => !email.safeParse(address).success);
      if (invalid.length > 0) {
        const more = invalid.length > 1 ? ` and ${invalid.length - 1} more` : '';
        ctx.addIssue({
          code: 'custom',
          path: ['invitees'],
          message: `${invalid[0]}${more} ${invalid.length > 1 ? 'are not valid email addresses.' : 'is not a valid email address.'}`,
        });
      } else if (invitees.length > MAX_INVITEES) {
        ctx.addIssue({
          code: 'custom',
          path: ['invitees'],
          message: `Invite up to ${MAX_INVITEES} people.`,
        });
      }
    });
}

export type CreateMeetingValues = z.infer<ReturnType<typeof createMeetingSchema>>;

/** The request body for validated form values. */
export function toCreateBody(values: CreateMeetingValues): CreateMeetingBody {
  const invitees = parseInvitees(values.invitees);
  return {
    title: values.title.trim(),
    ...(values.when === 'later' ? { scheduledAt: new Date(values.scheduledAt).toISOString() } : {}),
    ...(invitees.length > 0 ? { invitees } : {}),
    ...(values.waitingRoom ? { waitingRoomEnabled: true } : {}),
  };
}

/** The form's starting values for changing a meeting. */
export function toEditValues(meeting: Meeting): CreateMeetingValues {
  return {
    title: meeting.title,
    // A meeting without a time is an instant one; the API cannot give it a time later.
    when: meeting.scheduledAt ? 'later' : 'now',
    scheduledAt: meeting.scheduledAt ? toLocalInput(new Date(meeting.scheduledAt)) : '',
    // The host sees everyone invited; the host's own entry is not an invitee.
    invitees: meeting.participants
      .filter((p) => p.role !== 'host')
      .map((p) => p.email)
      .join(', '),
    waitingRoom: meeting.waitingRoomEnabled,
  };
}

/**
 * What to send to change a meeting: only the fields that differ from where the form started. An
 * empty result means there is nothing to save.
 */
export function toUpdateBody(
  values: CreateMeetingValues,
  initial: CreateMeetingValues,
): UpdateMeetingBody {
  const body: UpdateMeetingBody = {};
  const title = values.title.trim();
  if (title !== initial.title) body.title = title;
  if (values.when === 'later' && values.scheduledAt !== initial.scheduledAt) {
    body.scheduledAt = new Date(values.scheduledAt).toISOString();
  }
  const invitees = parseInvitees(values.invitees);
  const before = new Set(parseInvitees(initial.invitees));
  if (invitees.length !== before.size || invitees.some((address) => !before.has(address))) {
    body.invitees = invitees;
  }
  if (values.waitingRoom !== initial.waitingRoom) body.waitingRoomEnabled = values.waitingRoom;
  return body;
}
