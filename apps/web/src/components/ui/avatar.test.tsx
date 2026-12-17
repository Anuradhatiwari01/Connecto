import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { Avatar, initialsOf } from './avatar';

describe('initialsOf', () => {
  it.each([
    ['Steve Jobs', 'SJ'],
    ['  ada   lovelace ', 'AL'],
    ['Madonna', 'M'],
    ['Jean Claude Van Damme', 'JD'],
    ['élan vital', 'ÉV'],
    ['', null],
    ['   ', null],
    [undefined, null],
  ])('%j gives %j', (name, expected) => {
    expect(initialsOf(name)).toBe(expected);
  });
});

describe('Avatar', () => {
  it('shows initials, and hides itself from assistive technology', () => {
    const { container } = render(<Avatar name="Steve Jobs" />);

    expect(screen.getByText('SJ')).toBeInTheDocument();
    expect(container.firstElementChild).toHaveAttribute('aria-hidden', 'true');
  });

  it('shows a person icon when there is no name', () => {
    const { container } = render(<Avatar />);

    expect(container.querySelector('svg')).not.toBeNull();
  });
});
