import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { PagedGrid } from './PagedGrid';

const people = (count: number) =>
  Array.from({ length: count }, (_, i) => ({
    key: `p${i + 1}`,
    node: <span>Person {i + 1}</span>,
  }));

function stubScreen(narrow: boolean) {
  const listeners = new Set<() => void>();
  const list = {
    matches: narrow,
    addEventListener: (_: string, fn: () => void) => listeners.add(fn),
    removeEventListener: (_: string, fn: () => void) => listeners.delete(fn),
  };
  vi.stubGlobal('matchMedia', () => list);
  return {
    set(next: boolean) {
      list.matches = next;
      act(() => listeners.forEach((fn) => fn()));
    },
  };
}

const shown = () =>
  within(screen.getByRole('list', { name: 'Participants' })).getAllByRole('listitem');

describe('PagedGrid', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('shows up to six tiles and no page dots', () => {
    render(<PagedGrid tiles={people(6)} dimmed={false} />);

    expect(shown()).toHaveLength(6);
    expect(screen.queryByRole('navigation', { name: 'Video pages' })).not.toBeInTheDocument();
  });

  it('puts the seventh person on a second page, and the dots move between pages', async () => {
    const user = userEvent.setup();
    render(<PagedGrid tiles={people(8)} dimmed={false} />);

    expect(shown()).toHaveLength(6);
    expect(screen.getByRole('button', { name: 'Page 1 of 2' })).toHaveAttribute(
      'aria-current',
      'page',
    );

    await user.click(screen.getByRole('button', { name: 'Page 2 of 2' }));

    expect(shown().map((li) => li.textContent)).toEqual(['Person 7', 'Person 8']);
    expect(screen.getByRole('button', { name: 'Page 2 of 2' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(screen.getByRole('button', { name: 'Page 1 of 2' })).not.toHaveAttribute('aria-current');

    await user.click(screen.getByRole('button', { name: 'Page 1 of 2' }));
    expect(shown()[0]).toHaveTextContent('Person 1');
  });

  it('keeps the order it is given', () => {
    render(<PagedGrid tiles={people(3)} dimmed={false} />);

    expect(shown().map((li) => li.textContent)).toEqual(['Person 1', 'Person 2', 'Person 3']);
  });

  it('moves back to a page that exists when people leave', async () => {
    const user = userEvent.setup();
    const { rerender } = render(<PagedGrid tiles={people(8)} dimmed={false} />);
    await user.click(screen.getByRole('button', { name: 'Page 2 of 2' }));

    rerender(<PagedGrid tiles={people(5)} dimmed={false} />);

    expect(shown()).toHaveLength(5);
    expect(shown()[0]).toHaveTextContent('Person 1');
    expect(screen.queryByRole('navigation', { name: 'Video pages' })).not.toBeInTheDocument();
  });

  it('uses 2 x 2 pages on a narrow screen, and follows a resize', () => {
    const media = stubScreen(true);
    render(<PagedGrid tiles={people(6)} dimmed={false} />);

    expect(shown()).toHaveLength(4);
    expect(screen.getByRole('button', { name: 'Page 1 of 2' })).toBeInTheDocument();

    media.set(false);

    expect(shown()).toHaveLength(6);
    expect(screen.queryByRole('navigation', { name: 'Video pages' })).not.toBeInTheDocument();
  });

  it('gives a lone tile a single column, so it is not left in a mostly empty 3 x 2 grid', () => {
    render(<PagedGrid tiles={people(1)} dimmed={false} />);

    expect(screen.getByRole('list', { name: 'Participants' }).className).toContain('grid-cols-1');
  });

  it('dims while reconnecting', () => {
    const { rerender } = render(<PagedGrid tiles={people(2)} dimmed />);
    expect(screen.getByRole('list', { name: 'Participants' }).className).toContain('opacity-70');

    rerender(<PagedGrid tiles={people(2)} dimmed={false} />);
    expect(screen.getByRole('list', { name: 'Participants' }).className).not.toContain(
      'opacity-70',
    );
  });
});
