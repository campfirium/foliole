import { type WebContents } from 'electron';

import type { WorkspaceRefreshScope } from '../../lib/core/database/workspaceSnapshotRefresh.js';
import { NATIVE_COMMANDS } from '../../lib/platform/nativeCommands.js';
import { resetImportData } from '../database/importMaintenance.js';
import {
  dismissNodeTextAlternative,
  loadNodeTextAlternativePreview,
  promoteNodeTextAlternative
} from '../database/nodeTextAlternatives.js';
import { searchCurrentPdfDocument } from '../database/pdfDocumentSearch.js';
import { loadSplitTopicPreview } from '../database/splitTopicPreview.js';
import { beginWorkspaceSearch, loadWorkspaceSearchBatch, releaseWorkspaceSearch } from '../database/workspaceSearchSnapshot.js';
import { handleFeedCommand } from '../feed/feedCommands.js';
import { reimportCurrentTopicSource } from '../import/currentSourceReimport.js';
import {
  acceptPendingIncomingUpdate,
  dismissPendingIncomingUpdate,
  importPendingIncomingUpdateAsNewTopic
} from '../import/incomingUpdateActions.js';
import { notifyManagedInboxUpdated } from '../import/managedInboxEvents.js';
import { loadNodeSourceUpdatePreview } from '../import/nodeSourceUpdatePreview.js';
import { mergeReadwiseTopicHighlights } from '../import/readwiseTopicMerge.js';
import { restoreRemovedSource } from '../import/removedSourceRestore.js';

import { asString } from './commandParsers.js';
import { handleDailyFlowCommand } from './dailyFlowCommands.js';
import { handleDiveCommand } from './diveCommands.js';
import { toNativeImportOverview } from './importOverviewPayload.js';
import { toNativeNodeSourceDetails } from './nodeSourceDetailsPayload.js';
import { toNativePdfImportsInventory } from './pdfImportsInventoryPayload.js';
import { toNativeReadwiseBooksInventory } from './readwiseBooksInventoryPayload.js';
import { loadRemovedSourceDocument, loadRemovedSources, refreshRemovedSourceCaches } from './removedSourcesPayload.js';
import { handleStorageAttachmentCommand } from './storageAttachmentCommands.js';
import { handleSqliteMaintenanceCommand } from './storageCommandSupport.js';
import { handleContentEditingSession } from './storageContentEditingSession.js';
import { handleEditorHoldCommand } from './storageEditorHoldCommands.js';
import { handleLocalFileStorageCommand } from './storageLocalFileCommands.js';
import { handleNodeMutationCommand } from './storageNodeMutationCommands.js';
import { handleStoragePdfImageExcerptCommand } from './storagePdfImageExcerptCommand.js';
import { handleReadingAndReviewCommand, handleWorkspaceReadCommand } from './storageReadCommands.js';
import { handleSettingsStorageCommand } from './storageSettingsCommands.js';
import { handleSyncMutationCommand } from './storageSyncCommands.js';
import { notifyWorkspaceContentChanged } from './workspaceContentChangedEvents.js';

/** These writes change one Node, or a source Node and the highlights under it; the refresh reads that subtree. */
function nodeSubtreeScope(nodeId: string): WorkspaceRefreshScope {
  return { kind: 'nodes', nodeIds: [nodeId], structure: true };
}

