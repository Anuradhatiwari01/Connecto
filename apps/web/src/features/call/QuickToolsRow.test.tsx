import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { QuickToolsRow } from './QuickToolsRow';

const row = (notes: { open: boolean; onToggle: () => void } | null) =>
  render(<QuickToolsRow sharing={false} onToggleShare={vi.fn()} notes={notes} />);

describe('QuickToolsRow', () => {
  it('opens the note pad from its tile, and shows when it is open', async () => {
    const onToggle = vi.fn();
    const { rerender } = row({ open: false, onToggle });

    const tile = screen.getByRole('button', { name: 'Note pad' });
    expect(tile).toHaveAttribute('aria-pressed', 'false');
    await userEvent.click(tile);
    expect(onToggle).toHaveBeenCalledOnce();

    rerender(
      <QuickToolsRow sharing={false} onToggleShare={vi.fn()} notes={{ open: true, onToggle }} />,
    );
    expect(screen.getByRole('button', { name: 'Note pad' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  it('does not offer the note pad to a guest, and says why', async () => {
    row(null);

    const tile = screen.getByRole('button', { name: 'Note pad For signed-in members' });
    expect(tile).toHaveAttribute('aria-disabled', 'true');
    expect(tile).not.toHaveAttribute('aria-pressed');
  });
});
