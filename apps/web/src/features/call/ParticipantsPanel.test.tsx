import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { FakeParticipant } from '@/testing/fake-livekit';
import { ParticipantsPanel, type HostControls } from './ParticipantsPanel';

const me = new FakeParticipant('me', 'Alice Example', true);
const bob = new FakeParticipant('bob', 'Bob Jones');
const guest = new FakeParticipant('guest-1', 'Priya Rao');
const everyone = [me, bob, guest].map((p) => p.asParticipant());

function renderPanel(host?: Partial<HostControls>) {
  const onAct = vi.fn();
  const controls: HostControls | undefined = host && {
    onAct,
    pending: false,
    failed: false,
    ...host,
  };
  render(<ParticipantsPanel participants={everyone} host={controls} />);
  return { onAct: controls?.onAct ?? onAct, user: userEvent.setup() };
}

describe('ParticipantsPanel host menu', () => {
  it('is never offered to someone who is not the host', () => {
    renderPanel();

    expect(screen.queryByRole('button', { name: /Actions for/ })).not.toBeInTheDocument();
  });

  it('is offered for each other person, and not for the host themselves', () => {
    renderPanel({});

    expect(screen.getByRole('button', { name: 'Actions for Bob Jones' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Actions for Priya Rao' })).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Actions for Alice Example' })).toBeNull();
  });

  it('lists mute, ask to turn camera off, and remove', async () => {
    const { user } = renderPanel({});

    await user.click(screen.getByRole('button', { name: 'Actions for Bob Jones' }));

    const menu = screen.getByRole('menu');
    expect(
      within(menu)
        .getAllByRole('menuitem')
        .map((i) => i.textContent),
    ).toEqual(['Mute', 'Ask to turn camera off', 'Remove from call']);
  });

  it('mutes the person it was opened for', async () => {
    const { user, onAct } = renderPanel({});

    await user.click(screen.getByRole('button', { name: 'Actions for Priya Rao' }));
    await user.click(screen.getByRole('menuitem', { name: 'Mute' }));

    expect(onAct).toHaveBeenCalledExactlyOnceWith('guest-1', 'mute');
  });

  it('asks the person to turn their camera off', async () => {
    const { user, onAct } = renderPanel({});

    await user.click(screen.getByRole('button', { name: 'Actions for Bob Jones' }));
    await user.click(screen.getByRole('menuitem', { name: 'Ask to turn camera off' }));

    expect(onAct).toHaveBeenCalledExactlyOnceWith('bob', 'request-camera-off');
  });

  it('works from the keyboard', async () => {
    const { user, onAct } = renderPanel({});

    screen.getByRole('button', { name: 'Actions for Bob Jones' }).focus();
    await user.keyboard('{Enter}');
    await user.keyboard('{ArrowDown}{Enter}');

    expect(onAct).toHaveBeenCalledExactlyOnceWith('bob', 'request-camera-off');
  });

  it('asks before removing, and removes only after the host confirms', async () => {
    const { user, onAct } = renderPanel({});

    await user.click(screen.getByRole('button', { name: 'Actions for Bob Jones' }));
    await user.click(screen.getByRole('menuitem', { name: 'Remove from call' }));

    const dialog = await screen.findByRole('dialog', { name: 'Remove Bob Jones?' });
    expect(dialog).toHaveTextContent('will not be able to rejoin');
    expect(onAct).not.toHaveBeenCalled();

    await user.click(within(dialog).getByRole('button', { name: 'Remove' }));

    expect(onAct).toHaveBeenCalledExactlyOnceWith('bob', 'remove');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('removes nobody when the host cancels, and puts focus back on the menu button', async () => {
    const { user, onAct } = renderPanel({});
    await user.click(screen.getByRole('button', { name: 'Actions for Bob Jones' }));
    await user.click(screen.getByRole('menuitem', { name: 'Remove from call' }));

    await user.click(await screen.findByRole('button', { name: 'Cancel' }));

    expect(onAct).not.toHaveBeenCalled();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Actions for Bob Jones' })).toHaveFocus();
  });

  it('waits while an action is being sent', () => {
    renderPanel({ pending: true });

    expect(screen.getByRole('button', { name: 'Actions for Bob Jones' })).toBeDisabled();
  });

  it('says so when an action did not go through', () => {
    renderPanel({ failed: true });

    expect(screen.getByRole('alert')).toHaveTextContent('That did not go through');
  });
});
