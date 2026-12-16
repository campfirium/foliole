import { useCallback, useRef, useState, type MouseEvent as ReactMouseEvent } from 'react';

import type { EditorAdapter, EditorSelection } from '../../features/editor/adapters/EditorAdapter';
import { MarkdownEditor } from '../../features/editor/components/MarkdownEditor';
import type { MarkdownEditorProps } from '../../features/editor/components/markdownEditorTypes';
import { definedProps } from '../../shared/lib/definedProps';
import { getSelectionCommandPayload, normalizeContextMenuPosition, type SelectionCommandPayload } from '../contextCommands';
import { resolveEditorRepairTableEdit, selectionFromRepairPayload } from '../hooks/editorRepairTableCommand';
import { refreshSelectionHighlight } from '../hooks/selectionHighlightRefresh';

import { WebLookupSelectionMenu } from './WebLookupSelectionMenu';

interface MenuState {
  documentText: string;
  left: number;
  payload: SelectionCommandPayload | null;
  repairSelection: EditorSelection | null;
  top: number;
}

function resolveMenuState(
  event: ReactMouseEvent<HTMLDivElement>,
  editor: EditorAdapter,
  editable: boolean
): MenuState {
  const payload = getSelectionCommandPayload('', editor);
  const clickPosition = editable ? editor.getDocumentPositionAtClientPoint?.(event.clientX, event.clientY) ?? null : null;
  const selection = !editable ? null
    : selectionFromRepairPayload(payload) ?? (clickPosition === null ? null : { from: clickPosition, to: clickPosition });
  return {
    ...normalizeContextMenuPosition(event.clientX, event.clientY),
    documentText: editor.getContent(),
    payload,
    repairSelection: selection && resolveEditorRepairTableEdit(editor, selection) ? selection : null
  };
}

/**
 * A MarkdownEditor with the editor context menu, for surfaces that are not the library Topic
 * editor (external documents, Feed posts, answers, previews). Commands that act on the current
 * Topic (format cleanup, sending the article, custom commands) are left out; table repair is
 * offered only while the text is editable.
 */
export function MarkdownEditorWithContextMenu({ menuTitle, onReady, ...props }: Omit<MarkdownEditorProps, 'onContextMenu'> & {
  menuTitle?: string | null;
}) {
  const editorRef = useRef<EditorAdapter | null>(null);
  const [menu, setMenu] = useState<MenuState | null>(null);
  const close = useCallback(() => setMenu(null), []);
  const handleReady = useCallback((adapter: EditorAdapter | null) => {
    editorRef.current = adapter;
    onReady?.(adapter);
  }, [onReady]);
  const editable = !props.readOnly;
  const handleContextMenu = (event: ReactMouseEvent<HTMLDivElement>) => {
    const editor = editorRef.current;
    if (!editor) return;
    event.preventDefault();
    setMenu(resolveMenuState(event, editor, editable));
    refreshSelectionHighlight(editor);
  };
  const repairTable = () => {
    const editor = editorRef.current;
    const edit = editable ? resolveEditorRepairTableEdit(editor, menu?.repairSelection) : null;
    if (!editor || !edit) return;
    editor.replaceRange(edit.from, edit.to, edit.content);
    close();
  };

  return (
    <>
      <MarkdownEditor {...props} onContextMenu={handleContextMenu} onReady={handleReady} />
      {menu ? (
        <WebLookupSelectionMenu
          documentText={menu.documentText}
          left={menu.left}
          onClose={close}
          onRepairTable={repairTable}
          repairTableAvailable={editable && Boolean(menu.repairSelection)}
          selectionPayload={menu.payload}
          top={menu.top}
          {...definedProps({ titleText: menuTitle })}
        />
      ) : null}
    </>
  );
}
