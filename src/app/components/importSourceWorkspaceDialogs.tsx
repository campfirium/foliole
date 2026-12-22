import { useState } from 'react';

import type { KeepImportPreviewSummary } from '../../../lib/core/import/importManagerSettings';

import { useImportSourceWorkspaceState } from './useImportSourceWorkspaceState';

export type KeepPreviewDialogState = {
  open: boolean;
  preview: KeepImportPreviewSummary | null;
  sourceId: string;
};

export type KeepDisableDialogState = {
  open: boolean;
  sourceId: string;
};

export function useKeepPreviewDialog(props: {
  handleConfirmKeepImport: ReturnType<typeof useImportSourceWorkspaceState>['handleConfirmKeepImport'];
  handleDisableKeepImport: ReturnType<typeof useImportSourceWorkspaceState>['handleDisableKeepImport'];
  handlePreviewKeepImport: ReturnType<typeof useImportSourceWorkspaceState>['handlePreviewKeepImport'];
  sources: ReturnType<typeof useImportSourceWorkspaceState>['sources'];
}) {
  const [keepPreviewDialog, setKeepPreviewDialog] = useState<KeepPreviewDialogState | null>(null);
  const [keepDisableDialog, setKeepDisableDialog] = useState<KeepDisableDialogState | null>(null);
  const previewSource = keepPreviewDialog
    ? props.sources.find((source) => source.id === keepPreviewDialog.sourceId) ?? null
    : null;
  const disableSource = keepDisableDialog
    ? props.sources.find((source) => source.id === keepDisableDialog.sourceId) ?? null
    : null;

  return {
    disableSource,
    keepDisableDialog,
    keepPreviewDialog,
    previewSource,
    handleKeepDisableOpenChange(nextOpen: boolean) {
      if (!nextOpen) {
        setKeepDisableDialog(null);
      }
    },
    async handleOpenKeepPreview(sourceId: string) {
      const preview = await props.handlePreviewKeepImport(sourceId);
      if (!preview) {
        return;
      }
      setKeepPreviewDialog({ open: true, preview, sourceId });
    },
    handleRequestKeepDisable(sourceId: string) {
      setKeepDisableDialog({ open: true, sourceId });
    },
    handleKeepPreviewOpenChange(nextOpen: boolean) {
      if (!nextOpen) {
        setKeepPreviewDialog(null);
      }
    },
    handleConfirmKeepPreview() {
      if (!keepPreviewDialog) {
        return;
      }
      props.handleConfirmKeepImport(keepPreviewDialog.sourceId);
      setKeepPreviewDialog(null);
    },
    handleConfirmKeepDisable() {
      if (!keepDisableDialog) {
        return;
      }
      props.handleDisableKeepImport(keepDisableDialog.sourceId);
      setKeepDisableDialog(null);
    }
  };
}
