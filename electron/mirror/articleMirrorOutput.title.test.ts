// @vitest-environment node

import { describe, expect, it } from 'vitest';

import { renderSingleArticleMirror, type MirrorRenderableNode } from './articleMirrorOutput.js';

function createArticle(args: {
  content: string;
  frontmatter?: string;
  hideTitleHeading?: boolean;
  title: string;
}): MirrorRenderableNode {
  return {
    anchorLink: null,
    content: args.content,
    ...(args.frontmatter ? { frontmatter: args.frontmatter } : {}),
    hideTitleHeading: args.hideTitleHeading ?? false,
    id: 'node-article',
    kind: 'topic',
    parentNodeId: null,
    reveal: null,
    title: args.title,
    updatedAt: '2026-07-04T00:00:00.000Z'
  };
}

describe('article mirror title rendering', () => {
  it.each([
    ['LF block', '---\nauthor: Ada\n---\n', 'Body', '---\nauthor: Ada\n---\n# Node Title\n\nBody\n'],
    ['CRLF block', '---\r\nauthor: Ada\r\n---\r\n', 'Body', '---\r\nauthor: Ada\r\n---\r\n# Node Title\n\nBody\n'],
    ['block without trailing newline', '---\na: 1\n---', 'Body', '---\na: 1\n---\n# Node Title\n\nBody\n'],
    ['block with its own H1 body', '---\na: 1\n---\n', '# Own\n\nBody', '---\na: 1\n---\n# Own\n\nBody\n'],
    ['block only', '---\na: 1\n---\n', '', '---\na: 1\n---\n# Node Title\n']
  ])('puts the stored YAML before the title heading: %s', (_name, frontmatter, content, expected) => {
    expect(renderSingleArticleMirror(createArticle({ content, frontmatter, title: 'Node Title' }), [], [])).toBe(expected);
  });

  it.each([
    ['a body heading', '\n# Own\n\nBody', '---\na: 1\n---\n\n# Own\n\nBody\n'],
    ['the added title heading', '\nBody', '---\na: 1\n---\n# Node Title\n\n\nBody\n']
  ])('keeps the blank line between the YAML block and %s', (_name, content, expected) => {
    const article = createArticle({ content, frontmatter: '---\na: 1\n---\n', title: 'Node Title' });
    expect(renderSingleArticleMirror(article, [], [])).toBe(expected);
  });

  it('keeps an existing body H1 instead of adding the node title', () => {
    const markdown = renderSingleArticleMirror(
      createArticle({
        content: '# Article H1\n\nBody',
        hideTitleHeading: true,
        title: 'Node Title'
      }),
      [],
      []
    );

    expect(markdown).toBe('# Article H1\n\nBody\n');
  });

  it('uses the node title when the body has no H1', () => {
    const markdown = renderSingleArticleMirror(
      createArticle({
        content: 'Body',
        title: 'Node Title'
      }),
      [],
      []
    );

    expect(markdown).toBe('# Node Title\n\nBody\n');
  });

  it('does not duplicate the node title when the body H1 differs from the node title', () => {
    const markdown = renderSingleArticleMirror(
      createArticle({
        content: '# Body Title\n\nBody',
        title: 'Node Title'
      }),
      [],
      []
    );

    expect(markdown).toBe('# Body Title\n\nBody\n');
  });
});
