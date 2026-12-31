import { ChangeSet, Text } from '@codemirror/state';
import { describe, expect, it } from 'vitest';

import { createKeptTextLocatorRemapper } from '../../../../lib/core/anchors/keptTextRanges';
import { extractDocumentOutline } from '../../editor/model/documentOutline';
import { describeKeptText } from '../../editor/model/structureEditKeptText';

import { planSectionDraft, planSectionMove, planSectionText, planSectionTitle, type StructureEditPlan } from './structureEdits';
import { findSubtreeEnd, readSectionDraft, readSectionMarkdown, readStructureOutline } from './structureSections';

const outlineOf = (content: string) => readStructureOutline(content,
  extractDocumentOutline(content).map((item, index) => ({ ...item, id: `h${index}` })));
const idOf = (content: string, text: string) => outlineOf(content).sections.find(section => section.text === text)!.id;
const text = (content: string) => Text.of(content.split('\n'));

function apply(content: string, plan: StructureEditPlan | null) {
  const changes = ChangeSet.of(plan!.changes as { from: number }[], content.length);
  const next = changes.apply(text(content));
  expect(next.toString()).toBe(plan!.content);
  return { changes, content: next.toString(), next };
}

const ARTICLE = '# One\n\nIntro.\n\n## A\n\nSame end.\n\n## B\n\nBody B.\n\nSame end.\n\n# Two\n\n## C\n\nBody C.\n\n### Deep\n\nDeep text.';

describe('structure edits', () => {
  it('moves a section with its subsections and keeps every blank line where it separates', () => {
    const plan = planSectionMove(outlineOf(ARTICLE), idOf(ARTICLE, 'C'), idOf(ARTICLE, 'A'), 2);
    expect(apply(ARTICLE, plan).content)
      .toBe('# One\n\nIntro.\n\n## C\n\nBody C.\n\n### Deep\n\nDeep text.\n\n## A\n\nSame end.\n\n## B\n\nBody B.\n\nSame end.\n\n# Two');
  });

  it('moves to the end of a document that has no final line break', () => {
    const plan = planSectionMove(outlineOf(ARTICLE), idOf(ARTICLE, 'A'), null, 2);
    expect(plan!.content.endsWith('Deep text.\n\n## A\n\nSame end.')).toBe(true);
    expect(plan!.content.slice(0, plan!.selection).endsWith('## A')).toBe(true);
  });

  it('changes the level of a whole subtree in place and refuses to move a section into itself', () => {
    const outline = outlineOf(ARTICLE);
    const plan = planSectionMove(outline, idOf(ARTICLE, 'B'), idOf(ARTICLE, 'Two'), 3);
    expect(apply(ARTICLE, plan).content).toBe(ARTICLE.replace('## B', '### B'));
    expect(planSectionMove(outline, idOf(ARTICLE, 'C'), idOf(ARTICLE, 'Deep'), 2)).toBeNull();
  });

  it('refuses a move that would let an unclosed code block swallow the next heading', () => {
    const content = '## A\n\ntext\n\n## B\n\n```\ncode';
    expect(planSectionMove(outlineOf(content), idOf(content, 'B'), idOf(content, 'A'), 2)).toBeNull();
  });

  it('ignores hash lines in code and headings inside quotes', () => {
    const content = '## A\n\n```\n## no\n```\n\n> ## quoted\n\n## B';
    expect(outlineOf(content).sections.map(section => section.text)).toEqual(['A', 'B']);
  });

  it('renames only the title text and keeps the old one when it is cleared', () => {
    const content = '## Old title ##\n\nBody';
    const outline = outlineOf(content);
    expect(apply(content, planSectionTitle(outline, 'h0', ' New\n title ')).content).toBe('## New title ##\n\nBody');
    expect(planSectionTitle(outline, 'h0', '  ')).toBeNull();
  });

  it('replaces a subtree with aligned levels, or only the own text of a section', () => {
    const outline = outlineOf(ARTICLE);
    const c = idOf(ARTICLE, 'C');
    expect(apply(ARTICLE, planSectionText(outline, c, '# New C\n\nText\n\n## Sub\n', { alignLevels: true, scope: 'subtree' })).content)
      .toBe(ARTICLE.slice(0, ARTICLE.indexOf('## C')) + '## New C\n\nText\n\n### Sub');
    expect(apply(ARTICLE, planSectionText(outline, c, 'Only body', { alignLevels: true, scope: 'own' })).content)
      .toBe(ARTICLE.replace('Body C.', 'Only body'));
  });
});

function remap(before: string, after: { changes: ChangeSet; content: string }, from: number, to: number) {
  return createKeptTextLocatorRemapper(after.content, before, describeKeptText(after.changes, text(before)))(
    { from, originalText: before.slice(from, to), to });
}