export async function handleStorageCommand(
  command: string,
  args: Record<string, unknown>,
  window: Parameters<typeof handleStorageAttachmentCommand>[2] = null,
  owner?: WebContents
): Promise<unknown> {
  const diveResult = handleDiveCommand(command, args) ?? handleFeedCommand(command, args, owner);
  if (diveResult !== undefined) return diveResult;
  if (command === NATIVE_COMMANDS.setNodeContentEditingSession) return handleContentEditingSession(args);
  if (command === NATIVE_COMMANDS.retainNodeEditorBase ||
      command === NATIVE_COMMANDS.releaseNodeEditorBase) {
    return handleEditorHoldCommand(command, args);
  }
  const dailyFlowResult = await handleDailyFlowCommand(command, args, window);
  if (dailyFlowResult !== undefined) return dailyFlowResult;
  const syncMutationResult = handleSyncMutationCommand(command, args);
  if (syncMutationResult !== undefined) {
    return syncMutationResult;
  }
  if (command === NATIVE_COMMANDS.createPdfImageExcerpt) {
    return handleStoragePdfImageExcerptCommand(command, args, window);
  }
  const nodeMutationResult = await handleNodeMutationCommand(command, args, window);
  if (nodeMutationResult !== undefined) {
    return nodeMutationResult;
  }
  const sqliteMaintenanceResult = handleSqliteMaintenanceCommand(command, args, owner);
  if (sqliteMaintenanceResult !== undefined) {
    return sqliteMaintenanceResult;
  }
  const workspaceReadResult = handleWorkspaceReadCommand(command, args);
  if (workspaceReadResult !== undefined) {
    return workspaceReadResult;
  }
  const attachmentResult = handleStorageAttachmentCommand(command, args, window);
  if (attachmentResult !== undefined) {
    return attachmentResult;
  }
  const storageReadResult = await handleStorageReadCommand(command, args);
  if (storageReadResult !== undefined) {
    return storageReadResult;
  }
  const localFileResult = await handleLocalFileStorageCommand(command, args);
  if (localFileResult !== undefined) {
    return localFileResult;
  }
  const importMutationResult = await handleImportMutationCommand(command, args, window);
  if (importMutationResult !== undefined) {
    return importMutationResult;
  }
  const settingsResult = await handleSettingsStorageCommand(command, args, window);
  if (settingsResult !== undefined) {
    return settingsResult;
  }
  const readingAndReviewResult = handleReadingAndReviewCommand(command, args, window);
  if (readingAndReviewResult !== undefined) {
    return readingAndReviewResult;
  }
  return undefined;
}

async function handleStorageReadCommand(command: string, args: Record<string, unknown>) {
  if (command === NATIVE_COMMANDS.loadSplitTopicPreview) {
    return loadSplitTopicPreview(asString(args.sourceNodeId, 'sourceNodeId'));
  }
  if (command === NATIVE_COMMANDS.searchWorkspace) {
    return beginWorkspaceSearch(asString(args.query, 'query'));
  }
  if (command === NATIVE_COMMANDS.loadWorkspaceSearchBatch) {
    return loadWorkspaceSearchBatch(
      asString(args.snapshotId, 'snapshotId'), Number(args.offset),
      args.spelling === undefined || args.spelling === null ? null : asString(args.spelling, 'spelling')
    );
  }
  if (command === NATIVE_COMMANDS.releaseWorkspaceSearch) {
    releaseWorkspaceSearch(asString(args.snapshotId, 'snapshotId'));
    return null;
  }
  if (command === NATIVE_COMMANDS.searchPdfDocument) {
    const result = searchCurrentPdfDocument(asString(args.node_id, 'node_id'), asString(args.query, 'query'));
    return {
      matches: result.matches.map((match) => ({
        fragments: match.fragments,
        id: match.id,
        match_start: match.matchStart,
        page: match.page
      })),
      status: result.status
    };
  }
  if (command === NATIVE_COMMANDS.loadImportOverview) {
    return toNativeImportOverview();
  }
  if (command === NATIVE_COMMANDS.loadRemovedSources) {
    return loadRemovedSources();
  }
  if (command === NATIVE_COMMANDS.loadRemovedSourceDocument) {
    return loadRemovedSourceDocument(asString(args.rule_id, 'rule_id'), asString(args.source_path, 'source_path'));
  }
  if (command === NATIVE_COMMANDS.refreshRemovedSourceCaches) {
    await refreshRemovedSourceCaches();
    return null;
  }
  if (command === NATIVE_COMMANDS.loadPdfImportsInventory) {
    return toNativePdfImportsInventory();
  }
  if (command === NATIVE_COMMANDS.loadReadwiseBooksInventory) {
    return toNativeReadwiseBooksInventory();
  }
  if (command === NATIVE_COMMANDS.loadNodeSourceDetails) {
    return toNativeNodeSourceDetails(asString(args.node_id, 'node_id'));
  }
  if (command === NATIVE_COMMANDS.loadNodeSourceUpdatePreview) {
    return loadNodeSourceUpdatePreview(asString(args.node_id, 'node_id'));
  }
  if (command === NATIVE_COMMANDS.loadNodeTextAlternativePreview) {
    return loadNodeTextAlternativePreview(asString(args.node_id, 'node_id'),
      typeof args.alternative_id === 'string' ? args.alternative_id : undefined);
  }
  return undefined;
}

