import { describe, expect, it } from 'vitest';

import { prepareArticleHandoff } from './prepareArticleHandoff.js';

describe('prepareArticleHandoff', () => {
  it('joins the YAML field and the body into the handed-off markdown', async () => {
    const article = await prepareArticleHandoff(async () => true, async () => ({
      content: 'Body',
      frontmatter: '---\ntitle: A\n---\n',
      title: 'A'
    }));
    expect(article).toEqual({ markdown: '---\ntitle: A\n---\nBody', title: 'A' });
  });

  it('keeps the body unchanged without a YAML field', async () => {
    const article = await prepareArticleHandoff(async () => true, async () => ({ content: 'Body', title: 'A' }));
    expect(article?.markdown).toBe('Body');
  });
});