describe('text that moved with its section', () => {
  it('keeps each of two identical sentences with its own section, through a level change and back', () => {
    const [first, second] = [ARTICLE.indexOf('Same end.'), ARTICLE.lastIndexOf('Same end.')];
    const moved = apply(ARTICLE, planSectionMove(outlineOf(ARTICLE), idOf(ARTICLE, 'B'), idOf(ARTICLE, 'A'), 3));
    const inB = remap(ARTICLE, moved, second, second + 9)!;
    const inA = remap(ARTICLE, moved, first, first + 9)!;
    expect(inB.from).toBe(moved.content.indexOf('Same end.'));
    expect(inA.from).toBe(moved.content.lastIndexOf('Same end.'));
    const back = { changes: moved.changes.invert(text(ARTICLE)), content: ARTICLE };
    expect(remap(moved.content, back, inB.from, inB.to)!.from).toBe(second);
    expect(remap(moved.content, back, inA.from, inA.to)!.from).toBe(first);
  });

  it('falls back to comparing the texts when the ranges do not describe them', () => {
    const result = createKeptTextLocatorRemapper('xx Same', 'Same', [{ from: 0, target: 0, to: 4 }])({ from: 0, originalText: 'Same', to: 4 });
    expect(result).toMatchObject({ from: 3, to: 7 });
  });
});

describe('text that was replaced', () => {
  const before = '## A\n\nMarked words here. Same tail.\n\nSecond.\n\n## B\n\nMarked words here.';
  const marked = 'Marked words here.';
  const replace = (body: string) => apply(before, planSectionText(outlineOf(before), 'h0', body, { alignLevels: true, scope: 'own' }));
  const at = before.indexOf(marked);

  it('keeps the words of a mark whose text is gone and finds them again on undo', () => {
    const after = replace('全新的一段文字，没有原来的句子。');
    const lost = remap(before, after, at, at + marked.length);
    expect(lost).toMatchObject({ originalText: marked });
    expect(lost.to).toBe(lost.from);
    const restore = createKeptTextLocatorRemapper(before, after.content, describeKeptText(after.changes.invert(text(before)), after.next));
    expect(restore(lost)).toEqual({ from: at, originalText: marked, to: at + marked.length });
  });

  it('follows a marked sentence that the new text puts elsewhere in the same section', () => {
    const after = replace(`Rewritten opening, much longer than before.\n\n${marked}`);
    expect(remap(before, after, at, at + marked.length).from).toBe(after.content.indexOf(marked));
    expect(after.content.indexOf(marked)).toBeLessThan(after.content.indexOf('## B'));
  });

  it('keeps a mark in place when both sides of it change, or a word inside it', () => {
    const after = replace('Start. Marked fresh words here. Same tail.\n\nSecond changed.');
    const next = remap(before, after, at, at + marked.length);
    expect(after.content.slice(next.from, next.to)).toBe('Marked fresh words here.');
  });
});

describe('reading a section for its editor', () => {
  it('hides the heading of a chapter opening and gives a section whole', () => {
    const outline = outlineOf(ARTICLE);
    expect(readSectionDraft(outline, idOf(ARTICLE, 'One'), true)).toEqual({ heading: '# One', text: 'Intro.', titlePrefix: '## ' });
    expect(readSectionDraft(outline, idOf(ARTICLE, 'C'), false)).toEqual({ heading: '', text: '## C\n\nBody C.', titlePrefix: '' });
    expect(readSectionDraft(outline, 'gone', false)).toBeNull();
  });
});

describe('giving opening text a title', () => {
  const title = (content: string, id: string) => {
    const outline = outlineOf(content);
    const draft = readSectionDraft(outline, id, true)!;
    const plan = planSectionDraft(outline, id, { ...draft, title: `${draft.titlePrefix}New` })!;
    expect(plan.content.slice(0, plan.selection).endsWith('# New')).toBe(true);
    return apply(content, plan).content;
  };

  it('makes it the first section of its chapter', () => {
    expect(title(ARTICLE, idOf(ARTICLE, 'One'))).toBe(ARTICLE.replace('Intro.', '## New\n\nIntro.'));
  });

  it('uses the level sections have, and stays below the properties at the top', () => {
    expect(title('---\na: b\n---\n\nLead.\n\n## A\n\n### B', 'lead')).toBe('---\na: b\n---\n\n### New\n\nLead.\n\n## A\n\n### B');
    expect(title('Lead.', 'lead')).toBe('## New\n\nLead.');
  });
});

