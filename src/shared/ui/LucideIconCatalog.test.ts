import { expect, it } from 'vitest';

import { LUCIDE_ICON_OPTIONS } from './LucideIconCatalog';

function findIcon(id: string) {
  return LUCIDE_ICON_OPTIONS.find((icon) => icon.id === id);
}

it('includes Lucide-style keywords in icon search terms', () => {
  expect(findIcon('MessagesSquare')?.searchTerms).toEqual(
    expect.arrayContaining(['messages-square', 'discussion', 'discuss', 'speech bubbles'])
  );
});

it('includes generated name variants in icon search terms', () => {
  expect(findIcon('BookOpen')?.searchTerms).toEqual(expect.arrayContaining(['BookOpen', 'Book Open', 'book-open']));
});

it('keeps existing brand icon choices available after the library retires them', () => {
  expect(findIcon('Github')?.id).toBe('Github');
  expect(findIcon('Youtube')?.id).toBe('Youtube');
});

it('resolves every icon id written as a string in source code', async () => {
  const { readdir, readFile } = await import('node:fs/promises');
  const { join } = await import('node:path');
  const catalogIds = new Set(LUCIDE_ICON_OPTIONS.map((icon) => icon.id));
  const iconIdPattern = /\b(?:iconId|selectedIconId)\s*[:=]\s*\{?\s*['"]([A-Z][A-Za-z0-9]+)['"]/g;
  const missing: string[] = [];

  async function scan(dir: string) {
    for (const entry of await readdir(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) {
        await scan(path);
      } else if (/\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name)) {
        for (const match of (await readFile(path, 'utf8')).matchAll(iconIdPattern)) {
          if (!catalogIds.has(match[1] ?? '')) missing.push(`${path}: ${match[1]}`);
        }
      }
    }
  }

  await scan(join(process.cwd(), 'src'));
  expect(missing).toEqual([]);
});
