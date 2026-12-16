import { useCallback, useRef, useState, type MouseEvent as ReactMouseEvent } from 'react';

import type { EditorAdapter, EditorSelection } from '../../features/editor/adapters/EditorAdapter';
import { MarkdownEditor } from '../../features/editor/components/MarkdownEditor';
import type { MarkdownEditorProps } from '../../features/editor/components/markdownEditorTypes';
import { requestFormatCleanup } from '../../features/editor/model/formatCleanupRequests';
import { definedProps } from '../../shared/lib/definedProps';
import { useTranslation, type Translate } from '../../shared/localization/LocalizationProvider';
import { sendTopicToEdge } from '../../shared/platform/runtime/edgeReading';
import { showAppRuntimeNotice } from '../../shared/ui/AppRuntimeNotice';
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

function sendEditorArticle(editor: EditorAdapter | null, title: string | null | undefined, t: Translate) {
  const markdown = editor?.getContent();
  if (!markdown) return;
  void sendTopicToEdge({ contentsLabel: t('desktop.command.edgeContents'), markdown, title: title || 'Untitled' })
    .catch(() => showAppRuntimeNotice(t('desktop.command.sendToEdgeFailed')));
}

/**
 * A MarkdownEditor with the editor context menu, for surfaces that are not the library Topic
 * editor (external documents, Feed posts, answers, previews). An article surface can send its
 * own text; format cleanup and table repair are offered only while the text is editable.
 */
export function MarkdownEditorWithContextMenu({ article = false, menuTitle, onReady, ...props }: Omit<MarkdownEditorProps, 'onContextMenu'> & {
  /** The text is a whole article that can be sent to the reading app. */
  article?: boolean;
  menuTitle?: string | null;
}) {
  const t = useTranslation();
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
  const sendArticle = () => sendEditorArticle(editorRef.current, menuTitle, t);
  const configureFormatCleanup = () => {
    close();
    requestFormatCleanup('configure', editorRef.current);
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
          {...definedProps({
            onConfigureFormatCleanup: editable ? configureFormatCleanup : undefined,
            onSendArticle: article && menu.documentText.trim() ? sendArticle : undefined,
            titleText: menuTitle
          })}
        />
      ) : null}
    </>
  );
}
