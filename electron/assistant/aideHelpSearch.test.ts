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
    ['next chapter not appearing sequential', 'Sequential reading'],
    ['remove highlight keep excerpt', 'Highlights and excerpts'],
    ['backup attachments restore', 'Backup and restore'],
    ['feed subscription refresh app closed', 'Feed subscriptions'],
    ['ignored topic resume reading', 'Dismiss and Relearn'],
    ['exam target date', 'Deep Dive (experimental)'],
    ['folder dive virtual difference', 'Folders'],
    ['incremental reading daily routine', 'Learning with Foliole day by day'],
    ['ten priority levels enough large library', 'Priority'],
    ['best format import math papers', 'Import files'],
    ['pdf missing after restore another computer', 'Backup and restore'],
    ['cloze whole formula', 'Formula cloze'],
    ['lock text read only accidental edit', 'Immersive reading'],
    ['new idea while reviewing card', 'What folders, topics, and items can do']
  ])('answers "%s" with %s first', (query, title) => {
    expect(titles(query)[0]).toBe(title);
  });
});

describe('Aide help rule search', () => {
  it.each([
    ['queue clear continue', 'rule.queue'],
    ['priority P0 P1', 'rule.priority'],
    ['reading later read interval', 'rule.reading-interval'],
    ['learning day start midnight', 'rule.learning-day'],
    ['new card not in today flow', 'rule.new-item'],
    ['again grade item not coming back', 'rule.item-grading'],
    ['desired retention change existing due dates', 'rule.item-grading'],
    ['edit card reset progress', 'rule.item-grading'],
    ['suspend card stop reviewing', 'rule.item-stop'],
    ['dismissed book cards still appear', 'rule.item-stop'],
    ['postpone from original due date', 'rule.postpone'],
    ['relearn reset progress', 'rule.relearn'],
    ['import word docx supported formats', 'rule.import-files'],
    ['import folder keeps subfolders', 'rule.import-folders'],
    ['import same file again duplicate', 'rule.import-duplicates'],
    ['title is not the file name', 'rule.import-title'],
    ['typed url quick capture page', 'rule.import-web'],
    ['delete original epub after import', 'rule.import-originals'],
    ['long text split size limit', 'rule.import-split'],
    ['imported file went to inbox', 'rule.import-target'],
    ['cloze inside a card', 'rule.kinds'],
    ['highlight cloze item', 'rule.kinds'],
    ['priority of excerpt inherits from book', 'rule.excerpt'],
    ['several boxes on a picture one card or three', 'rule.cloze-count'],
    ['fixed a typo card not updated', 'rule.edit-source'],
    ['drag cloze mark changes answer', 'rule.edit-source'],
    ['split topic lost highlights', 'rule.split'],
    ['finished a book but keep cards', 'rule.removal-choices'],
    ['delete article what happens to cards', 'rule.trash-scope'],
    ['restore cards with article', 'rule.trash-restore'],
    ['trash emptied automatically', 'rule.trash-scope'],
    ['delete forever review statistics', 'rule.permanent-delete'],
    ['edited on one device deleted on another', 'rule.delete-devices'],
    ['does the phone sync in the background', 'rule.sync-timing'],
    ['which version wins after both devices changed', 'rule.sync-conflict'],
    ['do preferences sync to the phone', 'rule.sync-settings'],
    ['are manual backups deleted', 'rule.backup-kept'],
    ['older phone backup', 'rule.backup-phone'],
    ['are feeds backed up', 'rule.backup-contents'],
    ['merge keeps reading progress', 'rule.merge-scope'],
    ['priority after move to another folder', 'rule.move-inherit'],
    ['does a dive include cards', 'rule.dive-members'],
    ['add a card to a virtual', 'rule.virtual-members'],
    ['rename breaks links', 'rule.link-rename'],
    ['file changed on disk no accept update', 'rule.source-updates'],
    ['rename file in watched folder', 'rule.watched-files'],
    ['edited highlight in Reader', 'rule.readwise-sync'],
    ['edited by another program', 'rule.live-files'],
    ['only 20 articles after subscribing', 'rule.feed-kept'],
    ['only WebDAV reading schedule not synced', 'rule.sync-webdav']
  ])('gives the rule behind "%s" as well as the guide', (query, id) => {
    const found = searchAideHelp(AIDE_HELP_ENTRIES, query);
    expect(found.kind === 'matches' && found.matches.map((match) => match.id)).toContain(id);
  });
});

describe('Aide help search results', () => {
  it('gives both the interval rule and what each reading choice means', () => {
    expect(titles('Read vs Later interval').slice(0, 2))
      .toEqual(['How long until a topic returns', 'Reading schedule (Soon, Later, Read, Dismiss)']);
  });

  it('gives one entry by its id, and names related entries without their text', () => {
    const found = searchAideHelp(AIDE_HELP_ENTRIES, ' rule.queue ');
    expect(found.kind === 'matches' && found.matches).toHaveLength(1);
    expect(found).toMatchObject({ matches: [{ id: 'rule.queue', kind: 'rule' }] });
    expect(found.kind === 'matches' && found.matches[0]?.related).toContainEqual({ id: 'rule.soon', title: 'What Soon does' });
  });

  it('returns at most three entries', () => {
    expect(titles('import pdf highlight sync phone').length).toBeLessThanOrEqual(3);
  });

  it('finds an entry by the name the person sees and repeats that name in the text', () => {
    const found = searchAideHelp(AIDE_HELP_ENTRIES, '“从头再来”是什么', LABELS);
    expect(found.kind === 'matches' && found.matches.map(({ title }) => title)).toContain('Dismiss and Relearn');
    expect(JSON.stringify(found)).toContain('“从头再来”');
  });

  it('gives only titles for something the guide does not cover', () => {
    for (const query of ['password lock library', 'export items Anki', 'export cards by priority Anki', 'pomodoro timer enable', 'real-time collaboration shared topic editing']) {
      expect(searchAideHelp(AIDE_HELP_ENTRIES, query).kind, query).toBe('titles');
    }
    const unknown = searchAideHelp(AIDE_HELP_ENTRIES, 'handwriting stylus');
    expect(unknown.kind === 'titles' && Object.keys(unknown.titles)).toHaveLength(16);
  });

  it('says where a feature is available and when it may still change', () => {
    const found = searchAideHelp(AIDE_HELP_ENTRIES, 'folder views table');
    expect(found.kind === 'matches' && found.matches[0]).toMatchObject({
      availability: 'Computer only; preview, may still change', title: 'Folder views'
    });
  });
});
