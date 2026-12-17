'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';

import { inputClass, primaryButton, secondaryButton } from '@/components/ui/button-styles';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '@/components/ui/dialog';
import { useCurrentUser } from '@/features/auth/current-user';
import { ApiError } from '@/lib/api/errors';
import { CopyLinkButton } from './CopyLinkButton';
import {
  createMeetingSchema,
  MAX_INVITEES,
  toCreateBody,
  type CreateMeetingValues,
} from './create-meeting-form';
import { formatMeetingTime } from './format';
import type { Meeting } from './types';
import { useCreateMeeting } from './use-meetings';

export type StartMode = 'now' | 'later';

/** What to tell the person when the API refuses. Messages say what to do, not what failed inside. */
export function messageForCreateMeetingError(error: unknown): string {
  if (!(error instanceof ApiError)) return 'Something went wrong. Try again.';
  switch (error.status) {
    case 0:
    case 400:
      return error.message;
    case 403:
      return 'Only hosts can start or schedule consultations. Ask an administrator to change your role.';
    case 429:
      return 'That was too many requests. Wait a minute and try again.';
    default:
      return 'Something went wrong. Try again.';
  }
}

/** A datetime-local value (no zone, minute precision) for a moment, in the browser's time zone. */
function toLocalInput(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function CreateMeetingDialog({
  open,
  onOpenChange,
  initialMode,
  returnFocusTo,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialMode: StartMode;
  /** Where focus goes on close. Radix only does this for a DialogTrigger, and this has none. */
  returnFocusTo: () => HTMLElement | null | undefined;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {/* The content unmounts on close, so the form always starts fresh. */}
      <DialogContent
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          returnFocusTo()?.focus();
        }}
      >
        <CreateFlow initialMode={initialMode} />
      </DialogContent>
    </Dialog>
  );
}

function CreateFlow({ initialMode }: { initialMode: StartMode }) {
  const [created, setCreated] = useState<Meeting>();
  return created ? (
    <CreatedPanel meeting={created} />
  ) : (
    <CreateForm initialMode={initialMode} onCreated={setCreated} />
  );
}

