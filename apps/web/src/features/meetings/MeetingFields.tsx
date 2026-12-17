import type { FieldErrors, UseFormRegister } from 'react-hook-form';

import { inputClass } from '@/components/ui/button-styles';
import { MAX_INVITEES, type CreateMeetingValues } from './create-meeting-form';

/** The fields the create and edit dialogs share, so a change to one shows up in both. */
interface FieldProps {
  register: UseFormRegister<CreateMeetingValues>;
  errors: FieldErrors<CreateMeetingValues>;
}

export function FieldError({ id, message }: { id: string; message?: string }) {
  return (
    <p id={id} role="alert" className="text-sm font-medium text-danger">
      {message}
    </p>
  );
}

export function TitleField({ register, errors }: FieldProps) {
  return (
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
  );
}

export function TimeField({ register, errors, min }: FieldProps & { min: string }) {
  return (
    <div className="space-y-2">
      <label htmlFor="meeting-time" className="block font-semibold text-purple-800">
        Date and time
      </label>
      <input
        id="meeting-time"
        type="datetime-local"
        min={min}
        aria-invalid={errors.scheduledAt ? true : undefined}
        aria-describedby={errors.scheduledAt ? 'meeting-time-error' : undefined}
        className={inputClass}
        {...register('scheduledAt')}
      />
      {errors.scheduledAt && (
        <FieldError id="meeting-time-error" message={errors.scheduledAt.message} />
      )}
    </div>
  );
}

/** Whether the host lets people in one by one. */
export function WaitingRoomField({ register }: Pick<FieldProps, 'register'>) {
  return (
    <div className="space-y-1">
      <label className="flex min-h-11 items-center gap-3 font-semibold text-purple-800">
        <input
          type="checkbox"
          aria-describedby="meeting-waiting-room-hint"
          className="size-5 accent-purple-600"
          {...register('waitingRoom')}
        />
        Use a waiting room
      </label>
      <p id="meeting-waiting-room-hint" className="text-sm text-ink">
        People wait until you let them in. You admit or deny each one from the call.
      </p>
    </div>
  );
}

export function InviteesField({
  register,
  errors,
  hint,
}: FieldProps & {
  /** Added after the shared hint. */
  hint?: string;
}) {
  return (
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
          errors.invitees ? 'meeting-invitees-error meeting-invitees-hint' : 'meeting-invitees-hint'
        }
        className={`${inputClass} py-3`}
        {...register('invitees')}
      />
      <p id="meeting-invitees-hint" className="text-sm text-ink">
        Email addresses, separated by commas or new lines, up to {MAX_INVITEES}. Invitation emails
        are not sent yet, so share the link yourself.
        {hint ? ` ${hint}` : ''}
      </p>
      {errors.invitees && (
        <FieldError id="meeting-invitees-error" message={errors.invitees.message} />
      )}
    </div>
  );
}
