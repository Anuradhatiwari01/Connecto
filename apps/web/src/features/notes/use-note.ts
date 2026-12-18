'use client';

import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';

import { ApiError } from '@/lib/api/errors';
import { getNote, putNote, type Note } from './notes-api';
import { useNoteDrafts } from './notes-store';

/** A pause this long in typing is when a save starts. */
export const SAVE_AFTER_MS = 1000;
/** After a failed save, try again this often until it goes through. */
export const RETRY_AFTER_MS = 5000;

export const noteKey = (meetingId: string) => ['notes', meetingId] as const;

// One save at a time per meeting, so a save always carries the updatedAt that the one before it
// returned. A save asks for the draft when it runs, not when it was asked for, so a save that
// waited sends the newest text.
const queues = new Map<string, Promise<unknown>>();

function saveDraft(client: QueryClient, meetingId: string): Promise<unknown> {
  async function run() {
    const draft = useNoteDrafts.getState().drafts[meetingId];
    const known = client.getQueryData<Note>(noteKey(meetingId));
    if (draft === undefined || !known || draft === known.text) return;

    const saved = await putNote(meetingId, draft, known.updatedAt);
    client.setQueryData(noteKey(meetingId), saved);
    // Text typed while the request was out stays a draft and is saved next.
    if (useNoteDrafts.getState().drafts[meetingId] === saved.text) {
      useNoteDrafts.getState().discard(meetingId);
    }
  }
  const next = (queues.get(meetingId) ?? Promise.resolve()).catch(() => undefined).then(run);
  queues.set(meetingId, next);
  return next;
}

export type NoteStatus = 'saved' | 'saving' | 'error' | 'conflict';

const status = (error: unknown) => (error instanceof ApiError ? error.status : undefined);

/** A cancelled meeting, or one that is gone: trying again will not help. */
const isFinal = (error: unknown) => [403, 404, 410].includes(status(error) ?? 0);

export function describeSaveError(error: unknown): string {
  if (status(error) === 410)
    return 'This consultation was cancelled, so notes can no longer be saved.';
  if (isFinal(error)) return 'You can no longer save notes on this consultation.';
  return 'Your text is kept here, and saving will be tried again.';
}

/**
 * Your private note on a meeting: loading it, editing it and saving it as you type. Server state is
 * in TanStack Query. The text being typed is a draft in a store, so it survives the panel closing
 * and a failed request, and it is sent once more when the editor goes away.
 */
export function useNote(meetingId: string, { readOnly = false }: { readOnly?: boolean } = {}) {
  const client = useQueryClient();
  const note = useQuery({
    queryKey: noteKey(meetingId),
    queryFn: () => getNote(meetingId),
    // Saves keep the cache current. A refetch under a draft would change the version it saves over.
    staleTime: Infinity,
    refetchOnWindowFocus: false,
  });
  const draft = useNoteDrafts((state) => state.drafts[meetingId]);
  const edit = useNoteDrafts((state) => state.edit);

  const save = useMutation({ mutationFn: () => saveDraft(client, meetingId) });
  const { mutate, reset, isPending, isError, error } = save;

  const conflict = status(error) === 409;
  const stopped = conflict || (isError && isFinal(error));
  const dirty =
    !readOnly && draft !== undefined && note.data !== undefined && draft !== note.data.text;

  useEffect(() => {
    if (!dirty || isPending || stopped) return;
    const timer = setTimeout(() => mutate(), isError ? RETRY_AFTER_MS : SAVE_AFTER_MS);
    return () => clearTimeout(timer);
  }, [dirty, draft, isPending, isError, stopped, mutate]);

  // Closing the panel, or leaving the call, must not wait out the pause.
  const leaving = useRef(() => {});
  useEffect(() => {
    leaving.current = () => {
      if (dirty && !stopped) mutate();
    };
  });
  useEffect(() => () => leaving.current(), []);

  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  const noteStatus: NoteStatus = conflict
    ? 'conflict'
    : isError
      ? 'error'
      : isPending || dirty
        ? 'saving'
        : 'saved';

  // Read the saved version again before choosing, so the choice is made on what is really there.
  async function reread(): Promise<boolean> {
    try {
      await client.fetchQuery({
        queryKey: noteKey(meetingId),
        queryFn: () => getNote(meetingId),
        staleTime: 0,
      });
      return true;
    } catch {
      return false;
    }
  }

  return {
    loading: note.isPending,
    loadFailed: note.isError && note.data === undefined,
    reload: () => void note.refetch(),
    text: draft ?? note.data?.text ?? '',
    savedBefore: !!note.data?.updatedAt,
    status: noteStatus,
    errorMessage: isError ? describeSaveError(error) : null,
    /** A failed save is not final, so it can be tried at once. */
    canRetry: isError && !stopped,
    change(text: string) {
      edit(meetingId, text);
      // Typing again after a failure starts a fresh attempt after the usual pause.
      if (isError && !conflict) reset();
    },
    retry: () => mutate(),
    /** Another tab or device changed the note: keep what is typed here and save over it. */
    async keepMine() {
      if (await reread()) mutate();
    },
    /** ...or drop what is typed here and show what was saved. */
    async useSaved() {
      if (!(await reread())) return;
      useNoteDrafts.getState().discard(meetingId);
      reset();
    },
  };
}
