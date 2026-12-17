'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useMemo, useState } from 'react';
import { useForm } from 'react-hook-form';

import { primaryButton, secondaryButton } from '@/components/ui/button-styles';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  createMeetingSchema,
  toEditValues,
  toLocalInput,
  toUpdateBody,
  type CreateMeetingValues,
} from './create-meeting-form';
import { messageForChangeMeetingError } from './meeting-errors';
import { InviteesField, TimeField, TitleField, WaitingRoomField } from './MeetingFields';
import type { Meeting } from './types';
import { useUpdateMeeting } from './use-meetings';

/** Change a meeting that has not started. It is the create form, filled in with what is there. */
export function EditMeetingDialog({
  meeting,
  open,
  onOpenChange,
  returnFocusTo,
}: {
  meeting: Meeting;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Where focus goes on close. Radix only does this for a DialogTrigger, and this has none. */
  returnFocusTo: () => HTMLElement | null | undefined;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {/* The content unmounts on close, so the form always starts from the saved meeting. */}
      <DialogContent
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          returnFocusTo()?.focus();
        }}
      >
        <EditForm meeting={meeting} onDone={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  );
}

function EditForm({ meeting, onDone }: { meeting: Meeting; onDone: () => void }) {
  const update = useUpdateMeeting(meeting.id);
  const initial = useMemo(() => toEditValues(meeting), [meeting]);
  const schema = useMemo(() => createMeetingSchema(Date.now, initial.scheduledAt), [initial]);
  const [minTime] = useState(() => toLocalInput(new Date()));

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<CreateMeetingValues>({ resolver: zodResolver(schema), defaultValues: initial });

  const onSubmit = handleSubmit((values) => {
    const body = toUpdateBody(values, initial);
    // Nothing differs from what is saved, so there is nothing to ask the server.
    if (Object.keys(body).length === 0) return onDone();
    update.mutate(body, { onSuccess: onDone });
  });
  const requestError = update.isError
    ? messageForChangeMeetingError(update.error, 'save')
    : undefined;

  return (
    <>
      <DialogTitle className="text-[22px] leading-7 font-bold text-purple-800">
        Edit consultation
      </DialogTitle>
      <DialogDescription className="mt-2 text-base text-ink">
        Change the title, the time, who is invited or the waiting room.
      </DialogDescription>

      <form onSubmit={onSubmit} noValidate className="mt-6 space-y-5">
        <TitleField register={register} errors={errors} />
        {initial.when === 'later' && (
          <TimeField register={register} errors={errors} min={minTime} />
        )}
        <InviteesField
          register={register}
          errors={errors}
          hint="Someone who is already in the room cannot be removed."
        />

        <WaitingRoomField register={register} />

        {requestError && (
          <p role="alert" className="text-sm font-medium text-danger">
            {requestError}
          </p>
        )}

        <div className="flex flex-wrap gap-3">
          <button type="submit" disabled={update.isPending} className={primaryButton}>
            {update.isPending ? 'Saving...' : 'Save changes'}
          </button>
          <DialogClose className={secondaryButton}>Discard changes</DialogClose>
        </div>
      </form>
    </>
  );
}
