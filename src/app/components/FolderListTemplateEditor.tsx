import { useRef, useState } from 'react';

import type {
  FolderListField,
  FolderListFieldPart,
  FolderListViewLine,
  FolderListViewLook,
  FolderListViewPart
} from '../../../lib/platform/folderListViewLook';
import {
  listFolderListFields,
  patchFolderListLines,
  withFolderListField,
  withMovedFolderListFieldToLine
} from '../../features/nodes/model/folderListViewEdits';
import { useTranslation } from '../../shared/localization/LocalizationProvider';

import { FolderListAddField } from './FolderListAddField';
import { FolderListFieldChip } from './FolderListFieldChip';

type Change = (patch: Partial<FolderListViewLook>) => void;

function splitLineParts(line: FolderListViewLine) {
  const left: { index: number; part: FolderListViewPart }[] = [];
  const right: { index: number; part: FolderListViewPart }[] = [];
  line.forEach((part, index) => {
    const next = line[index + 1];
    const isRight = ('field' in part && part.align === 'right')
      || ('text' in part && Boolean(next && 'field' in next && next.align === 'right'));
    (isRight ? right : left).push({ index, part });
  });
  return { left, right };
}

function InlineTextInput({ onChange, onRemove, value }: {
  onChange: (next: string) => void;
  onRemove: () => void;
  value: string;
}) {
  const t = useTranslation();
  return (
    <input
      aria-label={t('desktop.folderList.view.inlineText')}
      className="min-w-[16px] rounded px-1 text-[12.5px] leading-5 text-foreground outline-none hover:bg-foreground/[0.05] focus:bg-[var(--role-content-bg)] focus:ring-1 focus:ring-[rgb(var(--role-accent-rgb)/0.5)]"
      onBlur={() => { if (!value) onRemove(); }}
      onChange={(event) => onChange(event.target.value)}
      placeholder="…"
      size={Math.max(2, value.length + 1)}
      type="text"
      value={value}
    />
  );
}

function updateLineText(lines: FolderListViewLine[], lineIndex: number, partIndex: number, text: string) {
  return lines.map((entry, idx) => (
    idx === lineIndex ? entry.map((part, pIdx) => (pIdx === partIndex ? { text } : part)) : entry
  ));
}

function removeLineText(lines: FolderListViewLine[], lineIndex: number, partIndex: number) {
  return lines
    .map((entry, idx) => (idx === lineIndex ? entry.filter((_, pIdx) => pIdx !== partIndex) : entry))
    .filter((entry) => entry.length > 0);
}

function LineDropGap({ onDrop }: { onDrop: () => void }) {
  const [over, setOver] = useState(false);
  return (
    <div
      className={`rounded transition-all ${over ? 'h-5 border border-dashed border-[rgb(var(--role-accent-rgb))] bg-[rgb(var(--role-accent-rgb)/0.1)]' : 'h-2'}`}
      onDragLeave={() => setOver(false)}
      onDragOver={(event) => { event.preventDefault(); setOver(true); }}
      onDrop={(event) => { event.preventDefault(); setOver(false); onDrop(); }}
    />
  );
}

