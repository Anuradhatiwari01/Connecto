import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { AppShell } from './AppShell';
import { TopBar } from './TopBar';

const pathname = vi.hoisted(() => ({ current: '/chat' }));
vi.mock('next/navigation', () => ({ usePathname: () => pathname.current }));

beforeEach(() => {
  pathname.current = '/chat';
});

describe('AppShell', () => {
  it('has a skip link to the main content as its first stop, and a focusable target', async () => {
    const user = userEvent.setup();
    render(
      <AppShell>
        <p>Page body</p>
      </AppShell>,
    );

    await user.tab();
    const skip = screen.getByRole('link', { name: 'Skip to main content' });
    expect(skip).toHaveFocus();
    expect(skip).toHaveAttribute('href', '#main');
    expect(screen.getByRole('main')).toHaveAttribute('id', 'main');
    expect(within(screen.getByRole('main')).getByText('Page body')).toBeInTheDocument();
  });

  it('has the landmarks of the layout: main and help navigation, banner, one h1', () => {
    render(<AppShell>content</AppShell>);

    expect(screen.getByRole('navigation', { name: 'Main' })).toBeInTheDocument();
    expect(screen.getByRole('navigation', { name: 'Help' })).toBeInTheDocument();
    expect(screen.getByRole('banner')).toBeInTheDocument();
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
  });

  it('lists the navigation in order, with links to each page', () => {
    render(<AppShell>content</AppShell>);

    const main = within(screen.getByRole('navigation', { name: 'Main' })).getAllByRole('link');
    expect(main.map((l) => [l.textContent, l.getAttribute('href')])).toEqual([
      ['Home', '/'],
      ['Schedule', '/schedule'],
      ['Chat', '/chat'],
      ['Settings', '/settings'],
      ['Profile', '/profile'],
    ]);
    const help = within(screen.getByRole('navigation', { name: 'Help' })).getAllByRole('link');
    expect(help.map((l) => l.getAttribute('href'))).toEqual(['/support', '/faq']);
  });

  it('marks only the current page, by more than color', () => {
    render(<AppShell>content</AppShell>);

    const current = screen.getAllByRole('link', { current: 'page' });
    expect(current).toHaveLength(1);
    expect(current[0]).toHaveTextContent('Chat');
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Chat');
  });

  it.each([
    ['/', 'Home'],
    ['/schedule', 'Schedule'],
    ['/settings', 'Settings'],
    ['/faq', 'FAQ'],
  ])('shows %s as the page %s', (path, title) => {
    pathname.current = path;
    render(<AppShell>content</AppShell>);

    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(title);
    expect(screen.getByRole('link', { current: 'page' })).toHaveTextContent(title);
  });

  it('reaches every control with the keyboard', async () => {
    const user = userEvent.setup();
    render(<AppShell>content</AppShell>);

    const stops: string[] = [];
    for (let i = 0; i < 11; i += 1) {
      await user.tab();
      stops.push(
        document.activeElement?.getAttribute('aria-label') ??
          document.activeElement?.textContent ??
          '',
      );
    }
    expect(stops).toEqual([
      'Skip to main content',
      'Connecto home',
      'Home',
      'Schedule',
      'Chat',
      'Settings',
      'Profile',
      'Support',
      'FAQ',
      'Notifications',
      'Account menu',
    ]);
    // Nothing in the page body is focusable, so focus then leaves the app.
    await user.tab();
    expect(screen.getByRole('main')).not.toContainElement(document.activeElement as HTMLElement);
  });
});

describe('TopBar', () => {
  it('shows no count badge without unread messages', () => {
    render(<TopBar />);

    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it.each([
    [1, '1 unread message', '1'],
    [2, '2 unread messages', '2'],
    [99, '99 unread messages', '99'],
    [250, '250 unread messages', '99+'],
  ])('shows %i unread as a badge announced as "%s"', (count, label, text) => {
    render(<TopBar unreadChat={count} />);

    const badge = screen.getByRole('status', { name: label });
    expect(badge).toHaveTextContent(text);
  });

  it('says in words when there are unseen notifications', () => {
    const { rerender } = render(<TopBar />);
    expect(screen.getByRole('button', { name: 'Notifications' })).toBeInTheDocument();

    rerender(<TopBar hasUnseenNotifications />);
    expect(screen.getByRole('button', { name: 'Notifications, some unseen' })).toBeInTheDocument();
  });

  it('opens the account menu with the keyboard, lists its links and closes on Escape', async () => {
    const user = userEvent.setup();
    render(<TopBar />);

    const trigger = screen.getByRole('button', { name: 'Account menu' });
    trigger.focus();
    await user.keyboard('{Enter}');

    const menu = await screen.findByRole('menu');
    const items = within(menu).getAllByRole('menuitem');
    expect(items.map((i) => [i.textContent, i.getAttribute('href')])).toEqual([
      ['Profile', '/profile'],
      ['Settings', '/settings'],
      ['Support', '/support'],
      ['FAQ', '/faq'],
      ['Sign out', null],
    ]);

    await user.keyboard('{Escape}');
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
  });

  it('reaches Sign out by keyboard, and it submits the logout form', async () => {
    const user = userEvent.setup();
    const { container } = render(<TopBar />);
    const logout = container.querySelector<HTMLFormElement>('form[action="/auth/logout"]');
    expect(logout).not.toBeNull();
    expect(logout).toHaveAttribute('method', 'post');
    const submit = vi.fn((event: Event) => event.preventDefault());
    logout?.addEventListener('submit', submit);

    screen.getByRole('button', { name: 'Account menu' }).focus();
    await user.keyboard('{Enter}');
    const menu = await screen.findByRole('menu');
    await user.keyboard('{End}');

    const signOut = within(menu).getByRole('menuitem', { name: 'Sign out' });
    expect(signOut).toHaveFocus();
    expect(signOut).toHaveAttribute('form', logout?.id);

    await user.keyboard('{Enter}');
    expect(submit).toHaveBeenCalledTimes(1);
  });
});
