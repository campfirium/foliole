import { describe, expect, it } from 'vitest';

import { feedAvatarHue, feedAvatarLetter } from './feedAvatarModel';

describe('feed source avatar', () => {
  it('uses the first character, uppercased, and # for an empty title', () => {
    expect(feedAvatarLetter('  hacker news')).toBe('H');
    expect(feedAvatarLetter('少数派')).toBe('少');
    expect(feedAvatarLetter('😀 fun')).toBe('😀');
    expect(feedAvatarLetter('  ')).toBe('#');
  });

  it('gives the same hue for the same address, within range', () => {
    const hue = feedAvatarHue('https://example.com/feed.xml');
    expect(hue).toBe(feedAvatarHue('https://example.com/feed.xml'));
    expect(hue).toBeGreaterThanOrEqual(0);
    expect(hue).toBeLessThan(360);
  });
});
