import { describe, expect, it } from 'vitest';

import { footerNav, isActive, primaryNav, titleFor } from './nav';

describe('navigation', () => {
  it('lists the entries in the order DESIGN.md gives', () => {
    expect(primaryNav.map((e) => e.label)).toEqual([
      'Home',
      'Schedule',
      'Chat',
      'Settings',
      'Profile',
    ]);
    expect(footerNav.map((e) => e.label)).toEqual(['Support', 'FAQ']);
  });

  it('matches Home only on the root, and every other entry on its own pages too', () => {
    expect(isActive('/', '/')).toBe(true);
    expect(isActive('/', '/chat')).toBe(false);
    expect(isActive('/chat', '/chat')).toBe(true);
    expect(isActive('/chat', '/chat/42')).toBe(true);
    expect(isActive('/chat', '/chatroom')).toBe(false);
  });

  it('titles the page from the navigation, falling back to the product name', () => {
    expect(titleFor('/')).toBe('Home');
    expect(titleFor('/schedule/new')).toBe('Schedule');
    expect(titleFor('/faq')).toBe('FAQ');
    expect(titleFor('/history')).toBe('History');
    expect(titleFor('/history/42')).toBe('History');
    expect(titleFor('/nowhere')).toBe('Connecto');
  });
});