describe('writing back a section whose heading is not on the first line', () => {
  const edit = (content: string, title: string, change: (text: string) => string) => {
    const outline = outlineOf(content);
    const id = idOf(content, title);
    const draft = readSectionDraft(outline, id, false)!;
    const plan = planSectionDraft(outline, id, { heading: draft.heading, text: change(draft.text), title: '' });
    return { content: apply(content, plan).content, selection: plan!.selection };
  };

  it('writes a line typed above the heading as it stands, with the caret on the heading', () => {
    const after = edit(ARTICLE, 'C', text => `Above.\n\n${text.replace('Body C.', 'New body.')}`);
    expect(after.content).toBe(ARTICLE.replace('## C\n\nBody C.', 'Above.\n\n## C\n\nNew body.'));
    expect(after.content.slice(0, after.selection).endsWith('\n## C')).toBe(true);
  });

  it.each(['## C', '#### C', '> ## C', '- ## C'])('puts the title back when only %s below it is left', line => {
    const isOwnLevel = line === '## C';
    const { content } = edit(ARTICLE, 'C', () => `Text.\n\n${line}`);
    expect(content).toContain(isOwnLevel ? '# Two\n\nText.\n\n## C' : `# Two\n\n## C\n\nText.\n\n${line}`);
  });

  it.each([1, 2, 3])('keeps one heading through repeated edits when it is indented by %i', indent => {
    const heading = `${' '.repeat(indent)}## C`;
    let content = ARTICLE.replace('## C', heading);
    for (const body of ['First edit.', 'Second edit.']) {
      content = edit(content, 'C', text => `${text.slice(0, text.indexOf('C') + 1)}\n\n${body}`).content;
      expect(content).toBe(ARTICLE.replace('## C\n\nBody C.', `${heading}\n\n${body}`));
    }
  });

  it('keeps one indented chapter heading when its opening text is edited', () => {
    const content = ARTICLE.replace('# One', '  # One');
    const outline = outlineOf(content);
    const id = idOf(content, 'One');
    const draft = readSectionDraft(outline, id, true)!;
    expect(apply(content, planSectionDraft(outline, id, { heading: draft.heading, text: 'New intro.', title: '' })).content)
      .toBe(content.replace('Intro.', 'New intro.'));
  });

  it('lines up an indented heading in pasted text instead of adding one', () => {
    expect(apply(ARTICLE, planSectionText(outlineOf(ARTICLE), idOf(ARTICLE, 'C'), '  # New C\n\nText', { alignLevels: true, scope: 'own' })).content)
      .toBe(ARTICLE.replace('## C\n\nBody C.', '  ## New C\n\nText'));
  });
});

function randomSource(seed: number) {
  let state = seed;
  return (limit: number) => { state = (state * 48271) % 2147483647; return state % limit; };
}

function randomArticle(pick: (limit: number) => number) {
  const parts = Array.from({ length: 7 }, (_, index) => {
    const body = ['', 'Same line.', `Text ${index}\n\n\nSame line.`, '```\n# code\n```', '- a\n- b\n\n$$\nx\n$$'][pick(5)]!;
    return `${'#'.repeat(1 + pick(3))} H${index}${'\n'.repeat(1 + pick(3))}${body}`;
  });
  return parts.join('\n'.repeat(1 + pick(3))) + '\n'.repeat(pick(3));
}

const words = (content: string) => content.split('\n').map(line => line.replace(/^#+ (?=H)/, '')).filter(Boolean).sort();

it.each(Array.from({ length: 150 }, (_, index) => index + 1))('random move %i loses no text and every line keeps its section', (seed) => {
  const pick = randomSource(seed * 7919);
  const before = randomArticle(pick);
  const outline = outlineOf(before);
  const headed = outline.sections.filter(section => section.marker);
  const source = headed[pick(headed.length)]!;
  const target = headed[pick(headed.length + 1)] ?? null;
  const plan = planSectionMove(outline, source.id, target?.id ?? null, 1 + pick(4));
  if (!plan) return;
  const after = apply(before, plan);
  expect(words(after.content)).toEqual(words(before));
  const next = outlineOf(after.content);
  expect(next.sections.filter(section => section.marker)).toHaveLength(headed.length);
  for (const section of headed) {
    const moved = next.sections.find(item => item.text === section.text)!;
    const body = before.slice(section.headingTo, section.coreTo);
    expect(after.content.slice(moved.headingTo, moved.coreTo)).toBe(body);
    const at = before.indexOf('Same line.', section.headingTo);
    if (at < 0 || at >= section.coreTo) continue;
    expect(remap(before, after, at, at + 10)!.from).toBe(after.content.indexOf('Same line.', moved.headingTo));
  }
  expect(after.changes.invert(text(before)).apply(after.next).toString()).toBe(before);
});

it('reads a subtree and its own text separately', () => {
  const outline = outlineOf(ARTICLE);
  const c = idOf(ARTICLE, 'C');
  expect(readSectionMarkdown(outline, c, 'own')).toBe('## C\n\nBody C.');
  expect(readSectionMarkdown(outline, c, 'subtree')).toBe('## C\n\nBody C.\n\n### Deep\n\nDeep text.');
  expect(findSubtreeEnd(outline, 0)).toBe(3);
});
