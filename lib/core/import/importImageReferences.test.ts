import { describe, expect, it } from 'vitest';

import { rewriteImportedImageReferences } from './importImageReferences.js';

const KEY = `${'a'.repeat(64)}.png`;

function rewrite(content: string, missing: string[] = []) {
  const requested: string[] = [];
  const result = rewriteImportedImageReferences(content, ({ destination }) => {
    requested.push(destination);
    if (/^https?:|^data:|^asset:/.test(destination)) return { status: 'skipped' };
    return missing.includes(destination)
      ? { status: 'error', message: `Missing local image: ${destination}` }
      : { status: 'imported', storageKey: KEY };
  });
  return { ...result, requested };
}

describe('rewriteImportedImageReferences', () => {
  it('turns reference and raw HTML images into attachment images and drops the used definition', () => {
    const { content, degradedMessages } = rewrite([
      '![Ref][pic]', '<img src="images/my photo.png" alt="Raw" width="200">', '[pic]: images/ref.png "T"', ''
    ].join('\n\n'));
    expect(content).toBe(`![Ref](asset://${KEY} "T")\n\n![Raw|200](asset://${KEY})\n\n`);
    expect(degradedMessages).toEqual([]);
  });

  it('keeps a definition a link still uses', () => {
    const { content } = rewrite('![Ref][pic] and [see][pic]\n\n[pic]: a.png');
    expect(content).toBe(`![Ref](asset://${KEY}) and [see][pic]\n\n[pic]: a.png`);
  });

  it('keeps the source form and reports each image it cannot read', () => {
    const source = '![Ref][pic]\n\n<img src="gone.png">\n\n[pic]: lost.png';
    const { content, degradedMessages } = rewrite(source, ['lost.png', 'gone.png']);
    expect(content).toBe(source);
    expect(degradedMessages).toEqual(['Missing local image: lost.png', 'Missing local image: gone.png']);
  });

  it('never reads sample syntax in code or comments', () => {
    const source = [
      '`![a](span.png)` and `![[span.png]]`', '```\n![a](fence.png)\n<img src="fence.png">\n![[fence.png]]\n```',
      'Text\n\n    ![a](indented.png)', '<!-- ![a](comment.png) <img src="comment.png"> -->'
    ].join('\n\n');
    const { content, requested } = rewrite(source);
    expect(content).toBe(source);
    expect(requested).toEqual([]);
  });

  it('still reads images next to code, including lenient paths', () => {
    const { content } = rewrite('![a `code` alt](My Board (1).png) `x` ![[b.png]]');
    expect(content).toBe(`![a \`code\` alt](asset://${KEY}) \`x\` ![b](asset://${KEY})`);
  });

  it('leaves remote raw HTML images alone', () => {
    const source = '<img src="https://example.com/a.png">\n\n<img src="//example.com/b.png">';
    expect(rewrite(source)).toMatchObject({ content: source, degradedMessages: [] });
  });
});
