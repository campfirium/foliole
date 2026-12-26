import fs from 'node:fs';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

import { readEnglishLabel } from './help-english-labels.mjs';
import { checkEntryIds, loadHelpEntries, parseHelpFile, renderHelpOutputs } from './help-source.mjs';

const repoRoot = path.resolve(import.meta.dirname, '../..');

function source(id, extra = '', text = 'Text with [[ui:settings.about.feedback]].') {
  return `# Group\n\n## [${id}] Title\n<!-- platforms: all -->\n${extra}<!-- keywords: one, two -->\n\n${text}\n`;
}

describe('help sources', () => {
  it('match the generated data that ships with the app', () => {
    for (const [file, content] of Object.entries(renderHelpOutputs(loadHelpEntries(repoRoot), readEnglishLabel))) {
      expect(fs.readFileSync(path.join(repoRoot, file), 'utf8') === content, `${file}: run npm run help:generate`).toBe(true);
    }
  });

  it('name interface references in English, and reject one without a name', () => {
    expect(readEnglishLabel('sys:shelved')).toBe('Shelved');
    expect(readEnglishLabel('ui:settings.about.feedback')).toMatch(/^[A-Z][^…]*$/u);
    expect(() => readEnglishLabel('ui:no.such.key')).toThrow('ui:no.such.key');
  });

  it('read an entry with its markers and text', () => {
    expect(parseHelpFile(source('group.short-name', '<!-- status: preview -->\n'), 'a.md')).toEqual([{
      group: 'Group', id: 'group.short-name', keywords: 'one, two', platforms: 'all', status: 'preview',
      text: 'Text with [[ui:settings.about.feedback]].', title: 'Title'
    }]);
  });

  it('keep features without a release out of the shipped data', () => {
    const entries = [...parseHelpFile(source('a.out'), 'a.md'), ...parseHelpFile(source('a.later', '<!-- status: unreleased -->\n'), 'b.md')];
    const shipped = Object.values(renderHelpOutputs(entries, readEnglishLabel)).join('\n');
    expect(shipped).toContain('a.out');
    expect(shipped).not.toContain('a.later');
  });

  it('read a rule with its related entries, and ship no related entry without a release', () => {
    const entries = [
      ...parseHelpFile(source('rule.one', '<!-- related: a.out, a.later -->\n'), 'a.md', 'rule'),
      ...parseHelpFile(source('a.out'), 'b.md'),
      ...parseHelpFile(source('a.later', '<!-- status: unreleased -->\n'), 'c.md')
    ];
    expect(entries[0]).toMatchObject({ kind: 'rule', related: ['a.out', 'a.later'] });
    expect(() => checkEntryIds(entries)).not.toThrow();
    expect(Object.values(renderHelpOutputs(entries, readEnglishLabel)).join('\n')).not.toContain('a.later');
  });

  it('reject a related entry that does not exist or is not an entry id', () => {
    expect(() => checkEntryIds(parseHelpFile(source('a.b', '<!-- related: a.missing -->\n'), 'a.md'))).toThrow('a.missing');
    expect(() => parseHelpFile(source('a.b', '<!-- related: Queue -->\n'), 'a.md')).toThrow('invalid related entry');
  });

  it('reject an interface name written out instead of referenced', () => {
    expect(() => parseHelpFile(source('a.b', '', 'Choose [[Settings]].'), 'a.md')).toThrow('[[ui:key]]');
  });
});
