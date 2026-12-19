import { useRef, useState, type DragEvent } from 'react';
import { createPortal } from 'react-dom';

import type { FolderListFieldPart, FolderListViewLook } from '../../../lib/platform/folderListViewLook';
import { listFolderListFieldParts, listFolderListFields } from '../../features/nodes/model/folderListViewEdits';
import { useTranslation } from '../../shared/localization/LocalizationProvider';

import { FolderListAddField } from './FolderListAddField';
import { FolderListFieldChip } from './FolderListFieldChip';
import { findTemplateLine, moveBlockBetweenLines, moveBlockToPoint } from './folderListTemplateDom';
import { FolderListImagePlaceholderIcon } from './FolderListViewIcons';
import { useFolderListTemplate } from './useFolderListTemplate';

type Change = (patch: Partial<FolderListViewLook>) => void;

const blockOf = (target: EventTarget) => target instanceof Element ? target.closest<HTMLElement>('[data-field]') : null;

/** Dragging blocks inside the directly editable template: text fields drop at point or line; image swaps side in list. */
function useTemplateDrag(args: { commit: () => void; look: FolderListViewLook; onChange: Change; root: () => HTMLElement | null }) {
  const dragged = useRef<HTMLElement | null>(null);
  const [mark, setMark] = useState<{ left: number; top: number; vertical: boolean } | null>(null);
  const isImage = () => dragged.current?.dataset.field === 'image';
  const sideAt = (event: DragEvent<HTMLElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    return event.clientX < box.left + box.width / 2 ? 'left' as const : 'right' as const;
  };
  const goesBetweenLines = (event: DragEvent<HTMLElement>) => args.look.layout === 'cards'
    && (isImage() || blockOf(event.target)?.dataset.field === 'image');
  return {
    handlers: {
      onDragEnd: () => { dragged.current = null; setMark(null); },
      onDragOver: (event: DragEvent<HTMLElement>) => {
        const root = args.root();
        if (!dragged.current || !root) return;
        event.preventDefault();
        const box = event.currentTarget.getBoundingClientRect();
        if (args.look.layout === 'list' && isImage()) {
          setMark({ left: sideAt(event) === 'left' ? 0 : box.width - 2, top: 0, vertical: true });
          return;
        }
        const spot = goesBetweenLines(event) ? findTemplateLine(root, event.clientY, dragged.current) : null;
        const line = spot?.line.getBoundingClientRect();
        setMark(spot && line ? { left: 0, top: (spot.after ? line.bottom : line.top) - box.top, vertical: false } : null);
      },
      onDragStart: (event: DragEvent<HTMLElement>) => {
        dragged.current = blockOf(event.target);
        if (dragged.current) event.dataTransfer.setData('text/plain', dragged.current.dataset.field ?? '');
      },
      onDrop: (event: DragEvent<HTMLElement>) => {
        const block = dragged.current;
        const root = args.root();
        if (!block || !root) return;
        event.preventDefault();
        if (args.look.layout === 'list' && isImage()) {
          args.onChange({ imageSide: sideAt(event) });
        } else {
          if (goesBetweenLines(event)) moveBlockBetweenLines(root, block, event.clientY);
          else moveBlockToPoint(root, block, event.clientX, event.clientY);
          args.commit();
        }
        dragged.current = null;
        setMark(null);
      }
    },
    mark
  };
}

function DragMark({ mark }: { mark: { left: number; top: number; vertical: boolean } | null }) {
  if (!mark) return null;
  return (
    <span
      aria-hidden="true"
      className="pointer-events-none absolute bg-[rgb(var(--role-accent-rgb))]"
      style={mark.vertical
        ? { bottom: 0, left: mark.left, top: 0, width: 2 }
        : { height: 2, left: 0, right: 0, top: mark.top }}
    />
  );
}

function HiddenImageToggle({ onShow }: { onShow: () => void }) {
  const t = useTranslation();
  return (
    <button
      className="inline-flex h-7 items-center gap-1 rounded-sm px-2 text-[12.5px] text-foreground/48 transition-colors hover:bg-[rgb(var(--role-ink-rgb)/0.06)] hover:text-foreground"
      onClick={onShow}
      type="button"
    >
      <FolderListImagePlaceholderIcon />
      <span>{t('desktop.folderList.field.image')}</span>
      <span className="text-[11px] text-foreground/40">· {t('desktop.folderList.image.hide')}</span>
    </button>
  );
}

/** Directly editable in-place template (type text and press Enter directly; drag atomic field chips anywhere). */
export function FolderListTemplateEditor({ look, onChange }: { look: FolderListViewLook; onChange: Change }) {
  const t = useTranslation();
  const isCard = look.layout === 'cards';
  const template = useFolderListTemplate(look, onChange);
  const drag = useTemplateDrag({ commit: template.commit, look, onChange, root: () => template.rootRef.current });
  const parts = listFolderListFieldParts(look.lines);
  const listImagePart = !isCard ? parts.find((part): part is FolderListFieldPart => part.field === 'image') ?? null : null;
  const inlineParts = parts.filter((part) => isCard || part.field !== 'image');

  return (
    <div
      className={`relative flex min-w-0 gap-4 rounded-md border border-dashed border-[rgb(var(--role-accent-rgb)/0.5)] px-3 py-2.5 ${
        isCard ? 'flex-col' : `items-start ${listImagePart && look.imageSide === 'left' ? 'flex-row-reverse' : ''}`
      }`}
      data-view-edit="target"
      {...drag.handlers}
    >
      <div className="min-w-0 flex-1">
        <div
          aria-label={t('desktop.folderList.view.template')}
          aria-multiline="true"
          className="min-h-[60px] whitespace-pre-wrap break-words text-[13px] leading-[28px] text-foreground outline-none"
          contentEditable
          onInput={() => template.commit()}
          onPaste={(event) => {
            event.preventDefault();
            document.execCommand('insertText', false, event.clipboardData.getData('text/plain'));
          }}
          ref={template.rootRef}
          role="textbox"
          spellCheck={false}
          suppressContentEditableWarning
          tabIndex={0}
        />
        <div className="-ml-2 mt-0.5 flex flex-wrap items-center gap-1">
          <FolderListAddField onAdd={template.insert} used={listFolderListFields(look.lines)} />
          {!look.imageShown ? <HiddenImageToggle onShow={() => template.insert('image')} /> : null}
        </div>
      </div>
      {inlineParts.map((part) => createPortal(
        <FolderListFieldChip draggable={false} key={part.field} look={look} onChange={onChange} part={part} />,
        template.getHost(part.field)
      ))}
      {listImagePart ? (
        <div
          className="flex w-28 shrink-0 cursor-grab flex-col items-center justify-center gap-1 self-stretch rounded-md border border-dashed border-[var(--role-content-line)] p-2"
          data-field="image"
          draggable
        >
          <FolderListFieldChip draggable={false} look={look} onChange={onChange} part={listImagePart} />
          <span className="text-[11px] text-foreground/48">{look.imageRatio.join(':')}</span>
        </div>
      ) : null}
      <DragMark mark={drag.mark} />
    </div>
  );
}
