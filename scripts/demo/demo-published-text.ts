import { readFile } from 'node:fs/promises';

import { addDemoPublishedText, renderDemoPublishedTextModule } from '../../src/demo/demoNodeText.ts';
import type { DemoPack } from '../../src/demo/demoPack.ts';

/** Adds the texts of `packs` to the published-text module and returns its new source. */
export async function renderPublishedTextUpdate(filePath: string, packs: DemoPack[]) {
  const source = await readFile(filePath, 'utf8').catch((error: NodeJS.ErrnoException) => {
    if (error.code === 'ENOENT') return '';
    throw error;
  });
  const history = source
    ? JSON.parse(source.slice(source.indexOf('= {') + 2, source.lastIndexOf(';'))) as Record<string, string[]>
    : {};
  return renderDemoPublishedTextModule(addDemoPublishedText(history, packs));
}
