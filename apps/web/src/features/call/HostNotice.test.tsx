import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { HostNotice } from './HostNotice';
import type { HostNoticeKind } from './use-host-notice';

function renderNotice(kind: HostNoticeKind, state: { micOn?: boolean; cameraOn?: boolean } = {}) {
  const handlers = { onTurnOnMic: vi.fn(), onTurnOffCamera: vi.fn(), onDismiss: vi.fn() };
  render(<HostNotice kind={kind} micOn={false} cameraOn {...state} {...handlers} />);
  return { ...handlers, user: userEvent.setup() };
}

describe('HostNotice', () => {
  it('tells you the host muted you, and lets you unmute yourself', async () => {
    const { user, onTurnOnMic, onDismiss } = renderNotice('muted');

    expect(screen.getByRole('status')).toHaveTextContent('The host turned off your microphone');
    await user.click(screen.getByRole('button', { name: 'Turn on microphone' }));

    expect(onTurnOnMic).toHaveBeenCalledOnce();
    expect(onDismiss).toHaveBeenCalledOnce();
  });

  it('offers no unmute once your microphone is already back on', () => {
    renderNotice('muted', { micOn: true });

    expect(screen.queryByRole('button', { name: 'Turn on microphone' })).not.toBeInTheDocument();
  });

  it('tells you the host asked for your camera to be off, and lets you do it', async () => {
    const { user, onTurnOffCamera } = renderNotice('camera-off-requested');

    expect(screen.getByRole('status')).toHaveTextContent('asked you to turn your camera off');
    await user.click(screen.getByRole('button', { name: 'Turn off camera' }));

    expect(onTurnOffCamera).toHaveBeenCalledOnce();
  });

  it('offers no camera button when the camera is already off', () => {
    renderNotice('camera-off-requested', { cameraOn: false });

    expect(screen.queryByRole('button', { name: 'Turn off camera' })).not.toBeInTheDocument();
  });

  it('can be dismissed without doing anything', async () => {
    const { user, onDismiss, onTurnOnMic } = renderNotice('muted');

    await user.click(screen.getByRole('button', { name: 'Got it' }));

    expect(onDismiss).toHaveBeenCalledOnce();
    expect(onTurnOnMic).not.toHaveBeenCalled();
  });
});
