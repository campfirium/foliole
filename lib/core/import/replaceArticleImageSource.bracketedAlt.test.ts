import { describe, expect, it } from 'vitest';

import { collectArticleImageStorageKeys, replaceArticleImageSource } from './replaceArticleImageSource.js';

const oldKey = `${'a'.repeat(64)}.png`;
const newKey = `${'b'.repeat(64)}.webp`;

describe('images written with a bracketed label', () => {
  const body = `Before ![[揣手]](asset://${oldKey}) middle ![plain](asset://${'c'.repeat(64)}.jpg) after`;

  it('count as used, since the editor displays them', () => {
    expect(collectArticleImageStorageKeys(body).sort()).toEqual([oldKey, `${'c'.repeat(64)}.jpg`]);
  });

  it('follow a file replacement so compression cannot leave them pointing at a deleted file', () => {
    const next = replaceArticleImageSource(body, oldKey, newKey);
    expect(next).toContain(`![[揣手]](asset://${newKey})`);
    expect(collectArticleImageStorageKeys(next)).not.toContain(oldKey);
  });

  it('keep angle-bracket targets wrapped', () => {
    expect(replaceArticleImageSource(`![[x]](<asset://${oldKey}>)`, oldKey, newKey)).toBe(`![[x]](<asset://${newKey}>)`);
  });
});
