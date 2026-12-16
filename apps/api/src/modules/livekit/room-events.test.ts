import { describe, expect, it, vi } from 'vitest';

import { type RoomEvent, RoomEventsService } from './room-events';

const event: RoomEvent = {
  type: 'room_started',
  meetingId: '0192f6a0-0000-7000-8000-000000000001',
  occurredAt: new Date(),
};

describe('RoomEventsService', () => {
  it('gives the event to every subscriber', async () => {
    const events = new RoomEventsService();
    const a = vi.fn(() => Promise.resolve());
    const b = vi.fn(() => Promise.resolve());
    events.subscribe(a);
    events.subscribe(b);

    await events.publish(event);

    expect(a).toHaveBeenCalledWith(event);
    expect(b).toHaveBeenCalledWith(event);
  });

  it('still reaches the other subscribers when one fails, and never rejects', async () => {
    const events = new RoomEventsService();
    const after = vi.fn(() => Promise.resolve());
    events.subscribe(() => Promise.reject(new Error('boom')));
    events.subscribe(after);

    await expect(events.publish(event)).resolves.toBeUndefined();
    expect(after).toHaveBeenCalledOnce();
  });

  it('is fine with no subscribers', async () => {
    await expect(new RoomEventsService().publish(event)).resolves.toBeUndefined();
  });
});
