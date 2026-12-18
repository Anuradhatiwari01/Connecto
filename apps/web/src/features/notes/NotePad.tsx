'use client';

import { NoteEditor } from './NoteEditor';

/**
 * The note pad in the call's side sheet. It fills the height of the sheet. Notes are private to
 * the person who writes them, and the panel says so.
 */
export function NotePad({ meetingId }: { meetingId: string }) {
  return (
    <div className="flex size-full min-h-0 flex-col">
      <h3 className="text-[22px] leading-7 font-bold text-purple-800">Note pad</h3>
      <p className="mt-1 mb-3 text-sm text-ink">Only you can see your notes.</p>
      <NoteEditor meetingId={meetingId} label="Notes" fill />
    </div>
  );
}
