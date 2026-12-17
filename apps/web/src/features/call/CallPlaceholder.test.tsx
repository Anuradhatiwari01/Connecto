import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { CallPlaceholder } from './CallPlaceholder';
import { useCallSession } from './session-store';

const { push, replace } = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push, replace }) }));

const CODE = 'k3mq-x7dp-2wzn-hb4a';
const session = {
  meetingId: 'm1',
  code: CODE,
  role: 'host' as const,
  token: 'room-token-secret',
  url: 'wss://media.example.com',
  roomName: 'meeting-m1',
  expiresAt: '2026-12-17T12:05:00.000Z',
  micEnabled: false,
  cameraEnabled: true,
};

describe('CallPlaceholder', () => {
  beforeEach(() => {
    push.mockReset();
    replace.mockReset();
    useCallSession.getState().clear();
  });

  it('sends a reloaded page back to pre-join for a fresh token', async () => {
    render(<CallPlaceholder code={CODE} />);

    expect(screen.getByRole('status')).toHaveTextContent('Taking you back');
    await waitFor(() => expect(replace).toHaveBeenCalledWith(`/join/${CODE}`));
  });

  it('does not reuse a token that was issued for a different meeting', async () => {
    useCallSession.getState().start({ ...session, code: 'aaaa-bbbb-cccc-dddd' });
    render(<CallPlaceholder code={CODE} />);

    await waitFor(() => expect(replace).toHaveBeenCalledWith(`/join/${CODE}`));
  });

  it('receives the hand-off: shows the choices, never the token', () => {
    useCallSession.getState().start(session);
    const { container } = render(<CallPlaceholder code={CODE} />);

    expect(screen.getByRole('heading', { name: 'You are in the room' })).toBeVisible();
    expect(container).toHaveTextContent('the host, with your microphone off and your camera on');
    expect(container).not.toHaveTextContent('room-token-secret');
    expect(replace).not.toHaveBeenCalled();
  });

  it('forgets the session on Leave and goes home', async () => {
    useCallSession.getState().start(session);
    const user = userEvent.setup();
    render(<CallPlaceholder code={CODE} />);

    await user.click(screen.getByRole('button', { name: 'Leave' }));

    expect(useCallSession.getState().session).toBeNull();
    expect(push).toHaveBeenCalledWith('/');
  });
});
