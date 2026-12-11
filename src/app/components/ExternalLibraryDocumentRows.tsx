import { useEffect, useMemo, useRef, type KeyboardEvent as ReactKeyboardEvent, type RefObject } from 'react';

import { getNavigationTitleFontSize } from '../../features/nodes/components/navigationTypographySettings';
import { getNodeListRowSpacing, resolveNodeTreeRowVirtualSize } from '../../features/nodes/components/nodeListRowSpacingSettings';
import { createNodeListRowKeydownHandler } from '../../features/nodes/components/NodeListTreeKeyboard';
import { NodeTreeRow } from '../../features/nodes/components/NodeTreeRow';
import { useOptionalAppearanceSettings } from '../../features/settings/context/AppearanceSettingsProvider';
import { useTranslation } from '../../shared/localization/LocalizationProvider';
import { AppEmptyState, AppSpinner, VirtualListSurface, type VirtualListRenderMeta } from '../../shared/ui';

import { markExternalDocumentOpened } from './externalDocumentLastOpenedAt';
import type { ExternalLibraryDocumentItem, ExternalLibrarySelection } from './externalLibraryBrowseModel';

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
}) {
  const t = useTranslation();
  const appearanceSettings = useOptionalAppearanceSettings();
  const rowSpacing = appearanceSettings?.nodeListRowSpacing ?? getNodeListRowSpacing();
  const onRowKeyDown = useExternalDocumentKeyboard(props.documents, props.onOpenExternalSelection, props.onOpenDocument);
  const scrollToIndex = useNewSelectionIndex(props.documents, props.selection);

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
          rowSpacing,
          selection: props.selection
        })}
        scrollElementRef={props.scrollContainerRef}
        scrollToIndex={scrollToIndex}
      />
    </section>
  );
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

function renderExternalDocumentRow(args: {
  archivedLabel: string;
  document: ExternalLibraryDocumentItem;
  meta: VirtualListRenderMeta;
  onOpenDocument: ((document: ExternalLibraryDocumentItem) => void) | undefined;
  onOpenExternalSelection: (selection: ExternalLibrarySelection) => void;
  onRowKeyDown: (nodeId: string, event: ReactKeyboardEvent<HTMLButtonElement>) => void;
  rowSpacing: number;
  selection: ExternalLibrarySelection;
}) {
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
      onKeyDown={args.onRowKeyDown}
      onSelect={() => openExternalDocumentSelection(args.document.absolutePath, [args.document], args.onOpenExternalSelection, args.onOpenDocument)}
      onToggleCollapse={() => undefined}
    />
  );
}

function ExternalDocumentListLoadingState() {
  return (
    <div aria-busy="true" className="flex min-h-full items-center justify-center px-3 py-6" role="status">
      <AppSpinner decorative />
    </div>
  );
}