async function handleImportMutationCommand(
  command: string,
  args: Record<string, unknown>,
  window: Parameters<typeof handleStorageAttachmentCommand>[2]
) {
  if (command === NATIVE_COMMANDS.mergeReadwiseTopicHighlights) {
    const result = await mergeReadwiseTopicHighlights(asString(args.node_id, 'node_id'), window);
    if (result.status === 'merged') {
      notifyWorkspaceContentChanged(null, { workspaceScope: nodeSubtreeScope(result.node_id) });
    }
    return result;
  }
  if (command === NATIVE_COMMANDS.acceptIncomingUpdate) {
    return handleAcceptIncomingUpdate(args, window);
  }
  const alternativeResult = await handleTextAlternativeMutation(command, args, window);
  if (alternativeResult !== undefined) return alternativeResult;
  if (command === NATIVE_COMMANDS.dismissIncomingUpdate) {
    const result = dismissPendingIncomingUpdate(asString(args.incoming_update_id, 'incoming_update_id'));
    notifyManagedInboxUpdated(result.incoming_update_id);
    return result;
  }
  if (command === NATIVE_COMMANDS.importIncomingUpdateAsNew) {
    const result = importPendingIncomingUpdateAsNewTopic(asString(args.incoming_update_id, 'incoming_update_id'));
    if (result.status === 'imported_as_new' && result.node_id) {
      notifyWorkspaceContentChanged(window, { workspaceScope: nodeSubtreeScope(result.node_id) });
    }
    notifyManagedInboxUpdated(result.incoming_update_id);
    return result;
  }
  if (command === NATIVE_COMMANDS.resetImportData) {
    const result = resetImportData();
    if (result.deletedNodeCount > 0) {
      notifyWorkspaceContentChanged();
    }
    return result;
  }
  if (command === NATIVE_COMMANDS.restoreRemovedSource) {
    const result = await restoreRemovedSource(asString(args.rule_id, 'rule_id'), asString(args.source_path, 'source_path'));
    if (result.status === 'restored' && result.node_id) {
      notifyWorkspaceContentChanged(null, { workspaceScope: nodeSubtreeScope(result.node_id) });
    }
    return result;
  }
  if (command === NATIVE_COMMANDS.devReimportCurrentTopicSource) {
    const result = await reimportCurrentTopicSource(asString(args.node_id, 'node_id'));
    if (result.status === 'reimported' && result.node_id) {
      notifyWorkspaceContentChanged(null, { refreshingWindow: window ?? null, workspaceScope: nodeSubtreeScope(result.node_id) });
    }
    return result;
  }
  return undefined;
}

function handleAcceptIncomingUpdate(
  args: Record<string, unknown>,
  window: Parameters<typeof handleStorageAttachmentCommand>[2]
) {
  const result = acceptPendingIncomingUpdate({
    content: asString(args.content, 'content'),
    id: asString(args.incoming_update_id, 'incoming_update_id')
  });
  if (result.status === 'accepted' && result.node_id) {
    notifyWorkspaceContentChanged(window, { workspaceScope: nodeSubtreeScope(result.node_id) });
  }
  notifyManagedInboxUpdated(result.incoming_update_id);
  return result;
}

async function handleTextAlternativeMutation(
  command: string,
  args: Record<string, unknown>,
  window: Parameters<typeof handleStorageAttachmentCommand>[2]
) {
  if (command === NATIVE_COMMANDS.promoteNodeTextAlternative) {
    const result = await promoteNodeTextAlternative(asString(args.node_id, 'node_id'), asString(args.alternative_id, 'alternative_id'));
    if (result.status === 'promoted') notifyWorkspaceContentChanged(null, { workspaceScope: nodeSubtreeScope(result.node_id) });
    return result;
  }
  if (command === NATIVE_COMMANDS.dismissNodeTextAlternative) {
    const result = await dismissNodeTextAlternative(asString(args.node_id, 'node_id'), asString(args.alternative_id, 'alternative_id'));
    if (result.status === 'dismissed') notifyWorkspaceContentChanged(window, { workspaceScope: nodeSubtreeScope(result.node_id) });
    return result;
  }
  return undefined;
}
