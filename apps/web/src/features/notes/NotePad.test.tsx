import { act, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiError } from '@/lib/api/errors';
import { renderApp } from '@/testing/app-render';
import { MAX_NOTE_LENGTH } from './notes-api';
import { useNoteDrafts } from './notes-store';
import { NotePad } from './NotePad';
import { RETRY_AFTER_MS, SAVE_AFTER_MS } from './use-note';

const ID = '3f2b8c1e-5a4d-4e6f-9b7a-1c2d3e4f5a6b';
const URL = `/meetings/${ID}/notes`;

const { get, put } = vi.hoisted(() => ({ get: vi.fn(), put: vi.fn() }));
vi.mock('@/features/auth/api', () => ({ api: { get, put } }));

const note = (text: string, updatedAt: string | null) => ({ meetingId: ID, text, updatedAt });
const T1 = '2026-12-01T10:00:00.000Z';
const T2 = '2026-12-01T10:05:00.000Z';

/** Lets pending promises and zero-delay timers run, with the clock fake. */
const settle = () => act(() => vi.advanceTimersByTimeAsync(0));
/** Moves the clock, then lets what that started finish, such as a request that answers at once. */
const wait = (ms: number) =>
  act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
    await vi.advanceTimersByTimeAsync(10);
  });
const field = () => screen.getByRole('textbox', { name: 'Notes' }) as HTMLTextAreaElement;
const type = (text: string) => fireEvent.change(field(), { target: { value: text } });

async function open(saved = note('Ask about sleep', T1)) {
  get.mockResolvedValue(saved);
  const view = renderApp(<NotePad meetingId={ID} />);
  await settle();
  return view;
}

