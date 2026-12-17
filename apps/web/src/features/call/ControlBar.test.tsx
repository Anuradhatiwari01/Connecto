import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { ControlBar, type ControlBarProps } from './ControlBar';

function setup(overrides: Partial<ControlBarProps> = {}) {
  const props: ControlBarProps = {
    micOn: true,
    cameraOn: true,
    sharing: false,
    canShare: true,
    panel: null,
    onToggleMic: vi.fn(),
    onToggleCamera: vi.fn(),
    onToggleShare: vi.fn(),
    onTogglePanel: vi.fn(),
    onLeave: vi.fn(),
    ...overrides,
  };
  render(<ControlBar {...props} />);
  return { props, user: userEvent.setup() };
}

describe('ControlBar', () => {
  it('has every control, in the DESIGN.md order, each with an accessible name', () => {
    setup();

    const names = screen.getAllByRole('button').map((button) => button.getAttribute('aria-label'));
    expect(names).toEqual([
      'Mute microphone',
      'Turn off camera',
      'Share your screen',
      'Participants',
      'Chat',
      'Leave the call',
    ]);
    expect(screen.getByRole('toolbar', { name: 'Call controls' })).toBeInTheDocument();
  });

  it('every button name is a real label, so none is icon-only to a screen reader', () => {
    setup();

    for (const button of screen.getAllByRole('button')) {
      expect(button).toHaveAccessibleName(/\S/);
    }
  });

  it('names the action, and flips with the state: unmute, turn on camera, stop sharing', () => {
    setup({ micOn: false, cameraOn: false, sharing: true });

    expect(screen.getByRole('button', { name: 'Unmute microphone' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Turn on camera' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Stop sharing your screen' })).toBeInTheDocument();
  });

  it('calls the right handler for each button', async () => {
    const { props, user } = setup();

    await user.click(screen.getByRole('button', { name: 'Mute microphone' }));
    await user.click(screen.getByRole('button', { name: 'Turn off camera' }));
    await user.click(screen.getByRole('button', { name: 'Share your screen' }));
    await user.click(screen.getByRole('button', { name: 'Participants' }));
    await user.click(screen.getByRole('button', { name: 'Chat' }));
    await user.click(screen.getByRole('button', { name: 'Leave the call' }));

    expect(props.onToggleMic).toHaveBeenCalledTimes(1);
    expect(props.onToggleCamera).toHaveBeenCalledTimes(1);
    expect(props.onToggleShare).toHaveBeenCalledTimes(1);
    expect(props.onTogglePanel).toHaveBeenNthCalledWith(1, 'participants');
    expect(props.onTogglePanel).toHaveBeenNthCalledWith(2, 'chat');
    expect(props.onLeave).toHaveBeenCalledTimes(1);
  });

  it('is operable from the keyboard', async () => {
    const { props, user } = setup();

    await user.tab();
    expect(screen.getByRole('button', { name: 'Mute microphone' })).toHaveFocus();
    await user.keyboard('{Enter}');

    expect(props.onToggleMic).toHaveBeenCalledTimes(1);
  });

  it('shows which side panel is open', () => {
    setup({ panel: 'chat' });

    expect(screen.getByRole('button', { name: 'Chat' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'Participants' })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
  });

  it('leaves out screen sharing where the browser cannot do it', () => {
    setup({ canShare: false });

    expect(screen.queryByRole('button', { name: /screen/ })).not.toBeInTheDocument();
    expect(screen.getAllByRole('button')).toHaveLength(5);
  });

  it('shows a tooltip with the same words on focus', async () => {
    const { user } = setup();

    await user.tab();

    expect(await screen.findByRole('tooltip')).toHaveTextContent('Mute microphone');
  });
});
