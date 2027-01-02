import { useEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type MouseEvent as ReactMouseEvent, type RefObject } from 'react';

import { getNavigationTitleFontSize } from '../../features/nodes/components/navigationTypographySettings';
import { getNodeListRowSpacing, resolveNodeTreeRowVirtualSize } from '../../features/nodes/components/nodeListRowSpacingSettings';
import { createNodeListRowKeydownHandler } from '../../features/nodes/components/NodeListTreeKeyboard';
import { NodeTreeRow } from '../../features/nodes/components/NodeTreeRow';
import { useOptionalAppearanceSettings } from '../../features/settings/context/AppearanceSettingsProvider';
import { useTranslation } from '../../shared/localization/LocalizationProvider';
import { AppEmptyState, AppSpinner, VirtualListSurface, type VirtualListRenderMeta } from '../../shared/ui';

import { markExternalDocumentOpened } from './externalDocumentLastOpenedAt';
import { ExternalFileTrashMenu, useTrashExternalFile, type ExternalFileTrashMenuState } from './ExternalFileTrashMenu';
import type { ExternalLibraryDocumentItem, ExternalLibrarySelection } from './externalLibraryBrowseModel';
import { OpenedFilesContextMenu, useRemoveOpenedFiles, type OpenedFilesContextMenuState } from './OpenedFilesContextMenu';
import { isOpenedFilesFolderId } from './openedFilesRemovalModel';

export function getExternalDocumentId(document: { absolutePath: string }) {
  return document.absolutePath;
}

export function ExternalDocumentListBody(props: {
  documents: ExternalLibraryDocumentItem[];
  emptyState?: { description: string; title: string };
  isLoading: boolean;
  onOpenExternalSelection: (selection: ExternalLibrarySelection) => void;
  /** Replaces opening the document as an external file, e.g. a Feed post opens as a post. */
  onOpenDocument?: (document: ExternalLibraryDocumentItem) => void;
  scrollContainerRef: RefObject<HTMLDivElement | null>;
  selection: ExternalLibrarySelection;
  /** Folders whose files can be moved to the system trash from here. */
  trashableFolderIds?: ReadonlySet<string>;
}) {
  const t = useTranslation();
  const appearanceSettings = useOptionalAppearanceSettings();
  const rowSpacing = appearanceSettings?.nodeListRowSpacing ?? getNodeListRowSpacing();
  const onRowKeyDown = useExternalDocumentKeyboard(props.documents, props.onOpenExternalSelection, props.onOpenDocument);
  const scrollToIndex = useNewSelectionIndex(props.documents, props.selection);
  const { menus, resolveRemoval } = useExternalRowRemoval(props);

  if (props.isLoading) {
    return <ExternalDocumentListLoadingState />;
  }

  if (props.documents.length === 0) {
    return (
      <div className="flex min-h-full items-center justify-center px-3 py-6">
        <AppEmptyState
          description={props.emptyState?.description ?? t('desktop.externalLibrary.empty.description')}
          title={props.emptyState?.title ?? t('desktop.externalLibrary.empty.title')}
        />
      </div>
    );
  }

  return (
    <section aria-label={t('desktop.externalLibrary.folderContents')} className="flex flex-col" role="tree">
      <VirtualListSurface
        estimateSize={() => resolveNodeTreeRowVirtualSize(rowSpacing, 0, getNavigationTitleFontSize())}
        getItemKey={getExternalDocumentId}
        items={props.documents}
        measureItems
        renderItem={(document, meta) => renderExternalDocumentRow({
          archivedLabel: t('desktop.externalLibrary.archived'),
          document,
          meta,
          onOpenDocument: props.onOpenDocument,
          onOpenExternalSelection: props.onOpenExternalSelection,
          onRowKeyDown,
          removal: resolveRemoval(document),
          rowSpacing,
          selection: props.selection
        })}
        scrollElementRef={props.scrollContainerRef}
        scrollToIndex={scrollToIndex}
      />
      {menus}
    </section>
  );
}

/** Opened rows leave the list; rows of a folder connected here move their file to the system trash. */
function useExternalRowRemoval(props: Pick<Parameters<typeof ExternalDocumentListBody>[0],
  'documents' | 'onOpenDocument' | 'onOpenExternalSelection' | 'selection' | 'trashableFolderIds'>) {
  const [openedMenu, setOpenedMenu] = useState<OpenedFilesContextMenuState | null>(null);
  const removeOpened = useRemoveOpenedFiles();
  const [trashMenu, setTrashMenu] = useState<ExternalFileTrashMenuState | null>(null);
  const trashFile = useTrashExternalFile({
    documents: props.documents,
    onOpenDocument: (document) => openExternalDocumentSelection(document.absolutePath, [document], props.onOpenExternalSelection, props.onOpenDocument),
    onOpenExternalSelection: props.onOpenExternalSelection,
    selection: props.selection
  });
  const resolveRemoval = (document: ExternalLibraryDocumentItem): ExternalRowRemoval | undefined => {
    if (isOpenedFilesFolderId(document.folderId)) {
      return {
        onContextMenu: (event) => setOpenedMenu({ left: event.clientX, paths: [document.absolutePath], top: event.clientY }),
        onRemove: () => removeOpened([document.absolutePath])
      };
    }
    if (!props.trashableFolderIds?.has(document.folderId) || document.isPresent === false) return undefined;
    return {
      onContextMenu: (event) => setTrashMenu({ document, left: event.clientX, top: event.clientY }),
      onRemove: () => void trashFile(document)
    };
  };
  return {
    menus: (
      <>
        <OpenedFilesContextMenu menu={openedMenu} onClose={() => setOpenedMenu(null)} />
        <ExternalFileTrashMenu menu={trashMenu} onClose={() => setTrashMenu(null)} onTrash={(document) => void trashFile(document)} />
      </>
    ),
    resolveRemoval
  };
}

