'use client';

import { useRef } from 'react';

import { dangerButton, secondaryButton } from '@/components/ui/button-styles';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '@/components/ui/dialog';
import { formatMeetingTime } from './format';
import { messageForChangeMeetingError } from './meeting-errors';
import type { Meeting } from './types';
import { useCancelMeeting } from './use-meetings';

/** Asks before cancelling. Focus starts on "Keep", the safe choice, as for leaving a call. */
export function CancelMeetingDialog({
  meeting,
  open,
  onOpenChange,
  returnFocusTo,
}: {
  meeting: Meeting;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  returnFocusTo: () => HTMLElement | null | undefined;
}) {
  const keep = useRef<HTMLButtonElement>(null);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        role="alertdialog"
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          keep.current?.focus();
        }}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          returnFocusTo()?.focus();
        }}
      >
        <CancelPanel meeting={meeting} keepRef={keep} onDone={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  );
}

function CancelPanel({
  meeting,
  keepRef,
  onDone,
}: {
  meeting: Meeting;
  keepRef: React.Ref<HTMLButtonElement>;
  onDone: () => void;
}) {
  const cancel = useCancelMeeting(meeting.id);
  const error = cancel.isError ? messageForChangeMeetingError(cancel.error, 'cancel') : undefined;

  return (
    <>
      <DialogTitle className="text-[22px] leading-7 font-bold text-purple-800">
        Cancel this consultation?
      </DialogTitle>
      <DialogDescription className="mt-2 text-base text-ink">
        {meeting.title}
        {meeting.scheduledAt && ` on ${formatMeetingTime(meeting.scheduledAt)}`} will be cancelled
        and no one will be able to join it. Invitation emails are not sent yet, so tell the people
        you invited yourself.
      </DialogDescription>

      {error && (
        <p role="alert" className="mt-4 text-sm font-medium text-danger">
          {error}
        </p>
      )}

      <div className="mt-6 flex flex-wrap gap-3">
        <button
          type="button"
          disabled={cancel.isPending}
          onClick={() => cancel.mutate(undefined, { onSuccess: onDone })}
          className={dangerButton}
        >
          {cancel.isPending ? 'Cancelling...' : 'Cancel consultation'}
        </button>
        <DialogClose ref={keepRef} className={secondaryButton}>
          Keep consultation
        </DialogClose>
      </div>
    </>
  );
}
