import { describe, expect, it } from 'vitest';

import { classifyAttachmentBytes } from '../../../platform/attachmentByteClassification.js';

import { collectManagedEpubImages } from './epubEmbeddedImages.js';
import { readInlineEpubSvg, registerInlineEpubSvg } from './epubInlineSvgEntries.js';
import { inlineEpubSvgImages } from './epubSvgImages.js';

function run(html: string) {
  const files = new Map<string, Uint8Array>();
  const out = inlineEpubSvgImages(html, (name, bytes) => files.set(name, bytes));
  return { files, out };
}

describe('EPUB SVG drawings', () => {
  it('keeps the bitmap wrapped in an SVG as before', () => {
    const { out, files } = run('<p><svg xmlns="http://www.w3.org/2000/svg"><image xlink:href="cover.jpg"/></svg></p>');
    expect(out).toContain('<img src="cover.jpg">');
    expect(files.size).toBe(0);
  });

  it('turns a drawing in the page into a named, sanitized SVG file next to the chapter', () => {
    const { out, files } = run('<p>x <svg width="10" height="5" onload="x()"><script>1</script><path d="M0 0h10"/></svg> y</p>');
    const [name, bytes] = [...files][0]!;
    expect(out).toContain(`<img src="${name}">`);
    expect(name).toMatch(/^foliole-inline-[0-9a-f]{8}\.svg$/u);
    expect(classifyAttachmentBytes(bytes)).toBe('image/svg+xml');
    expect(new TextDecoder().decode(bytes)).not.toMatch(/script|onload/u);
  });

  it('copies shared glyph definitions into a drawing that references them and skips the hidden store', () => {
    const { out, files } = run('<svg style="display:none"><defs><path id="g1" d="M0 0l5 5"/></defs></svg>'
      + '<p><svg viewBox="0 0 10 10"><use xlink:href="#g1"/></svg></p>');
    expect(files.size).toBe(1);
    const text = new TextDecoder().decode([...files.values()][0]!);
    expect(text).toContain('id="g1"');
    expect(text).toContain('<use');
    expect(out).toContain('<svg style="display:none">');
  });

  it('leaves a drawing alone when no place to keep it is given', () => {
    const html = '<p><svg><path d="M0 0"/></svg></p>';
    expect(inlineEpubSvgImages(html)).toContain('<svg>');
  });

  it('makes the image collectable from the chapter without a file in the book', () => {
    const entries = new Map<string, Uint8Array>();
    registerInlineEpubSvg(entries, 'OEBPS/text/foliole-inline-1.svg', new TextEncoder().encode('<svg/>'));
    expect(readInlineEpubSvg(entries, 'OEBPS/text/foliole-inline-1.svg')).toBeDefined();
    const images = collectManagedEpubImages('![](foliole-inline-1.svg)', 'OEBPS/text/ch1.xhtml', entries);
    expect(images).toEqual([expect.objectContaining({ mimeType: 'image/svg+xml', destination: 'foliole-inline-1.svg' })]);
  });
});
