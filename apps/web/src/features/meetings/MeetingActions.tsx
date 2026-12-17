'use client';

import { CalendarX2, Pencil } from 'lucide-react';
import { useRef, useState } from 'react';

import { secondaryButton } from '@/components/ui/button-styles';
import { CancelMeetingDialog } from './CancelMeetingDialog';
import { EditMeetingDialog } from './EditMeetingDialog';
import type { Meeting } from './types';

/**
 * Edit and Cancel for the host of a consultation that has not started. Invitees see nothing, and
 * neither does anyone once it is live or over: the API would refuse, so the buttons are not offered.
 */
export function MeetingActions({ meeting }: { meeting: Meeting }) {
  const [dialog, setDialog] = useState<'edit' | 'cancel' | null>(null);
  const editButton = useRef<HTMLButtonElement>(null);
  const cancelButton = useRef<HTMLButtonElement>(null);

  if (!meeting.isHost || meeting.status !== 'scheduled') return null;

  return (
    <>
      <button
        type="button"
        ref={editButton}
        aria-label={`Edit ${meeting.title}`}
        onClick={() => setDialog('edit')}
        className={secondaryButton}
      >
        <Pencil className="size-5" aria-hidden="true" />
        Edit
      </button>
      <button
        type="button"
        ref={cancelButton}
        aria-label={`Cancel ${meeting.title}`}
        onClick={() => setDialog('cancel')}
        className={secondaryButton}
      >
        <CalendarX2 className="size-5" aria-hidden="true" />
        Cancel
      </button>
      <EditMeetingDialog
        meeting={meeting}
        open={dialog === 'edit'}
        onOpenChange={(open) => setDialog(open ? 'edit' : null)}
        returnFocusTo={() => editButton.current}
      />
      <CancelMeetingDialog
        meeting={meeting}
        open={dialog === 'cancel'}
        onOpenChange={(open) => setDialog(open ? 'cancel' : null)}
        returnFocusTo={() => cancelButton.current}
      />
    </>
  );
}