function EditableLine({ line, lineIndex, look, onChange, onDragEnd, onDragStart, onDropInto }: {
  line: FolderListViewLine;
  lineIndex: number;
  look: FolderListViewLook;
  onChange: Change;
  onDragEnd: () => void;
  onDragStart: (field: FolderListField) => void;
  onDropInto: (lineIndex: number, asNewLine: boolean) => void;
}) {
  const t = useTranslation();
  const [overLine, setOverLine] = useState(false);
  const isImageLine = line.some((part) => 'field' in part && part.field === 'image');
  const { left, right } = splitLineParts(line);
  const renderEntry = ({ index, part }: { index: number; part: FolderListViewPart }) => (
    'field' in part ? (
      <FolderListFieldChip key={part.field} look={look} onChange={onChange} onDragEnd={onDragEnd} onDragStart={onDragStart} part={part} />
    ) : (
      <InlineTextInput
        key={`t-${index}`}
        onChange={(next) => onChange({ lines: updateLineText(look.lines, lineIndex, index, next) })}
        onRemove={() => onChange({ lines: removeLineText(look.lines, lineIndex, index) })}
        value={part.text}
      />
    )
  );

  return (
    <>
      <div
        className={`flex min-h-8 flex-wrap items-center gap-1 rounded-md border border-dashed px-1 py-0.5 transition-colors ${
          overLine ? 'border-[rgb(var(--role-accent-rgb))] bg-[rgb(var(--role-accent-rgb)/0.08)]' : 'border-transparent'
        }`}
        onDragLeave={() => setOverLine(false)}
        onDragOver={(event) => { event.preventDefault(); setOverLine(true); }}
        onDrop={(event) => { event.preventDefault(); setOverLine(false); onDropInto(lineIndex, false); }}
      >
        {left.map(renderEntry)}
        {right.length > 0 ? <span className="min-w-2 flex-1" /> : null}
        {right.map(renderEntry)}
        {isImageLine ? null : (
          <button
            aria-label={t('desktop.folderList.view.addText')}
            className="rounded px-1 text-[12px] text-foreground/40 hover:bg-foreground/[0.06] hover:text-foreground"
            onClick={() => onChange({ lines: look.lines.map((entry, idx) => (idx === lineIndex ? [{ text: '' }, ...entry] : entry)) })}
            title={t('desktop.folderList.view.addText')}
            type="button"
          >
            T
          </button>
        )}
      </div>
      <LineDropGap onDrop={() => onDropInto(lineIndex + 1, true)} />
    </>
  );
}

/** Clean in-place template editor highlighted independently from the top edit bar. */
export function FolderListTemplateEditor({ look, onChange }: { look: FolderListViewLook; onChange: Change }) {
  const dragged = useRef<FolderListField | null>(null);
  const isCard = look.layout === 'cards';
  const imagePart = !isCard
    ? look.lines.flat().find((part): part is FolderListFieldPart => 'field' in part && part.field === 'image') ?? null
    : null;
  const visibleLines = look.lines
    .map((line, index) => ({
      index,
      line: isCard ? line : line.filter((part) => !('field' in part && part.field === 'image'))
    }))
    .filter((entry) => entry.line.length > 0);
  const onDropInto = (targetIndex: number, asNewLine: boolean) => {
    if (!dragged.current) return;
    onChange(patchFolderListLines(withMovedFolderListFieldToLine(look.lines, dragged.current, targetIndex, asNewLine)));
    dragged.current = null;
  };
  const body = (
    <div className="flex min-w-0 flex-1 flex-col">
      {visibleLines.map(({ index, line }) => (
        <EditableLine
          key={index}
          line={line}
          lineIndex={index}
          look={look}
          onChange={onChange}
          onDragEnd={() => { dragged.current = null; }}
          onDragStart={(field) => { dragged.current = field; }}
          onDropInto={onDropInto}
        />
      ))}
      <div className="-ml-1.5 mt-0.5">
        <FolderListAddField
          onAdd={(field) => onChange(patchFolderListLines(withFolderListField(look.lines, field)))}
          used={listFolderListFields(look.lines)}
        />
      </div>
    </div>
  );

  return (
    <div
      className={`flex min-w-0 gap-4 rounded-xl border-[1.5px] border-[rgb(var(--role-accent-rgb)/0.52)] bg-[rgb(var(--role-accent-rgb)/0.035)] ${
        isCard ? 'flex-col p-3' : `items-start p-3.5 ${imagePart && look.imageSide === 'left' ? 'flex-row-reverse' : ''}`
      }`}
      data-view-edit="target"
    >
      {body}
      {imagePart ? (
        <div className="flex w-28 shrink-0 flex-col items-center justify-center gap-1.5 self-stretch rounded-lg border border-dashed border-[var(--role-content-line)] bg-[var(--role-content-bg)]/70 p-2">
          <FolderListFieldChip look={look} onChange={onChange} part={imagePart} />
          <span className="text-[11px] text-foreground/50">{look.imageRatio.join(':')}</span>
        </div>
      ) : null}
    </div>
  );
}
