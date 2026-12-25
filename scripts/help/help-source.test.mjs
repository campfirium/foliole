import fs from 'node:fs';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

import { loadHelpEntries, parseHelpFile, renderHelpOutputs } from './help-source.mjs';

const repoRoot = path.resolve(import.meta.dirname, '../..');

function source(id, extra = '', text = 'Text with [[ui:settings.about.feedback]].') {
  return `# Group\n\n## [${id}] Title\n<!-- platforms: all -->\n${extra}<!-- keywords: one, two -->\n\n${text}\n`;
}

describe('help sources', () => {
  it('match the generated data that ships with the app', () => {
    for (const [file, content] of Object.entries(renderHelpOutputs(loadHelpEntries(repoRoot)))) {
      expect(fs.readFileSync(path.join(repoRoot, file), 'utf8') === content, `${file}: run npm run help:generate`).toBe(true);
    }
  });

  it('read an entry with its markers and text', () => {
    expect(parseHelpFile(source('group.short-name', '<!-- status: preview -->\n'), 'a.md')).toEqual([{
      group: 'Group', id: 'group.short-name', keywords: 'one, two', platforms: 'all', status: 'preview',
      text: 'Text with [[ui:settings.about.feedback]].', title: 'Title'
    }]);
  });

  it('keep features without a release out of the shipped data', () => {
    const entries = [...parseHelpFile(source('a.out'), 'a.md'), ...parseHelpFile(source('a.later', '<!-- status: unreleased -->\n'), 'b.md')];
    const shipped = Object.values(renderHelpOutputs(entries)).join('\n');
    expect(shipped).toContain('a.out');
    expect(shipped).not.toContain('a.later');
  });

  it('reject an interface name written out instead of referenced', () => {
    expect(() => parseHelpFile(source('a.b', '', 'Choose [[Settings]].'), 'a.md')).toThrow('[[ui:key]]');
  });
});