/** Scrolls to a newly selected document once, so a list that grows later leaves the scroll position alone. */
function useNewSelectionIndex(documents: ExternalLibraryDocumentItem[], selection: ExternalLibrarySelection) {
  const selectedPath = selection.kind === 'document' ? selection.absolutePath : null;
  const index = selectedPath ? documents.findIndex((document) => document.absolutePath === selectedPath) : -1;
  const shownPath = useRef<string | null>(null);
  const isNew = index >= 0 && shownPath.current !== selectedPath;

  useEffect(() => {
    if (index >= 0 || !selectedPath) shownPath.current = selectedPath;
  });

  return isNew ? index : null;
}

function useExternalDocumentKeyboard(
  documents: ExternalLibraryDocumentItem[],
  onOpenExternalSelection: (selection: ExternalLibrarySelection) => void,
  onOpenDocument: ((document: ExternalLibraryDocumentItem) => void) | undefined
) {
  return useMemo(
    () =>
      createNodeListRowKeydownHandler({
        collapsedNodeIds: new Set(),
        onSelect: (absolutePath) => openExternalDocumentSelection(absolutePath, documents, onOpenExternalSelection, onOpenDocument),
        onToggleCollapse: () => undefined,
        rows: documents.map((document) => ({
          depth: 0,
          hasChildren: false,
          id: document.absolutePath
        }))
      }),
    [documents, onOpenDocument, onOpenExternalSelection]
  );
}

function openExternalDocumentSelection(
  absolutePath: string,
  documents: ExternalLibraryDocumentItem[],
  onOpenExternalSelection: (selection: ExternalLibrarySelection) => void,
  onOpenDocument?: (document: ExternalLibraryDocumentItem) => void
) {
  const document = documents.find((candidate) => candidate.absolutePath === absolutePath);
  if (!document) return;
  if (onOpenDocument) {
    onOpenDocument(document);
    return;
  }
  markExternalDocumentOpened(document.absolutePath);
  onOpenExternalSelection({
    absolutePath: document.absolutePath,
    folderId: document.folderId,
    kind: 'document',
    ...(document.sourceKind ? { sourceKind: document.sourceKind } : {})
  });
}

/** What right-clicking a row and pressing Delete on it do; rows without it offer neither. */
interface ExternalRowRemoval {
  onContextMenu: (event: ReactMouseEvent<HTMLButtonElement>) => void;
  onRemove: () => void;
}

function renderExternalDocumentRow(args: {
  archivedLabel: string;
  document: ExternalLibraryDocumentItem;
  meta: VirtualListRenderMeta;
  onOpenDocument: ((document: ExternalLibraryDocumentItem) => void) | undefined;
  onOpenExternalSelection: (selection: ExternalLibrarySelection) => void;
  onRowKeyDown: (nodeId: string, event: ReactKeyboardEvent<HTMLButtonElement>) => void;
  removal: ExternalRowRemoval | undefined;
  rowSpacing: number;
  selection: ExternalLibrarySelection;
}) {
  const removal = args.removal;
  const isActive = args.selection.kind === 'document' && args.selection.absolutePath === args.document.absolutePath;
  return (
    <NodeTreeRow
      ariaPosInSet={args.meta.ariaPosInSet}
      ariaSetSize={args.meta.ariaSetSize}
      depth={0}
      hasChildren={false}
      isActive={isActive}
      isCollapsed={false}
      isSelected={isActive}
      key={args.document.absolutePath}
      label={args.document.title}
      nodeId={args.document.absolutePath}
      rowSpacing={args.rowSpacing}
      secondaryLabel={args.document.isPresent === false ? args.archivedLabel : undefined}
      showIcon={false}
      showLeafChevronPlaceholder={false}
      {...(removal ? {
        onContextMenu: (_nodeId: string, event: ReactMouseEvent<HTMLButtonElement>) => {
          event.preventDefault();
          removal.onContextMenu(event);
        }
      } : {})}
      onKeyDown={(nodeId, event) => {
        if (removal && isRemoveKey(event)) {
          event.preventDefault();
          removal.onRemove();
          return;
        }
        args.onRowKeyDown(nodeId, event);
      }}
      onSelect={() => openExternalDocumentSelection(args.document.absolutePath, [args.document], args.onOpenExternalSelection, args.onOpenDocument)}
      onToggleCollapse={() => undefined}
    />
  );
}

function isRemoveKey(event: ReactKeyboardEvent<HTMLButtonElement>) {
  if (event.repeat || event.altKey || event.ctrlKey || event.shiftKey) return false;
  // The key labelled Delete on a Mac keyboard reports Backspace.
  return event.key === 'Delete' || event.key === 'Backspace';
}

function ExternalDocumentListLoadingState() {
  return (
    <div aria-busy="true" className="flex min-h-full items-center justify-center px-3 py-6" role="status">
      <AppSpinner decorative />
    </div>
  );
}
