import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { TileView, type TileViewProps } from './TileView';

const base: TileViewProps = {
  name: 'Alice Example',
  video: null,
  micMuted: false,
  speaking: false,
  reconnecting: false,
  poorConnection: false,
};

const tile = (container: HTMLElement) => container.firstElementChild as HTMLElement;

describe('TileView', () => {
  it('camera off: the purple tile, a microphone icon in the middle, the name bottom left', () => {
    const { container } = render(<TileView {...base} />);

    expect(tile(container).className).toContain('--grad-tile-off');
    expect(screen.getByText('Camera off')).toBeInTheDocument();
    expect(screen.getByText('Alice Example')).toBeVisible();
    // The icon is decorative, the words carry the meaning.
    expect(container.querySelectorAll('svg[aria-hidden="true"]').length).toBeGreaterThan(0);
  });

  it('compact: a smaller microphone circle, for the side strip', () => {
    const { container, rerender } = render(<TileView {...base} />);
    expect(container.querySelector('.size-16')).not.toBeNull();

    rerender(<TileView {...base} compact />);

    expect(container.querySelector('.size-16')).toBeNull();
    expect(container.querySelector('.size-10')).not.toBeNull();
  });

  it('camera on: shows the video and not the placeholder', () => {
    render(<TileView {...base} video={<video data-testid="video" />} />);

    expect(screen.getByTestId('video')).toBeInTheDocument();
    expect(screen.queryByText('Camera off')).not.toBeInTheDocument();
  });

  it('muted: says so in words, for people who cannot see the icon', () => {
    render(<TileView {...base} micMuted />);

    expect(screen.getByText(', microphone off')).toBeInTheDocument();
  });

  it('not muted: says nothing about the microphone', () => {
    render(<TileView {...base} />);

    expect(screen.queryByText(', microphone off')).not.toBeInTheDocument();
  });

  it('speaking: the purple outline, and a pulsing ring on the microphone circle', () => {
    const { container } = render(<TileView {...base} speaking />);

    expect(tile(container)).toHaveAttribute('data-speaking', 'true');
    expect(tile(container).className).toContain('outline-purple-400');
    expect(container.querySelector('.animate-pulse')).not.toBeNull();
  });

  it('not speaking: no outline', () => {
    const { container } = render(<TileView {...base} />);

    expect(tile(container)).toHaveAttribute('data-speaking', 'false');
    expect(tile(container).className).not.toContain('outline-purple-400');
  });

  it('reconnecting: dims the tile with a spinner and the word', () => {
    render(<TileView {...base} reconnecting />);

    expect(screen.getByText('Reconnecting...')).toBeVisible();
  });

  it('poor connection: a signal icon with a name; nothing when the line is fine', () => {
    const { rerender } = render(<TileView {...base} poorConnection />);
    expect(screen.getByRole('img', { name: 'Poor connection' })).toBeInTheDocument();

    rerender(<TileView {...base} />);
    expect(screen.queryByRole('img', { name: 'Poor connection' })).not.toBeInTheDocument();
  });

  it('is not glass: video tiles never are', () => {
    const { container } = render(<TileView {...base} video={<video />} />);

    expect(tile(container).className).not.toMatch(/glass|backdrop/);
  });
});
