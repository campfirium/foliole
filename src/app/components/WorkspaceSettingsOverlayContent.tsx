import { SettingsPanel } from '../../features/settings/components/SettingsPanel';
import type { SettingsCategoryId } from '../../features/settings/model/settingsPanelOptions';
import { useTranslation } from '../../shared/localization/LocalizationProvider';
import { loadExternalSourceSettingsFolders } from '../../shared/platform/externalSourceSettingsRepository';
import { loadRuntimeLibraryPathSettings } from '../../shared/platform/libraryPathsRuntimeRepository';
import { requestAppConfirmation } from '../../shared/ui';
import { SyncItemNavigationContext } from '../../shared/ui/SyncItemNavigationContext';
import { openWorkspaceNodeWithPreparedDocument } from '../../store/workspaceNodePreparation';
import { useWorkspaceStore } from '../../store/workspaceStore';

import { useKeepPreviewDialog } from './importSourceWorkspaceDialogs';
import { loadImportSourceWorkspaceSettings } from './importSourceWorkspaceSettings';
import { KeepImportPreviewDialog } from './KeepImportPreviewDialog';
import { settingsDesktopAdapters } from './settingsDesktopAdapters';
import { SettingsImportManagementContent } from './SettingsImportManagementContent';
import { SettingsReadwiseReaderContent } from './SettingsReadwiseReaderContent';
import { useImportSourceWorkspaceState } from './useImportSourceWorkspaceState';

interface WorkspaceSettingsOverlayContentProps {
  onClose: () => void;
  onRunSupportCommand?: ((commandId: string) => void) | undefined;
  requestedCategory: SettingsCategoryId | null;
  requestedRowId: string | null;
}

type ImportSettingsState = ReturnType<typeof useImportSourceWorkspaceState>;
type KeepPreviewState = ReturnType<typeof useKeepPreviewDialog>;

export async function prewarmWorkspaceSettingsOverlayContent() {
  await Promise.allSettled([
    loadImportSourceWorkspaceSettings(),
    loadRuntimeLibraryPathSettings(),
    loadExternalSourceSettingsFolders()
  ]);
}

export function WorkspaceSettingsOverlayContent({
  onClose,
  onRunSupportCommand,
  requestedCategory,
  requestedRowId
}: WorkspaceSettingsOverlayContentProps) {
  const importSettings = useImportSourceWorkspaceState();
  const keepPreview = useKeepPreviewDialog({
    handleConfirmKeepImport: importSettings.handleConfirmKeepImport,
    handleDisableKeepImport: importSettings.handleDisableKeepImport,
    handlePreviewKeepImport: importSettings.handlePreviewKeepImport,
    readwiseSources: importSettings.readwiseSources,
    sources: importSettings.sources
  });

  return (
    <>
      <SyncItemNavigationContext.Provider value={nodeId => { onClose(); void openSyncItem(nodeId); }}>
      <SettingsPanel
        desktopAdapters={settingsDesktopAdapters}
        importCategoryContent={<ImportCategoryContent importSettings={importSettings} keepPreview={keepPreview} onClose={onClose} />}
        onClose={onClose}
        onRunSupportCommand={onRunSupportCommand}
        readwiseReaderCategoryContent={<ReadwiseReaderCategoryContent importSettings={importSettings} />}
        requestedCategory={requestedCategory}
        requestedRowId={requestedRowId}
      />
      </SyncItemNavigationContext.Provider>
      {keepPreview.keepPreviewDialog ? (
        <KeepImportPreviewDialog
          onConfirm={keepPreview.handleConfirmKeepPreview}
          onOpenChange={keepPreview.handleKeepPreviewOpenChange}
          open={keepPreview.keepPreviewDialog.open}
          preview={keepPreview.keepPreviewDialog.preview}
          sourceLabel={keepPreview.previewSource?.primaryPath || 'Watch folder'}
        />
      ) : null}
    </>
  );
}

async function openSyncItem(nodeId: string) {
  const prepared = await openWorkspaceNodeWithPreparedDocument(nodeId, { forceLoad: true, keepWarm: true });
  if (!prepared && useWorkspaceStore.getState().activeNodeId !== nodeId) useWorkspaceStore.getState().openNode(nodeId);
}

function ImportCategoryContent(props: {
  importSettings: ImportSettingsState;
  keepPreview: KeepPreviewState;
  onClose: () => void;
}) {
  const { importSettings, keepPreview } = props;
  const t = useTranslation();
  async function handleChangeAction(sourceId: string, value: string) {
    if (value !== 'delete') {
      importSettings.handleChangeAction(sourceId, value);
      return;
    }
    const confirmed = await requestAppConfirmation({
      confirmLabel: t('desktop.feedback.watchTrash.confirm'),
      description: [t('desktop.feedback.watchTrash.description')],
      title: t('desktop.feedback.watchTrash.title')
    });
    if (confirmed) {
      importSettings.handleChangeAction(sourceId, value);
    }
  }
  return (
    <SettingsImportManagementContent
      onChange={importSettings.handleChangeSource}
      onChangeAction={(sourceId, value) => {
        void handleChangeAction(sourceId, value);
      }}
      onChangeTitleStrategy={importSettings.handleChangeTitleStrategy}
      onChooseHighlightFolder={(sourceId) =>
        void importSettings.handleChooseFolder(sourceId, 'highlightPath')
      }
      onChoosePrimaryFolder={(sourceId) =>
        void importSettings.handleChooseFolder(sourceId, 'primaryPath')
      }
      onCloseSettings={props.onClose}
      onCopySource={importSettings.handleCopySource}
      onDeleteSource={importSettings.handleDeleteSource}
      onDisableKeepImport={(sourceId) =>
        importSettings.handleDisableKeepImport(sourceId, 'sources')
      }
      onPreviewKeepImport={(sourceId) =>
        void keepPreview.handleOpenKeepPreview(sourceId, 'sources')
      }
      sources={importSettings.sources}
      titleStrategy={importSettings.titleStrategy}
    />
  );
}

function ReadwiseReaderCategoryContent(props: { importSettings: ImportSettingsState }) {
  const { importSettings } = props;
  return (
    <SettingsReadwiseReaderContent
      config={importSettings.readwiseReaderConfig}
      policy={importSettings.readwiseAutoImportPolicy}
      onChangePolicy={importSettings.handleChangeReadwiseAutoImportPolicy}
      onCommitApiPolicy={importSettings.handleCommitReadwiseApiPolicy}
      onChangeSourceMode={importSettings.handleChangeReadwiseSourceMode}
      onSave={importSettings.handleSaveReadwiseReaderSetup}
      onCancelSync={importSettings.cancelReadwiseReaderImport}
      onPreviewSync={importSettings.previewReadwiseReaderImport}
      onPreviewCleanup={importSettings.previewReadwiseImportCleanup}
      onRunCleanup={importSettings.runReadwiseImportCleanup}
      onRunSync={importSettings.runReadwiseReaderImport}
      readwiseRootPath={importSettings.readwiseRootPath}
      readwiseSourceMode={importSettings.readwiseSourceMode}
      readwiseApiMigrationCompleted={importSettings.readwiseApiMigrationCompleted}
      readwiseSourceModeConflict={importSettings.readwiseSourceModeConflict}
      readwiseSources={importSettings.readwiseSources}
    />
  );
}