function CreateForm({
  initialMode,
  onCreated,
}: {
  initialMode: StartMode;
  onCreated: (meeting: Meeting) => void;
}) {
  const user = useCurrentUser();
  const create = useCreateMeeting();
  const schema = useMemo(() => createMeetingSchema(), []);
  const firstName = user?.name.trim().split(/\s+/)[0];
  const [minTime] = useState(() => toLocalInput(new Date()));

  const {
    register,
    handleSubmit,
    control,
    formState: { errors },
  } = useForm<CreateMeetingValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      title: firstName ? `${firstName}'s Video Consultation` : 'Video Consultation',
      when: initialMode,
      scheduledAt: '',
      invitees: '',
    },
  });
  const when = useWatch({ control, name: 'when' });

  const onSubmit = handleSubmit((values) =>
    create.mutate(toCreateBody(values), { onSuccess: onCreated }),
  );
  const requestError = create.isError ? messageForCreateMeetingError(create.error) : undefined;

  return (
    <>
      <DialogTitle className="text-[22px] leading-7 font-bold text-purple-800">
        New consultation
      </DialogTitle>
      <DialogDescription className="mt-2 text-base text-ink">
        Start one now, or pick a time and invite people.
      </DialogDescription>

      <form onSubmit={onSubmit} noValidate className="mt-6 space-y-5">
        <div className="space-y-2">
          <label htmlFor="meeting-title" className="block font-semibold text-purple-800">
            Title
          </label>
          <input
            id="meeting-title"
            type="text"
            aria-invalid={errors.title ? true : undefined}
            aria-describedby={errors.title ? 'meeting-title-error' : undefined}
            className={inputClass}
            {...register('title')}
          />
          {errors.title && <FieldError id="meeting-title-error" message={errors.title.message} />}
        </div>

        <fieldset className="space-y-2">
          <legend className="font-semibold text-purple-800">When</legend>
          <div className="flex flex-wrap gap-x-6 gap-y-1">
            <label className="flex min-h-11 items-center gap-2">
              <input
                type="radio"
                value="now"
                className="size-5 accent-purple-600"
                {...register('when')}
              />
              Start now
            </label>
            <label className="flex min-h-11 items-center gap-2">
              <input
                type="radio"
                value="later"
                className="size-5 accent-purple-600"
                {...register('when')}
              />
              Schedule for later
            </label>
          </div>
        </fieldset>

        {when === 'later' && (
          <div className="space-y-2">
            <label htmlFor="meeting-time" className="block font-semibold text-purple-800">
              Date and time
            </label>
            <input
              id="meeting-time"
              type="datetime-local"
              min={minTime}
              aria-invalid={errors.scheduledAt ? true : undefined}
              aria-describedby={errors.scheduledAt ? 'meeting-time-error' : undefined}
              className={inputClass}
              {...register('scheduledAt')}
            />
            {errors.scheduledAt && (
              <FieldError id="meeting-time-error" message={errors.scheduledAt.message} />
            )}
          </div>
        )}

        <div className="space-y-2">
          <label htmlFor="meeting-invitees" className="block font-semibold text-purple-800">
            Invitees (optional)
          </label>
          <textarea
            id="meeting-invitees"
            rows={3}
            placeholder="steve@example.com, maria@example.com"
            aria-invalid={errors.invitees ? true : undefined}
            aria-describedby={
              errors.invitees
                ? 'meeting-invitees-error meeting-invitees-hint'
                : 'meeting-invitees-hint'
            }
            className={`${inputClass} py-3`}
            {...register('invitees')}
          />
          <p id="meeting-invitees-hint" className="text-sm text-ink">
            Email addresses, separated by commas or new lines, up to {MAX_INVITEES}. Invitation
            emails are not sent yet, so share the link yourself.
          </p>
          {errors.invitees && (
            <FieldError id="meeting-invitees-error" message={errors.invitees.message} />
          )}
        </div>

        {requestError && (
          <p role="alert" className="text-sm font-medium text-danger">
            {requestError}
          </p>
        )}

        <div className="flex flex-wrap gap-3">
          <button type="submit" disabled={create.isPending} className={primaryButton}>
            {create.isPending
              ? 'Creating...'
              : when === 'now'
                ? 'Start consultation'
                : 'Schedule consultation'}
          </button>
          <DialogClose className={secondaryButton}>Cancel</DialogClose>
        </div>
      </form>
    </>
  );
}

function FieldError({ id, message }: { id: string; message?: string }) {
  return (
    <p id={id} role="alert" className="text-sm font-medium text-danger">
      {message}
    </p>
  );
}

function CreatedPanel({ meeting }: { meeting: Meeting }) {
  const instant = meeting.scheduledAt === null;
  return (
    <>
      <DialogTitle className="text-[22px] leading-7 font-bold text-purple-800">
        {instant ? 'Your consultation is ready' : 'Consultation scheduled'}
      </DialogTitle>
      <DialogDescription className="mt-2 text-base text-ink">
        {meeting.title}
        {meeting.scheduledAt && ` on ${formatMeetingTime(meeting.scheduledAt)}`}
      </DialogDescription>

      <div className="mt-6 space-y-4">
        <p className="text-base text-ink">
          Share this link with the people you invited. Invitation emails are not sent yet.
        </p>
        <p className="rounded-input bg-purple-100 p-3 text-base break-all text-purple-800">
          {meeting.joinUrl}
        </p>
        <div className="flex flex-wrap items-start gap-3">
          <CopyLinkButton url={meeting.joinUrl} title={meeting.title} />
          {instant && (
            <Link href={`/join/${meeting.joinCode}`} className={primaryButton}>
              Join now
            </Link>
          )}
          <DialogClose className={secondaryButton}>Done</DialogClose>
        </div>
      </div>
    </>
  );
}
