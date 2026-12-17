import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { SideSheet } from './SideSheet';

function phone(matches: boolean) {
  vi.stubGlobal(
    'matchMedia',
    vi.fn(() => ({ matches, addEventListener: vi.fn(), removeEventListener: vi.fn() })),
  );
}

afterEach(() => vi.unstubAllGlobals());

describe('SideSheet', () => {
  it('is named for screen readers, and shows what it is given', () => {
    render(
      <SideSheet label="Notes" onClose={vi.fn()}>
        <p>The panel</p>
      </SideSheet>,
    );

    expect(screen.getByRole('dialog', { name: 'Notes' })).toHaveTextContent('The panel');
  });

  it('slides over the right of its container on a wide screen', () => {
    phone(false);
    render(
      <SideSheet label="Notes" onClose={vi.fn()}>
        x
      </SideSheet>,
    );

    expect(screen.getByRole('dialog').className).toContain('absolute');
    expect(screen.getByRole('dialog').className).not.toContain('inset-0');
  });

  it('takes the whole screen on a phone, with a close button', async () => {
    phone(true);
    const onClose = vi.fn();
    render(
      <SideSheet label="Notes" onClose={onClose}>
        x
      </SideSheet>,
    );

    expect(screen.getByRole('dialog').className).toContain('fixed inset-0');
    await userEvent.click(screen.getByRole('button', { name: 'Close panel' }));
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('closes on Escape, and not when something outside it is pressed', async () => {
    const onClose = vi.fn();
    render(
      <>
        <button type="button">Outside</button>
        <SideSheet label="Notes" onClose={onClose}>
          x
        </SideSheet>
      </>,
    );

    await userEvent.click(screen.getByRole('button', { name: 'Outside' }));
    expect(onClose).not.toHaveBeenCalled();

    await userEvent.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalledOnce();
  });
});
