import { describe, expect, it } from 'vitest';

import { FEED_ICON_MAX_BYTES, feedIconCandidates, feedIconDataUri } from './feedIcon.js';

describe('feed site icon', () => {
  it('lists declared icons best first, then favicon.ico, resolved against the page', () => {
    const html = `<link rel="apple-touch-icon" href="/touch.png"><link rel="icon" sizes="16x16" href="/s.png">
      <link rel='shortcut icon' sizes='32x32' href='/m.png'><link rel="stylesheet" href="/a.css">`;
    expect(feedIconCandidates(html, 'https://example.com/blog/')).toEqual([
      'https://example.com/m.png', 'https://example.com/s.png', 'https://example.com/touch.png', 'https://example.com/favicon.ico'
    ]);
  });

  it('drops non-http addresses', () => {
    expect(feedIconCandidates('<link rel="icon" href="data:image/png;base64,AAAA">', 'https://example.com/')).toEqual(['https://example.com/favicon.ico']);
  });

  it('accepts a small image and rejects oversize, unknown and scripted ones', () => {
    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]);
    expect(feedIconDataUri(png)).toMatch(/^data:image\/png;base64,/);
    expect(feedIconDataUri(new Uint8Array(FEED_ICON_MAX_BYTES + 1).fill(0x89))).toBeNull();
    expect(feedIconDataUri(new TextEncoder().encode('<html>not an image</html>'))).toBeNull();
    expect(feedIconDataUri(new TextEncoder().encode('<svg xmlns="x"><script>1</script></svg>'))).toBeNull();
    expect(feedIconDataUri(new TextEncoder().encode('<svg xmlns="x"><path/></svg>'))).toMatch(/^data:image\/svg\+xml;base64,/);
  });
});
