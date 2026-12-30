import { expect, it } from 'vitest';

import { extractDocumentOutline } from '../../editor/model/documentOutline';

import { buildStructureBoard, numberStructure } from './structureBoard';
import { readStructureOutline } from './structureSections';

function describeBoard(content: string) {
  const outline = readStructureOutline(content, extractDocumentOutline(content).map(item => ({ ...item, id: item.text })));
  const lanes = buildStructureBoard(outline);
  return { lanes: lanes.map(lane => ({ blocks: lane.blocks.map(block => [block.section.id, ...block.subs.map(sub => sub.id)]),
    chapter: lane.chapter?.id ?? null, intros: lane.intros.map(intro => intro.id) })), numbers: Object.fromEntries(numberStructure(lanes)) };
}

it('groups by the levels an article uses, below its own title', () => {
  const board = describeBoard('# Book\n\n## Ch1\n\nOpening\n\n### S1\n\n#### Sub\n\n### S2\n\n## Ch2\n\n### S3');
  expect(board.lanes).toEqual([
    { blocks: [['S1', 'Sub'], ['S2']], chapter: 'Ch1', intros: ['Ch1'] },
    { blocks: [['S3']], chapter: 'Ch2', intros: [] }
  ]);
  expect(board.numbers).toEqual({ Ch1: '1', Ch2: '2', S1: '1.1', S2: '1.2', S3: '2.1', Sub: '1.1.1' });
});

it('shows an article with one heading level as plain sections, and one without headings as a single piece', () => {
  expect(describeBoard('Opening\n\n## A\n\n## B')).toEqual({
    lanes: [{ blocks: [['A'], ['B']], chapter: null, intros: ['lead'] }], numbers: { A: '1', B: '2', lead: '0' } });
  expect(describeBoard('Only text').lanes).toEqual([{ blocks: [], chapter: null, intros: ['lead'] }]);
  expect(describeBoard('').lanes).toEqual([]);
});
