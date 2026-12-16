import { useEffect, useMemo } from 'react';

import type { EditorAdapter } from '../../features/editor/adapters/EditorAdapter';
import { useTranslation } from '../../shared/localization/LocalizationProvider';
import type { ExternalDocumentImportResult } from '../../shared/platform/externalDocumentImportRepository';
import type { ExternalDocumentPreview } from '../../shared/platform/externalDocumentPreviewRepository';
import type {
  ExternalLibraryBrowseEntry,
  ExternalLibraryFolder
} from '../../shared/platform/externalLibraryBrowseRepository';
import { AppButton, AppEmptyState, AppLoadingState } from '../../shared/ui';

import { useOpenImportedExternalDocument } from './externalDocumentImportState';
import { markExternalDocumentOpened } from './externalDocumentLastOpenedAt';
import { buildExternalFolderBrowseProjection, ExternalFolderListSurface } from './ExternalFolderListSurface';
import type { ExternalLibrarySelection } from './externalLibraryBrowseModel';
import {
  resolveExternalSurfaceDescription,
  resolveExternalSurfaceTitle
} from './externalLibraryDocumentSurfaceSupport';
import { ExternalLibraryPreviewSurface } from './ExternalLibraryPreviewSurface';
import type { ExternalDocumentPreviewLoadState } from './externalSearchPreviewState';
import { useRemoveOpenedFiles } from './OpenedFilesContextMenu';
import { isOpenedFilesFolderId } from './openedFilesRemovalModel';
import { useOpenedLocalFileEditing, type OpenedLocalFileSaveStatus } from './useOpenedLocalFileEditing';

interface ExternalLibraryDocumentSurfaceProps {
  canGoBack: boolean;
  canGoForward: boolean;
  documentMaxWidth: number;
  editorAppearanceKey: string;
  entriesByFolderId: Record<string, ExternalLibraryBrowseEntry[] | undefined>;
  folders: ExternalLibraryFolder[];
  onPreviewEditorReady: (adapter: EditorAdapter | null) => void;
  onOpenImportedNode: (result: ExternalDocumentImportResult) => void;
  onOpenImportedNodeId?: (nodeId: string) => void;
  onOpenSelection: (selection: ExternalLibrarySelection) => void;
  onGoBack: () => void;
  onGoForward: () => void;
  previewState: ExternalDocumentPreviewLoadState;
  selection: ExternalLibrarySelection;
}

function useExternalFolderBrowseState(props: Pick<ExternalLibraryDocumentSurfaceProps, 'entriesByFolderId' | 'folders' | 'selection'>) {
  return useMemo(() => buildExternalFolderBrowseProjection(props), [
    props.entriesByFolderId,
    props.folders,
    props.selection
  ]);
}

function ExternalEmptySurface(args: {
  selectedFolder: ExternalLibraryFolder | null;
  selection: Exclude<ExternalLibrarySelection, { kind: 'document' }>;
}) {
  const t = useTranslation();
  return (
    <section aria-label={t('desktop.externalLibrary.documentArea')} className="workspace-region-main-document flex min-h-0 flex-1 items-center justify-center px-6">
      <AppEmptyState
        description={resolveExternalSurfaceDescription(args.selection, args.selectedFolder, null, t)}
        title={resolveExternalSurfaceTitle(args.selection, args.selectedFolder, t)}
      />
    </section>
  );
}

function ExternalDocumentLoadingSurface() {
  const t = useTranslation();
  return (
    <section aria-label={t('desktop.externalLibrary.documentArea')} className="workspace-region-main-document flex min-h-0 flex-1 items-center justify-center px-6">
      <AppLoadingState />
    </section>
  );
}

function ExternalDocumentErrorSurface(args: {
  onRetry: () => void;
  selection: Extract<ExternalLibrarySelection, { kind: 'document' }>;
}) {
  const t = useTranslation();
  const remove = useRemoveOpenedFiles();
  const isOpened = isOpenedFilesFolderId(args.selection.folderId);
  const { absolutePath } = args.selection;
  return (
    <section aria-label={t('desktop.externalLibrary.documentArea')} className="workspace-region-main-document flex min-h-0 flex-1 items-center justify-center px-6">
      <AppEmptyState
        action={
          <div className="flex flex-col items-center gap-4">
            <p className="max-w-full break-all text-xs text-foreground/55">{absolutePath}</p>
            <div className="flex gap-2">
              <AppButton onClick={args.onRetry} size="sm">
                {t('desktop.externalLibrary.retry')}
              </AppButton>
              {isOpened ? (
                <AppButton onClick={() => remove([absolutePath])} size="sm">
                  {t('desktop.externalLibrary.menu.removeFromList')}
                </AppButton>
              ) : null}
            </div>
          </div>
        }
        description={t('desktop.externalLibrary.fileUnavailable.description')}
        title={t('desktop.externalLibrary.fileUnavailable.title')}
      />
    </section>
  );
}

