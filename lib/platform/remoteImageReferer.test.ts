import { expect, it } from 'vitest';

import { remoteImageReferer } from './remoteImageReferer.js';

it('sends only the article page origin, never its path, query or credentials', () => {
  expect(remoteImageReferer('https://sspai.com/post/60003?a=1#x', 'https://cdnfile.sspai.com/a.jpeg')).toBe('https://sspai.com/');
  expect(remoteImageReferer('http://blog.example/p', 'https://cdn.example/a.png')).toBe('http://blog.example/');
  expect(remoteImageReferer('https://u:p@blog.example/p', 'https://cdn.example/a.png')).toBeNull();
});

it('never leaves an https page for a plain http image, and ignores anything that is not a web page', () => {
  expect(remoteImageReferer('https://blog.example/p', 'http://cdn.example/a.png')).toBeNull();
  expect(remoteImageReferer(undefined, 'https://cdn.example/a.png')).toBeNull();
  expect(remoteImageReferer('/Users/me/note.html', 'https://cdn.example/a.png')).toBeNull();
});
