import { z } from 'zod';

import type { CreateMeetingBody } from './types';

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

/**
 * The form's rules, matching the API's so most mistakes are caught before a request is sent. The
 * time rules need the current time, so it is passed in.
 */
export function createMeetingSchema(now: () => number = Date.now) {
  return z
    .object({
      title: z.string().trim().min(1, 'Enter a title.').max(200, 'Use 200 characters or fewer.'),
      when: z.enum(['now', 'later']),
      /** The value of a datetime-local input, in the person's own time zone. */
      scheduledAt: z.string(),
      invitees: z.string(),
    })
    .superRefine((value, ctx) => {
      if (value.when === 'later') {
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
  };
}
