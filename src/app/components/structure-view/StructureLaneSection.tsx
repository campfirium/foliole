import { ChevronDown } from 'lucide-react';

import type { StructureBlock, StructureLane } from '../../../features/structure-view/model/structureBoard';
import { readSectionBody, type StructureOutline, type StructureSection } from '../../../features/structure-view/model/structureSections';
import { useTranslation } from '../../../shared/localization/LocalizationProvider';
import { AppIconButton } from '../../../shared/ui';

import { StructureCard, type StructureCardProps } from './StructureCard';
import { toggleStructureFold } from './structureViewStore';

export interface StructureLaneSectionProps {
  columns: number;
  currentId: string | null;
  isFolded: boolean;
  lane: StructureLane;
  lines: number;
  numbers: ReadonlyMap<string, string>;
  onOpen: (id: string) => void;
  outline: StructureOutline;
}

function renderCard(props: StructureLaneSectionProps, section: StructureSection, kind: StructureCardProps['kind']) {
  const number = props.numbers.get(section.id) ?? '';
  return (
    <StructureCard
      body={readSectionBody(props.outline, section)}
      id={section.id}
      isCurrent={section.id === props.currentId}
      key={section.id}
      kind={kind}
      lines={props.lines}
      number={section.rank === 'chapter' ? `${number}.0` : number}
      onOpen={props.onOpen}
      title={section.text}
    />
  );
}

function renderBlock(props: StructureLaneSectionProps, block: StructureBlock) {
  const card = renderCard(props, block.section, 'section');
  if (!block.subs.length) return card;
  const span = Math.min(props.columns, block.subs.length + 1);
  return (
    <div
      className="structure-group"
      key={block.section.id}
      style={{ gridColumn: `1 / span ${span}`, gridTemplateColumns: `repeat(${span}, minmax(0, 1fr))` }}
    >
      {card}
      {block.subs.map(sub => renderCard(props, sub, 'sub'))}
    </div>
  );
}

function StructureChapterHead({ chapter, isCurrent, isFolded, number, onOpen }: {
  chapter: StructureSection; isCurrent: boolean; isFolded: boolean; number: string; onOpen: (id: string) => void;
}) {
  const t = useTranslation();
  const label = t(isFolded ? 'desktop.structureView.expand' : 'desktop.structureView.collapse');
  return (
    <div className="structure-chapter" data-current={isCurrent || undefined} data-number={number} data-structure-drag="chapter" data-structure-id={chapter.id}>
      <AppIconButton
        aria-expanded={!isFolded}
        className="structure-fold size-6"
        icon={<ChevronDown className="size-3.5" />}
        label={label}
        onClick={() => toggleStructureFold(chapter.id)}
        title={label}
      />
      <h2 onClick={() => onOpen(chapter.id)}>{chapter.text}</h2>
    </div>
  );
}

function holdsCurrent(props: StructureLaneSectionProps) {
  const { chapter } = props.lane;
  if (!props.currentId || !chapter) return false;
  if (chapter.id === props.currentId) return true;
  return props.isFolded && props.lane.blocks.some(block => [block.section, ...block.subs].some(section => section.id === props.currentId));
}

export function StructureLaneSection(props: StructureLaneSectionProps) {
  const { blocks, chapter, intros } = props.lane;
  return (
    <section className="structure-lane">
      {chapter ? (
        <StructureChapterHead
          chapter={chapter}
          isCurrent={holdsCurrent(props)}
          isFolded={props.isFolded}
          number={props.numbers.get(chapter.id) ?? ''}
          onOpen={props.onOpen}
        />
      ) : null}
      {props.isFolded || (!blocks.length && !intros.length) ? null : (
        <div className="structure-grid" style={{ gridTemplateColumns: `repeat(${props.columns}, minmax(0, 1fr))` }}>
          {intros.map(intro => renderCard(props, intro, 'intro'))}
          {blocks.map(block => renderBlock(props, block))}
        </div>
      )}
    </section>
  );
}
