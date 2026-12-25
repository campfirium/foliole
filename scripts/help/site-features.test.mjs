import { describe, expect, it } from 'vitest';

import { renderSiteFeatures, toSiteEntry } from './site-features.mjs';

const entry = (over = {}) => ({
  group: '2. Flow', id: 'flow.a', keywords: 'k', platforms: 'all', title: 'A',
  text: 'What it does.\n\n- **Where**: [[ui:desktop.where]].\n\n**Questions**\n\n- **Why?** See [[sys:shelved]].',
  ...over
});

describe('website feature data', () => {
  it('keeps the explanation and questions, and only the labels they name', () => {
    const data = renderSiteFeatures(
      [entry(), entry({ id: 'flow.b', status: 'unreleased' }), entry({ id: 'flow.c', status: 'preview' })],
      (refs) => ({ en: refs })
    );
    expect(data.groups).toMatchObject([{ id: 'flow', title: 'Flow' }]);
    expect(data.groups[0].entries.map(({ id }) => id)).toEqual(['flow.a', 'flow.c']);
    expect(data.groups[0].entries[0]).toMatchObject({ summary: 'What it does.', faq: [{ q: 'Why?', a: 'See [[sys:shelved]].' }] });
    expect(data.groups[0].entries[1].preview).toBe(true);
    expect(data.labels.en).toEqual(['sys:shelved']);
  });

  it('asks for a new translation only when the shown text changes', () => {
    const { hash } = toSiteEntry(entry());
    expect(toSiteEntry(entry({ text: entry().text.replace('desktop.where', 'desktop.elsewhere') })).hash).toBe(hash);
    expect(toSiteEntry(entry({ text: entry().text.replace('does', 'did') })).hash).not.toBe(hash);
  });
});