function renderExternalPreviewSurface(args: {
  canImport: boolean;
  isImporting: boolean;
  onHandleImport: () => void;
  onOpenImportedNodeId: (nodeId: string) => void;
  onPreviewEditorReady: (adapter: EditorAdapter | null) => void;
  localFileEditing: {
    content: string;
    flushSave: (force?: boolean) => Promise<boolean>;
    handleChange: (content: string) => void;
    isEditable: boolean;
    reloadFromDisk: () => Promise<void>;
    status: OpenedLocalFileSaveStatus;
  };
  preview: ExternalDocumentPreview;
  props: ExternalLibraryDocumentSurfaceProps;
}) {
  return (
    <ExternalLibraryPreviewSurface
      canGoBack={args.props.canGoBack}
      canGoForward={args.props.canGoForward}
      canImport={args.canImport}
      documentMaxWidth={args.props.documentMaxWidth}
      editorAppearanceKey={args.props.editorAppearanceKey}
      isImporting={args.isImporting}
      onGoBack={args.props.onGoBack}
      onGoForward={args.props.onGoForward}
      onHandleImport={args.onHandleImport}
      onOpenImportedNodeId={args.onOpenImportedNodeId}
      onOpenSelection={args.props.onOpenSelection}
      onPreviewEditorReady={args.onPreviewEditorReady}
      localFileEditing={args.localFileEditing}
      preview={args.preview}
    />
  );
}

export function ExternalLibraryDocumentSurface(props: ExternalLibraryDocumentSurfaceProps) {
  const { error, isLoading, preview, retry } = props.previewState;
  const { handleImport, isImporting } = useOpenImportedExternalDocument(preview, props.onOpenImportedNode);
  const localFileEditing = useOpenedLocalFileEditing({
    onImportedNodeId: props.onOpenImportedNodeId ?? (() => undefined),
    preview
  });
  const {
    activeFolderId,
    documentNodes,
    documentNodesById,
    documentSourceKindByPath,
    selectedFolder
  } = useExternalFolderBrowseState(props);

  useEffect(() => {
    if (props.selection.kind === 'document') {
      markExternalDocumentOpened(props.selection.absolutePath);
    }
  }, [props.selection]);

  if ((props.selection.kind === 'folder' || props.selection.kind === 'directory') && activeFolderId) {
    return (
      <ExternalFolderListSurface
        activeFolderId={activeFolderId}
        canGoBack={props.canGoBack}
        canGoForward={props.canGoForward}
        documentNodes={documentNodes}
        documentNodesById={documentNodesById}
        documentSourceKindByPath={documentSourceKindByPath}
        onGoBack={props.onGoBack}
        onGoForward={props.onGoForward}
        onOpenSelection={props.onOpenSelection}
        selectedFolder={selectedFolder}
        selection={props.selection}
      />
    );
  }

  if (props.selection.kind !== 'document') {
    return <ExternalEmptySurface selectedFolder={selectedFolder} selection={props.selection} />;
  }

  if (isLoading) {
    return <ExternalDocumentLoadingSurface />;
  }

  if (error) {
    return <ExternalDocumentErrorSurface onRetry={retry} selection={props.selection} />;
  }

  if (!preview) {
    return <ExternalDocumentLoadingSurface />;
  }

  return renderExternalPreviewSurface({
    canImport: !selectedFolder?.isSample,
    isImporting: localFileEditing.isEditable ? localFileEditing.isImporting : isImporting,
    onHandleImport: () => void (localFileEditing.isEditable ? localFileEditing.importAsTopic() : handleImport()),
    onOpenImportedNodeId: props.onOpenImportedNodeId ?? (() => undefined),
    onPreviewEditorReady: props.onPreviewEditorReady,
    preview,
    props,
    localFileEditing
  });
}
