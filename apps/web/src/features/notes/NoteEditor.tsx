'use client';

import { Loader2 } from 'lucide-react';

import { cn } from '@/lib/utils';
import { MAX_NOTE_LENGTH } from './notes-api';
import { useNote, type NoteStatus } from './use-note';

/** The count of characters left shows once the note is this close to the limit. */
const COUNTER_FROM = 500;

const textButton = 'min-h-11 rounded-pill px-4 font-semibold text-purple-800 underline';

const STATUS_TEXT: Record<NoteStatus, string> = {
  saved: 'Saved',
  saving: 'Saving...',
  error: '',
  conflict: '',
};

/**
 * One note, edited in place and saved as you type. The panel in the call and the meeting detail
 * both use it. The caller gives the field a name; `fill` stretches it to the height it is in.
 */
export function NoteEditor({
  meetingId,
  label,
  readOnly = false,
  fill = false,
}: {
  meetingId: string;
  /** The field's accessible name. */
  label: string;
  readOnly?: boolean;
  fill?: boolean;
}) {
  const note = useNote(meetingId, { readOnly });

  if (note.loading) {
    return (
      <p role="status" className="mt-3 flex items-center gap-2 text-base text-ink">
        <Loader2 className="size-5 animate-spin motion-reduce:animate-none" aria-hidden="true" />
        Loading your note...
      </p>
    );
  }

  if (note.loadFailed) {
    return (
      <div role="alert" className="mt-3 space-y-2">
        <p className="font-medium text-danger">Could not load your note.</p>
        <button type="button" onClick={note.reload} className={textButton}>
          Try again
        </button>
      </div>
    );
  }

  const remaining = MAX_NOTE_LENGTH - note.text.length;

  return (
    <div className={cn('flex flex-col gap-2', fill && 'min-h-0 flex-1')}>
      <textarea
        aria-label={label}
        value={note.text}
        readOnly={readOnly}
        maxLength={MAX_NOTE_LENGTH}
        placeholder={readOnly ? undefined : 'Write your notes here...'}
        onChange={(event) => note.change(event.target.value)}
        className={cn(
          'block w-full resize-none rounded-input bg-glass-strong p-3 text-base leading-6 text-ink shadow-tile placeholder:text-ink',
          fill ? 'min-h-0 flex-1' : 'min-h-48',
        )}
      />

      <div className="flex min-h-6 items-center justify-between gap-3 text-sm text-ink">
        {/* Always mounted, so a change of text is announced. */}
        <p role="status">{STATUS_TEXT[note.status]}</p>
        {remaining <= COUNTER_FROM && <p>{remaining} characters left</p>}
      </div>

      {note.status === 'error' && (
        <div role="alert" className="space-y-1">
          <p className="font-medium text-danger">Could not save. {note.errorMessage}</p>
          {note.canRetry && (
            <button type="button" onClick={note.retry} className={textButton}>
              Try again
            </button>
          )}
        </div>
      )}

      {note.status === 'conflict' && (
        <div role="alert" className="space-y-1">
          <p className="font-medium text-danger">
            This note was changed in another window or on another device.
          </p>
          <div className="flex flex-wrap gap-x-2">
            <button type="button" onClick={() => void note.keepMine()} className={textButton}>
              Keep what I wrote here
            </button>
            <button type="button" onClick={() => void note.useSaved()} className={textButton}>
              Show the saved note
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
