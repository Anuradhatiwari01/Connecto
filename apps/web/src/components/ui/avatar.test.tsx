import { render } from '@testing-library/react';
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

    expect(container.firstElementChild).toHaveAttribute('data-initials', 'SJ');
    expect(container.firstElementChild).toHaveAttribute('aria-hidden', 'true');
  });

  it('draws the initials as generated content, so they are not text that a button would absorb', () => {
    const { container } = render(<Avatar name="Steve Jobs" />);

    expect(container.firstElementChild).toHaveClass('after:content-[attr(data-initials)]');
    expect(container.firstElementChild).toBeEmptyDOMElement();
  });

  it('shows a person icon when there is no name', () => {
    const { container } = render(<Avatar />);

    expect(container.querySelector('svg')).not.toBeNull();
  });
});