describe('NotePad', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    get.mockReset();
    put.mockReset();
    useNoteDrafts.setState({ drafts: {} });
  });
  afterEach(() => vi.useRealTimers());

  it('shows the heading, says it is private, and fills in the saved note', async () => {
    await open();

    expect(screen.getByRole('heading', { name: 'Note pad' })).toBeInTheDocument();
    expect(screen.getByText('Only you can see your notes.')).toBeInTheDocument();
    expect(field()).toHaveValue('Ask about sleep');
    expect(screen.getByRole('status')).toHaveTextContent('Saved');
    expect(get).toHaveBeenCalledWith(URL);
  });

  it('saves after a pause in typing, once, with what was typed last', async () => {
    put.mockResolvedValue(note('Ask about sleep and diet', T2));
    await open();

    type('Ask about sleep and d');
    await wait(SAVE_AFTER_MS - 100);
    type('Ask about sleep and diet');
    await wait(SAVE_AFTER_MS - 100);
    expect(put).not.toHaveBeenCalled();
    expect(screen.getByRole('status')).toHaveTextContent('Saving...');

    await wait(200);
    expect(put).toHaveBeenCalledTimes(1);
    expect(put).toHaveBeenCalledWith(URL, { text: 'Ask about sleep and diet', updatedAt: T1 });
    expect(screen.getByRole('status')).toHaveTextContent('Saved');
    expect(field()).toHaveValue('Ask about sleep and diet');
  });

  it('sends no updatedAt for the very first save, then the one it got back', async () => {
    put.mockResolvedValueOnce(note('one', T1)).mockResolvedValueOnce(note('one two', T2));
    await open(note('', null));

    type('one');
    await wait(SAVE_AFTER_MS);
    type('one two');
    await wait(SAVE_AFTER_MS);

    expect(put).toHaveBeenNthCalledWith(1, URL, { text: 'one' });
    expect(put).toHaveBeenNthCalledWith(2, URL, { text: 'one two', updatedAt: T1 });
  });

  it('sends text typed during a save in a second save, after the first', async () => {
    let finish!: (value: unknown) => void;
    put
      .mockReturnValueOnce(new Promise((resolve) => (finish = resolve)))
      .mockResolvedValueOnce(note('abc', T2));
    await open(note('a', T1));

    type('ab');
    await wait(SAVE_AFTER_MS);
    type('abc');
    await wait(SAVE_AFTER_MS * 2);
    expect(put).toHaveBeenCalledTimes(1);

    finish(note('ab', '2026-12-01T10:02:00.000Z'));
    await wait(SAVE_AFTER_MS);
    expect(put).toHaveBeenCalledTimes(2);
    expect(put).toHaveBeenLastCalledWith(URL, {
      text: 'abc',
      updatedAt: '2026-12-01T10:02:00.000Z',
    });
    expect(field()).toHaveValue('abc');
  });

  it('keeps the text when a save fails, says so, and tries again by itself', async () => {
    put
      .mockRejectedValueOnce(new ApiError(0, 'Could not reach the server.'))
      .mockResolvedValueOnce(note('Ask more', T2));
    await open();

    type('Ask more');
    await wait(SAVE_AFTER_MS);

    expect(screen.getByRole('alert')).toHaveTextContent('Could not save.');
    expect(screen.getByRole('alert')).toHaveTextContent('Your text is kept here');
    expect(field()).toHaveValue('Ask more');

    await wait(RETRY_AFTER_MS);
    expect(put).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Saved');
  });

  it('retries at once from Try again', async () => {
    put
      .mockRejectedValueOnce(new ApiError(500, 'Something went wrong.'))
      .mockResolvedValueOnce(note('Ask more', T2));
    await open();
    type('Ask more');
    await wait(SAVE_AFTER_MS);

    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await settle();

    expect(put).toHaveBeenCalledTimes(2);
    expect(screen.getByRole('status')).toHaveTextContent('Saved');
  });

  it('does not keep retrying a cancelled consultation', async () => {
    put.mockRejectedValue(new ApiError(410, 'This meeting was cancelled'));
    await open();

    type('Late thought');
    await wait(SAVE_AFTER_MS);
    await wait(RETRY_AFTER_MS * 3);

    expect(put).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('alert')).toHaveTextContent('cancelled');
    expect(screen.queryByRole('button', { name: 'Try again' })).not.toBeInTheDocument();
    expect(field()).toHaveValue('Late thought');
  });

  describe('when the note changed somewhere else (409)', () => {
    async function conflict() {
      put.mockRejectedValueOnce(new ApiError(409, 'The note was changed'));
      await open();
      type('From this tab');
      await wait(SAVE_AFTER_MS);
      expect(screen.getByRole('alert')).toHaveTextContent('changed in another window');
      // It waits for a choice and does not save again by itself.
      await wait(RETRY_AFTER_MS * 2);
      expect(put).toHaveBeenCalledTimes(1);
    }

    it('keeps what was typed and saves it over the newer version', async () => {
      await conflict();
      get.mockResolvedValue(note('From the phone', T2));
      put.mockResolvedValueOnce(note('From this tab', '2026-12-01T10:09:00.000Z'));

      fireEvent.click(screen.getByRole('button', { name: 'Keep what I wrote here' }));
      await settle();

      expect(put).toHaveBeenLastCalledWith(URL, { text: 'From this tab', updatedAt: T2 });
      expect(field()).toHaveValue('From this tab');
      expect(screen.getByRole('status')).toHaveTextContent('Saved');
    });

    it('shows the saved note instead, and drops what was typed', async () => {
      await conflict();
      get.mockResolvedValue(note('From the phone', T2));

      fireEvent.click(screen.getByRole('button', { name: 'Show the saved note' }));
      await settle();

      expect(field()).toHaveValue('From the phone');
      expect(put).toHaveBeenCalledTimes(1);
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });
  });

  it('sends unsaved text when the panel closes, without waiting out the pause', async () => {
    put.mockResolvedValue(note('Before I go', T2));
    const { unmount } = await open();

    type('Before I go');
    unmount();
    await settle();

    expect(put).toHaveBeenCalledWith(URL, { text: 'Before I go', updatedAt: T1 });
  });

  it('keeps text that could not be sent, for when the panel opens again', async () => {
    put.mockRejectedValue(new ApiError(0, 'offline'));
    const { unmount } = await open();
    type('Do not lose me');
    unmount();
    await settle();

    put.mockResolvedValue(note('Do not lose me', T2));
    await open();

    expect(field()).toHaveValue('Do not lose me');
    await wait(SAVE_AFTER_MS);
    expect(put).toHaveBeenLastCalledWith(URL, { text: 'Do not lose me', updatedAt: T1 });
  });

  it('asks the browser to confirm leaving the page while text is unsaved', async () => {
    put.mockResolvedValue(note('x', T2));
    await open();

    const early = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(early);
    expect(early.defaultPrevented).toBe(false);

    type('x');
    const unsaved = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(unsaved);
    expect(unsaved.defaultPrevented).toBe(true);

    await wait(SAVE_AFTER_MS);
    const saved = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(saved);
    expect(saved.defaultPrevented).toBe(false);
  });

  it('says so when the note cannot be loaded, and loads it on Try again', async () => {
    get.mockRejectedValueOnce(new ApiError(500, 'Boom'));
    renderApp(<NotePad meetingId={ID} />);
    await settle();

    expect(screen.getByRole('alert')).toHaveTextContent('Could not load your note.');
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();

    get.mockResolvedValue(note('Back again', T1));
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await settle();

    expect(field()).toHaveValue('Back again');
  });

  it('stops at the length the API accepts and counts down near it', async () => {
    await open(note('', null));
    expect(field()).toHaveAttribute('maxlength', String(MAX_NOTE_LENGTH));
    expect(screen.queryByText(/characters left/)).not.toBeInTheDocument();

    type('a'.repeat(MAX_NOTE_LENGTH - 20));
    expect(screen.getByText('20 characters left')).toBeInTheDocument();
  });
});
