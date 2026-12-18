import { useRef, useState, type DragEvent } from 'react';
import { createPortal } from 'react-dom';

import type { FolderListViewLook } from '../../../lib/platform/folderListViewLook';
import { listFolderListFields } from '../../features/nodes/model/folderListViewEdits';
import { useTranslation } from '../../shared/localization/LocalizationProvider';

import { FolderListAddField } from './FolderListAddField';
import { folderListFieldLabel } from './folderListFieldLabels';
import { FolderListImagePanel } from './FolderListImagePanel';
import { findTemplateLine, moveBlockBetweenLines, moveBlockToPoint } from './folderListTemplateDom';
import { useFolderListTemplate } from './useFolderListTemplate';

type Change = (patch: Partial<FolderListViewLook>) => void;

const blockOf = (target: EventTarget) => target instanceof Element ? target.closest<HTMLElement>('[data-field]') : null;

/** Dragging blocks: fields go anywhere in the text, the image between lines in cards and to either side in a list. */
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
        if (dragged.current) event.dataTransfer.setData('text/plain', '');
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

/** The view's lines as editable text with field blocks in it, in the place and shape of one entry. */
export function FolderListTemplateEditor({ look, onChange }: { look: FolderListViewLook; onChange: Change }) {
  const t = useTranslation();
  const template = useFolderListTemplate(look, onChange, {
    field: (field) => folderListFieldLabel(field, t),
    remove: (field) => t('desktop.folderList.field.remove', { label: folderListFieldLabel(field, t) })
  });
  const drag = useTemplateDrag({ commit: template.commit, look, onChange, root: () => template.rootRef.current });
  const inImage = (target: EventTarget) => blockOf(target)?.dataset.field === 'image';
  const panel = <FolderListImagePanel look={look} onChange={onChange} />;
  return (
    <div className="relative flex min-w-0 gap-4" data-view-edit="target" {...drag.handlers}>
      {look.layout === 'list' ? (
        <div className={`w-[248px] shrink-0 ${look.imageSide === 'left' ? '' : 'order-1'}`} data-field="image" draggable>{panel}</div>
      ) : createPortal(panel, template.imageBlock)}
      <div className="min-w-0 flex-1">
        <div
          aria-label={t('desktop.folderList.view.template')}
          aria-multiline="true"
          className="min-h-[60px] whitespace-pre-wrap break-words text-[15px] leading-[30px] text-foreground outline-none"
          contentEditable
          onClick={(event) => {
            const remove = (event.target as Element).closest<HTMLElement>('[data-remove]');
            if (!remove) return;
            blockOf(remove)?.remove();
            template.commit();
          }}
          onInput={(event) => { if (!inImage(event.target)) template.commit(); }}
          onPaste={(event) => {
            if (inImage(event.target)) return;
            event.preventDefault();
            document.execCommand('insertText', false, event.clipboardData.getData('text/plain'));
          }}
          ref={template.rootRef}
          role="textbox"
          spellCheck={false}
          suppressContentEditableWarning
          tabIndex={0}
        />
        <div className="-ml-2"><FolderListAddField onAdd={template.insert} used={listFolderListFields(look.lines)} /></div>
      </div>
      {drag.mark ? (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute bg-[rgb(var(--role-accent-rgb))]"
          style={drag.mark.vertical
            ? { bottom: 0, left: drag.mark.left, top: 0, width: 2 }
            : { height: 2, left: 0, right: 0, top: drag.mark.top }}
        />
      ) : null}
    </div>
  );
}
