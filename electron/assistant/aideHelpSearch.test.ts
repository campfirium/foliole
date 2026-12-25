// @vitest-environment node

import { describe, expect, it } from 'vitest';

import { searchAideHelp, type AideHelpEntry } from './aideHelpSearch.js';
import { AIDE_HELP_ENTRIES } from './generated/aideHelpEntries.js';

const LABELS = {
  'ui:desktop.nodeList.menu.relearn': { current: '从头再来', english: 'Relearn' },
  'ui:settings.editor.clozeGuard.title': { current: '挖空保护', english: 'Cloze guard' }
};

function titles(query: string, entries: readonly AideHelpEntry[] = AIDE_HELP_ENTRIES) {
  const found = searchAideHelp(entries, query, LABELS);
  return found.kind === 'matches' ? found.matches.map(({ title }) => title) : [];
}

describe('Aide help search', () => {
  it.each([
    ['same item appears again immediately', 'Grading items'],
    ['Read vs Later interval', 'Reading schedule (Soon, Later, Read, Dismiss)'],
    ['next chapter not appearing sequential', 'Sequential reading'],
    ['remove highlight keep excerpt', 'Highlights and excerpts'],
    ['backup attachments restore', 'Backup and restore'],
    ['feed subscription refresh app closed', 'Feed subscriptions'],
    ['ignored topic resume reading', 'Dismiss and Relearn'],
    ['exam target date', 'Deep Dive (experimental)'],
    ['folder dive virtual difference', 'Folders']
  ])('answers "%s" with %s first', (query, title) => {
    expect(titles(query)[0]).toBe(title);
  });

  it('returns at most three entries', () => {
    expect(titles('import pdf highlight sync phone').length).toBeLessThanOrEqual(3);
  });

  it('finds an entry by the name the person sees and repeats that name in the text', () => {
    const found = searchAideHelp(AIDE_HELP_ENTRIES, '“从头再来”是什么', LABELS);
    expect(found).toMatchObject({ kind: 'matches', matches: [{ title: 'Dismiss and Relearn' }] });
    expect(JSON.stringify(found)).toContain('“从头再来”');
  });

  it('gives only titles for something the guide does not cover', () => {
    for (const query of ['password lock library', 'export items Anki', 'pomodoro timer enable', 'real-time collaboration shared topic editing']) {
      expect(searchAideHelp(AIDE_HELP_ENTRIES, query).kind, query).toBe('titles');
    }
    const unknown = searchAideHelp(AIDE_HELP_ENTRIES, 'handwriting stylus');
    expect(unknown.kind === 'titles' && Object.keys(unknown.titles)).toHaveLength(8);
  });

  it('says where a feature is available and when it may still change', () => {
    const found = searchAideHelp(AIDE_HELP_ENTRIES, 'folder views table');
    expect(found.kind === 'matches' && found.matches[0]).toMatchObject({
      availability: 'Computer only; preview, may still change', title: 'Folder views'
    });
  });
});
