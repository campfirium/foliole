import { describe, expect, it } from 'vitest';

import { classifyAttachmentBytes } from './attachmentByteClassification.js';
import { parseMarkdownDataImageSize } from './markdownImageDataUrl.js';
import { isCleanSvgBytes, sanitizeSvgBytes, sanitizeSvgText } from './svgSanitizer.js';

const ok = '<svg xmlns="http://www.w3.org/2000/svg" width="20" height="10" viewBox="0 0 20 10"><rect width="5" height="5" fill="red"/></svg>';

function clean(input: string) {
  const out = sanitizeSvgText(input);
  expect(out).not.toBeNull();
  return out!;
}

describe('svg sanitizer', () => {
  it('keeps a plain drawing and is idempotent', () => {
    const once = clean(ok);
    expect(once).toContain('<rect width="5"');
    expect(sanitizeSvgText(once)).toBe(once);
  });

  it('drops scripts, handlers, foreignObject, animation and iframes', () => {
    const out = clean(`<svg onload="x()"><script>alert(1)</script><foreignObject><div/></foreignObject>`
      + `<animate attributeName="href" to="javascript:x"/><set/><g onclick="x()" fill="blue"><path d="M0 0"/></g></svg>`);
    expect(out).not.toMatch(/script|onload|onclick|foreignObject|animate|<set|iframe|alert/iu);
    expect(out).toContain('fill="blue"');
  });

  it('drops external references but keeps same-document ones', () => {
    const out = clean(`<svg xmlns:xlink="http://www.w3.org/1999/xlink"><use xlink:href="http://evil/x.svg#a"/>`
      + `<use href="#a"/><rect fill="url(http://evil/p)" stroke="url(#g)"/><image href="https://evil/p.png"/>`
      + `<image href="data:image/png;base64,AAAA"/><image href="data:image/svg+xml;base64,AAAA"/>`
      + `<a href="javascript:alert(1)"><path d="M0 0"/></a></svg>`);
    expect(out).not.toMatch(/evil|javascript|svg\+xml;base64/u);
    expect(out).toContain('<use href="#a"/>');
    expect(out).toContain('stroke="url(#g)"');
    expect(out).toContain('data:image/png;base64,AAAA');
    expect(out).toContain('<path d="M0 0"/>');
  });

  it('removes risky style content and keeps harmless style', () => {
    expect(clean('<svg><style>@import url(http://evil/a.css);</style><rect style="fill:url(http://e/x)"/></svg>'))
      .not.toMatch(/evil|@import|style=/u);
    expect(clean('<svg><style>.a{fill:red}</style><rect class="a"/></svg>')).toContain('.a{fill:red}');
  });

  it('rejects entities, doctype entity use and malformed documents', () => {
    expect(sanitizeSvgText('<!DOCTYPE svg [<!ENTITY x "boom">]><svg>&x;</svg>')).toBeNull();
    expect(sanitizeSvgText('<svg><g></svg>')).toBeNull();
    expect(sanitizeSvgText('<html><body/></html>')).toBeNull();
    expect(sanitizeSvgText('<svg/>trailing')).toBeNull();
    expect(sanitizeSvgText('<svg a="1" a="2"/>')).toBeNull();
    expect(clean('<!DOCTYPE svg><svg>&#65;&amp;</svg>')).toContain('A&amp;');
  });

  it('writes the standard namespaces on the root and strips foreign ones', () => {
    const out = clean('<?xml version="1.0"?><!-- c --><svg><sodipodi:namedview/><rect inkscape:label="a" width="1"/></svg>');
    expect(out.startsWith('<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink"')).toBe(true);
    expect(out).not.toMatch(/sodipodi|inkscape|<!--/u);
  });

  it('classifies only already clean bytes as svg', () => {
    const cleanBytes = new TextEncoder().encode(clean(ok));
    expect(classifyAttachmentBytes(cleanBytes)).toBe('image/svg+xml');
    expect(isCleanSvgBytes(new TextEncoder().encode(ok))).toBe(false);
    expect(classifyAttachmentBytes(new TextEncoder().encode('<svg onload="x()"/>'))).toBe('unknown');
    expect(sanitizeSvgBytes(new Uint8Array([0xff, 0xfe, 0x3c]))).toBeNull();
  });

  it('reads natural size from a data url', () => {
    const data = `data:image/svg+xml;base64,${Buffer.from(clean(ok)).toString('base64')}`;
    expect(parseMarkdownDataImageSize(data)).toEqual({ height: 10, width: 20 });
  });
});
