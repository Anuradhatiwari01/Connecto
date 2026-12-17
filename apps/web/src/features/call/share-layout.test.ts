import { describe, expect, it } from 'vitest';

import { chooseShare, shareLabel, sharingAnnouncement } from './share-layout';

const alice = { id: 'a', name: 'Alice Example', isLocal: false };
const me = { id: 'me', name: 'Sam Smith', isLocal: true };

describe('chooseShare', () => {
  it('is nothing when nobody is sharing', () => {
    expect(chooseShare([], null)).toBeNull();
    expect(chooseShare([], 'a')).toBeNull();
  });

  it('is the first share unless the viewer picked another', () => {
    expect(chooseShare([alice, me], null)).toBe(alice);
    expect(chooseShare([alice, me], 'me')).toBe(me);
  });

  it('falls back to the first when the picked person stopped sharing', () => {
    expect(chooseShare([alice], 'me')).toBe(alice);
  });
});

describe('shareLabel', () => {
  it('names whose screen it is', () => {
    expect(shareLabel(alice)).toBe("Alice Example's screen");
    expect(shareLabel(me)).toBe('Your screen');
  });
});

describe('sharingAnnouncement', () => {
  it('says nothing when nobody shares', () => {
    expect(sharingAnnouncement([])).toBe('');
  });

  it('says who is sharing', () => {
    expect(sharingAnnouncement([alice])).toBe('Alice Example is sharing their screen');
    expect(sharingAnnouncement([me])).toBe('You are sharing your screen');
  });

  it('counts when several people share', () => {
    expect(sharingAnnouncement([alice, me])).toBe('2 people are sharing their screens');
  });
});
