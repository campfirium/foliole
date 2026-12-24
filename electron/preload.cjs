/* global __filename, process */

const { contextBridge, ipcRenderer } = require('electron');

const preloadPath = typeof __filename === 'string' ? __filename : null;

const IPC_ATTACHMENT_RESOURCE_AVAILABLE_EVENT_CHANNEL = 'foliole:attachment-resource-available';
const IPC_DATABASE_BACKUPS_CHANGED_EVENT_CHANNEL = 'foliole:database-backups-changed';
const IPC_EXTERNAL_FOLDER_SCANS_CHANGED_EVENT_CHANNEL = 'foliole:external-folder-scans-changed';
const IPC_CLOUD_FETCHING_DEPLOY_PROGRESS = 'foliole:cloud-fetching-deploy-progress';
const IPC_RUNTIME_STATE_CHANGED_EVENT_CHANNEL = 'foliole:runtime-state-changed';
const IPC_INVOKE_CHANNEL = 'foliole:invoke';
const IPC_DIAGNOSTIC_LOG_CHANNEL = 'foliole:diagnostics:log-event';
const IPC_DESKTOP_UPDATE_STATE_EVENT_CHANNEL = 'foliole:desktop-update-state';
const IPC_GLOBAL_CAPTURE_NAVIGATE_CHANNEL = 'foliole:global-capture-navigate';
const IPC_NODE_LINK_OPENED_CHANNEL = 'foliole:node-link-opened';
const IPC_NODE_LINK_LISTENING_CHANNEL = 'foliole:node-link-listening';
const IPC_WEB_PAGE_REPAIR_REQUESTED_CHANNEL = 'foliole:web-page-repair-requested';
const IPC_WEB_PAGE_REPAIR_LISTENING_CHANNEL = 'foliole:web-page-repair-listening';
const IPC_MANAGED_INBOX_UPDATED_EVENT_CHANNEL = 'foliole:managed-inbox-updated';
const IPC_MENU_EVENT_CHANNEL = 'foliole:native-menu-command';
const IPC_READWISE_BOOK_EPUB_PROGRESS_EVENT_CHANNEL = 'foliole:readwise-book-epub-progress';
const IPC_READWISE_READER_IMPORT_PROGRESS_EVENT_CHANNEL = 'foliole:readwise-reader-import-progress';
const IPC_SEARCH_INDEX_REBUILD_STATUS_EVENT_CHANNEL = 'foliole:search-index-rebuild-status';
const IPC_SEARCH_ALIASES_CHANGED_EVENT_CHANNEL = 'foliole:search-aliases-changed';
const IPC_SYSTEM_COLOR_MODE_CHANGED_EVENT_CHANNEL = 'foliole:system-color-mode-changed';
const IPC_WORKSPACE_CONTENT_CHANGED_EVENT_CHANNEL = 'foliole:workspace-content-changed';
const IPC_WORKSPACE_SYNC_APPLIED_EVENT_CHANNEL = 'foliole:workspace-sync-applied';
const IPC_WINDOW_RESIZED_EVENT_CHANNEL = 'foliole:window-resized';
const IPC_WINDOW_BLUR_EVENT_CHANNEL = 'foliole:window-blur';
const IPC_HOTKEY_RECORDER_ACTIVE_CHANNEL = 'foliole:hotkey-recorder-active';
const IPC_NATIVE_KEYBOARD_INPUT_EVENT_CHANNEL = 'foliole:native-keyboard-input';
const IPC_SYNC_GROUP_JOIN_REQUESTS_CHANGED_CHANNEL = 'foliole:sync-group-join-requests-changed';
const IPC_SYNC_GROUP_OVERVIEW_CHANGED_CHANNEL = 'foliole:sync-group-overview-changed';
const IPC_SYNC_GROUP_DISCOVERY_CHANGED_CHANNEL = 'foliole:sync-group-discovery-changed';
const IPC_EXTERNAL_DOCUMENT_FILE_OPENED_CHANNEL = 'foliole:external-document-file-opened';
const IPC_ASSISTANT_TURN_EVENT_CHANNEL = 'foliole:assistant-turn-event';

const SUBSCRIBABLE_CHANNELS = new Set([
  IPC_MANAGED_INBOX_UPDATED_EVENT_CHANNEL, IPC_GLOBAL_CAPTURE_NAVIGATE_CHANNEL, IPC_NODE_LINK_OPENED_CHANNEL, IPC_WEB_PAGE_REPAIR_REQUESTED_CHANNEL, IPC_MENU_EVENT_CHANNEL, IPC_READWISE_BOOK_EPUB_PROGRESS_EVENT_CHANNEL, IPC_READWISE_READER_IMPORT_PROGRESS_EVENT_CHANNEL,
  IPC_SEARCH_INDEX_REBUILD_STATUS_EVENT_CHANNEL, IPC_SEARCH_ALIASES_CHANGED_EVENT_CHANNEL, IPC_WORKSPACE_CONTENT_CHANGED_EVENT_CHANNEL, IPC_WORKSPACE_SYNC_APPLIED_EVENT_CHANNEL, IPC_WINDOW_RESIZED_EVENT_CHANNEL, IPC_NATIVE_KEYBOARD_INPUT_EVENT_CHANNEL,
  IPC_SYNC_GROUP_JOIN_REQUESTS_CHANGED_CHANNEL, IPC_SYNC_GROUP_OVERVIEW_CHANGED_CHANNEL, IPC_SYNC_GROUP_DISCOVERY_CHANGED_CHANNEL, IPC_EXTERNAL_DOCUMENT_FILE_OPENED_CHANNEL, IPC_ASSISTANT_TURN_EVENT_CHANNEL,
  IPC_DESKTOP_UPDATE_STATE_EVENT_CHANNEL, IPC_SYSTEM_COLOR_MODE_CHANGED_EVENT_CHANNEL, IPC_DATABASE_BACKUPS_CHANGED_EVENT_CHANNEL,
  IPC_ATTACHMENT_RESOURCE_AVAILABLE_EVENT_CHANNEL, IPC_WINDOW_BLUR_EVENT_CHANNEL,
  IPC_EXTERNAL_FOLDER_SCANS_CHANGED_EVENT_CHANNEL, IPC_RUNTIME_STATE_CHANGED_EVENT_CHANNEL, IPC_CLOUD_FETCHING_DEPLOY_PROGRESS
]);

const desktopDebugProbeEnabled = process.env.FOLIOLE_ENABLE_DESKTOP_DEBUG_PROBE === '1'
  || Boolean(process.env.ELECTRON_RENDERER_URL);
const allowParallelInstance = process.env.FOLIOLE_ALLOW_PARALLEL_INSTANCE === '1';
const workdir = process.env.FOLIOLE_WORKDIR;
const workspaceDebugBridgeEnabled = allowParallelInstance && (
  process.env.FOLIOLE_ENABLE_WORKSPACE_DEBUG_BRIDGE === '1'
  || Boolean(workdir && workdir !== process.cwd?.())
);
const stateRoot = process.env.FOLIOLE_ELECTRON_TEST_STATE_ROOT;
const workspaceDebugSeedPersistenceEnabled = workspaceDebugBridgeEnabled
  && Boolean(stateRoot?.trim() && workdir === stateRoot);
const guidedSampleLocale = process.env.FOLIOLE_GUIDED_SAMPLE_LOCALE?.trim();
const guidedSampleLocaleOverride = guidedSampleLocale === 'en-US' || guidedSampleLocale === 'zh-CN'
  ? guidedSampleLocale
  : null;
const systemLanguage = process.env.FOLIOLE_SYSTEM_LANGUAGE?.trim() || null;

const APPROVAL_DETAIL_FIELDS = new Set([
  'answer', 'content', 'description', 'materials', 'parent', 'previous', 'question', 'title',
  'contentSelector', 'linksSelector', 'removeSelector', 'subscription', 'titleSelector'
]);

// Only the fields the confirmation card shows cross into the page.
function normalizeAssistantWriteApproval(approval) {
  if (typeof approval?.id !== 'string' || !approval.id || !Array.isArray(approval.changes)) return undefined;
  const changes = [];
  for (const change of approval.changes) {
    if (typeof change?.tool !== 'string') return undefined;
    const details = Array.isArray(change.details) ? change.details
      .filter((detail) => APPROVAL_DETAIL_FIELDS.has(detail?.field) && typeof detail.value === 'string')
      .map((detail) => ({ field: detail.field, value: detail.value })) : [];
    changes.push({ details, ...(typeof change.target === 'string' ? { target: change.target } : {}), tool: change.tool });
  }
  return { changes, id: approval.id };
}

function normalizeReadwiseBookEpubProgressPayload(payload) {
  if (
    typeof payload?.detail !== 'string' ||
    typeof payload?.nodeId !== 'string' ||
    typeof payload?.phase !== 'string' ||
    typeof payload?.progress !== 'number' ||
    !Number.isFinite(payload.progress)
  ) {
    return null;
  }
  return {
    detail: payload.detail,
    nodeId: payload.nodeId,
    operationId: typeof payload.operationId === 'string' ? payload.operationId : undefined,
    phase: payload.phase,
    progress: Math.min(1, Math.max(0, payload.progress))
  };
}

function sanitizeWorkspaceScope(payload) {
  if (typeof payload?.libraryScope !== 'string' || !payload.libraryScope) return {};
  const scope = payload.workspaceScope;
  if (scope?.kind === 'full') return { libraryScope: payload.libraryScope, workspaceScope: { kind: 'full' } };
  if (scope?.kind !== 'nodes' || !Array.isArray(scope.nodeIds)) return {};
  const next = { kind: 'nodes', nodeIds: scope.nodeIds.filter(value => typeof value === 'string') };
  for (const key of ['reviewNodeIds', 'readingNodeIds', 'openStateNodeIds']) {
    if (Array.isArray(scope[key])) next[key] = scope[key].filter(value => typeof value === 'string');
  }
  for (const key of ['activeNode', 'structure']) if (scope[key] === true) next[key] = true;
  return { libraryScope: payload.libraryScope, workspaceScope: next };
}

function sanitizeBacklinkSourceChange(change, scope) {
  if (scope?.kind !== 'nodes' || typeof change?.nodeId !== 'string' || !scope.nodeIds.includes(change.nodeId) ||
      typeof change.titleChanged !== 'boolean' || typeof change.outgoingLinksChanged !== 'boolean') return null;
  return { nodeId: change.nodeId, titleChanged: change.titleChanged, outgoingLinksChanged: change.outgoingLinksChanged };
}

function sanitizeCloudFetchingDeployProgress(payload) {
  const stage = payload?.stage;
  if (['authorizing', 'checking-account', 'deploying', 'verifying', 'deleting', 'collecting'].includes(stage)) return { stage };
  const promptId = payload?.promptId;
  if (typeof promptId !== 'string') return null;
  if (stage === 'needs-account' && Array.isArray(payload.accounts)) {
    const accounts = payload.accounts.filter((account) => typeof account?.id === 'string' && typeof account?.name === 'string')
      .map(({ id, name }) => ({ id, name }));
    return { stage, promptId, accounts };
  }
  if (stage === 'needs-subdomain') {
    const issue = ['subdomain-conflict', 'workers-terms', 'invalid-subdomain'].includes(payload.issue) ? payload.issue : undefined;
    const previous = typeof payload.previous === 'string' ? payload.previous : undefined;
    return { stage, promptId, ...(issue ? { issue } : {}), ...(previous === undefined ? {} : { previous }) };
  }
  return null;
}

function subscribe(channel, handler) {
  if (!SUBSCRIBABLE_CHANNELS.has(channel)) return () => undefined;

  const listener = (_event, payload) => {
    if (channel === IPC_MANAGED_INBOX_UPDATED_EVENT_CHANNEL) {
      handler({
        importId: typeof payload?.importId === 'string' ? payload.importId : '',
        nodeMutationPatch: payload?.nodeMutationPatch ?? null
      });
      return;
    }
    if (channel === IPC_GLOBAL_CAPTURE_NAVIGATE_CHANNEL || channel === IPC_NODE_LINK_OPENED_CHANNEL) {
      handler({
        nodeId: typeof payload?.nodeId === 'string' ? payload.nodeId : ''
      });
      return;
    }
    if (channel === IPC_WEB_PAGE_REPAIR_REQUESTED_CHANNEL) {
      if (typeof payload?.url === 'string') handler({ url: payload.url });
      return;
    }
    if (channel === IPC_MENU_EVENT_CHANNEL) {
      handler(payload?.commandId ?? '');
      return;
    }
    if (channel === IPC_NATIVE_KEYBOARD_INPUT_EVENT_CHANNEL) {
      handler({
        altKey: Boolean(payload?.altKey),
        code: payload?.code ?? '',
        controlKey: Boolean(payload?.controlKey),
        key: payload?.key ?? '',
        metaKey: Boolean(payload?.metaKey),
        shiftKey: Boolean(payload?.shiftKey),
        type: payload?.type ?? ''
      });
      return;
    }
    if (channel === IPC_EXTERNAL_DOCUMENT_FILE_OPENED_CHANNEL) {
      handler({
        absolutePath: typeof payload?.absolutePath === 'string' ? payload.absolutePath : '',
        folderId: typeof payload?.folderId === 'string' ? payload.folderId : '',
        sourceKind: payload?.sourceKind === 'local_file' || payload?.sourceKind === 'external_document'
          ? payload.sourceKind
          : undefined
      });
      return;
    }
    if (channel === IPC_ASSISTANT_TURN_EVENT_CHANNEL) {
      const kind = payload?.kind;
      if (kind !== 'started' && kind !== 'delta' && kind !== 'completed' && kind !== 'failed'
        && kind !== 'approval_requested' && kind !== 'approval_cancelled') return;
      const approval = kind === 'approval_requested' ? normalizeAssistantWriteApproval(payload?.approval) : undefined;
      if (kind === 'approval_requested' && !approval) return;
      const approvalId = kind === 'approval_cancelled' && typeof payload?.approvalId === 'string'
        ? payload.approvalId : undefined;
      if (kind === 'approval_cancelled' && !approvalId) return;
      handler({
        ...(approval ? { approval } : {}),
        ...(approvalId ? { approvalId } : {}),
        clientTurnId: typeof payload?.clientTurnId === 'string' ? payload.clientTurnId : '', kind,
        failure: payload?.failure?.category ? { category: payload.failure.category } : undefined,
        provider: payload?.provider === 'openai-compatible' ? 'openai-compatible' : 'codex-app-server',
        text: typeof payload?.text === 'string' ? payload.text : undefined,
        progress: Array.isArray(payload?.progress) ? payload.progress.filter((item) => typeof item === 'string') : undefined,
        providerThreadId: typeof payload?.providerThreadId === 'string' ? payload.providerThreadId : undefined,
        turnId: typeof payload?.turnId === 'string' ? payload.turnId : undefined
      });
      return;
    }
    if (channel === IPC_READWISE_BOOK_EPUB_PROGRESS_EVENT_CHANNEL) {
      const progressPayload = normalizeReadwiseBookEpubProgressPayload(payload);
      if (progressPayload) handler(progressPayload);
      return;
    }
    if (channel === IPC_READWISE_READER_IMPORT_PROGRESS_EVENT_CHANNEL) {
      const processedCount = typeof payload?.processedCount === 'number' ? payload.processedCount : NaN;
      const totalCount = typeof payload?.totalCount === 'number' ? payload.totalCount : NaN;
      const status = payload?.status ?? '';
      if (
        !Number.isFinite(processedCount) ||
        !Number.isFinite(totalCount) ||
        processedCount < 0 ||
        totalCount < 0 ||
        (processedCount > totalCount && !(payload?.phase === 'indexing' && totalCount === 0)) ||
        (status !== 'cancelled' && status !== 'running' && status !== 'completed' && status !== 'failed')
      ) {
        return;
      }
      handler({
        currentSourcePath: typeof payload?.currentSourcePath === 'string' ? payload.currentSourcePath : null,
        highlightProcessedCount: typeof payload?.highlightProcessedCount === 'number' ? payload.highlightProcessedCount : undefined,
        highlightTotalCount: typeof payload?.highlightTotalCount === 'number' ? payload.highlightTotalCount : undefined,
        importWriteElapsedMs: typeof payload?.importWriteElapsedMs === 'number' ? payload.importWriteElapsedMs : undefined,
        indexFailedCount: typeof payload?.indexFailedCount === 'number' ? payload.indexFailedCount : undefined,
        indexElapsedMs: typeof payload?.indexElapsedMs === 'number' ? payload.indexElapsedMs : undefined,
        indexPendingCount: typeof payload?.indexPendingCount === 'number' ? payload.indexPendingCount : undefined,
        indexProcessedCount: typeof payload?.indexProcessedCount === 'number' ? payload.indexProcessedCount : undefined,
        indexTotalCount: typeof payload?.indexTotalCount === 'number' ? payload.indexTotalCount : undefined,
        phase: typeof payload?.phase === 'string' ? payload.phase : undefined,
        processedCount,
        sourceProcessedCount: typeof payload?.sourceProcessedCount === 'number' ? payload.sourceProcessedCount : undefined,
        sourceTotalCount: typeof payload?.sourceTotalCount === 'number' ? payload.sourceTotalCount : undefined,
        status,
        totalCount
      });
      return;
    }
    if (channel === IPC_WORKSPACE_SYNC_APPLIED_EVENT_CHANNEL) {
      handler({
        appliedNodeIds: Array.isArray(payload?.appliedNodeIds) ? payload.appliedNodeIds.filter((value) => typeof value === 'string') : [],
        appliedObjectIds: Array.isArray(payload?.appliedObjectIds) ? payload.appliedObjectIds.filter((value) => typeof value === 'string') : [],
        appliedReviewOpIds: Array.isArray(payload?.appliedReviewOpIds) ? payload.appliedReviewOpIds.filter((value) => typeof value === 'string') : [],
        ...sanitizeWorkspaceScope(payload)
      });
      return;
    }
    if (channel === IPC_SEARCH_INDEX_REBUILD_STATUS_EVENT_CHANNEL) {
      const status = payload?.status;
      const strategy = payload?.strategy;
      if (
        (status !== 'failed' && status !== 'ready' && status !== 'rebuilding') ||
        (strategy !== 'cjk-trigram' && strategy !== 'word-based')
      ) {
        return;
      }
      handler({
        error: typeof payload?.error === 'string' ? payload.error : undefined,
        status,
        strategy
      });
      return;
    }
    if (channel === IPC_DESKTOP_UPDATE_STATE_EVENT_CHANNEL || channel === IPC_SYNC_GROUP_DISCOVERY_CHANGED_CHANNEL
      || channel === IPC_EXTERNAL_FOLDER_SCANS_CHANGED_EVENT_CHANNEL) {
      handler(payload);
      return;
    }
    if (channel === IPC_CLOUD_FETCHING_DEPLOY_PROGRESS) {
      const safe = sanitizeCloudFetchingDeployProgress(payload);
      if (safe) handler(safe);
      return;
    }
    if (channel === IPC_RUNTIME_STATE_CHANGED_EVENT_CHANNEL) {
      if (typeof payload?.topic === 'string') handler({ topic: payload.topic });
      return;
    }
    if (channel === IPC_ATTACHMENT_RESOURCE_AVAILABLE_EVENT_CHANNEL) {
      if (typeof payload === 'string') handler(payload);
      return;
    }
    if (channel === IPC_WORKSPACE_CONTENT_CHANGED_EVENT_CHANNEL) {
      const scoped = sanitizeWorkspaceScope(payload);
      const backlinkSourceChange = sanitizeBacklinkSourceChange(payload?.backlinkSourceChange, scoped.workspaceScope);
      handler({
        scope: payload?.scope === 'workspace' ? 'workspace' : '',
        ...scoped,
        ...(backlinkSourceChange ? { backlinkSourceChange } : {}),
        ...(payload?.refreshWorkspace === false ? { refreshWorkspace: false } : {})
      });
      return;
    }
    if (channel === IPC_SYSTEM_COLOR_MODE_CHANGED_EVENT_CHANNEL) {
      if (payload === 'dark' || payload === 'light') handler(payload);
      return;
    }
    if (channel === IPC_SEARCH_ALIASES_CHANGED_EVENT_CHANNEL) {
      if (Number.isSafeInteger(payload) && payload >= 0) handler(payload);
      return;
    }
    handler();
  };

  ipcRenderer.on(channel, listener);
  return () => {
    ipcRenderer.removeListener(channel, listener);
  };
}

/** The host holds these messages until it hears that somebody listens. */
function subscribeToHeld(channel, listeningChannel, handler) {
  const unsubscribe = subscribe(channel, handler);
  ipcRenderer.send(listeningChannel, true);
  return () => {
    unsubscribe();
    ipcRenderer.send(listeningChannel, false);
  };
}

const electronApi = {
  invoke: (command, args) => ipcRenderer.invoke(IPC_INVOKE_CHANNEL, { command, args }),
  logDiagnosticEvent: (input) => ipcRenderer.invoke(IPC_DIAGNOSTIC_LOG_CHANNEL, input),
  onAttachmentResourceAvailable: (handler) => subscribe(IPC_ATTACHMENT_RESOURCE_AVAILABLE_EVENT_CHANNEL, handler),
  onDatabaseBackupsChanged: (handler) => subscribe(IPC_DATABASE_BACKUPS_CHANGED_EVENT_CHANNEL, () => handler()),
  onExternalFolderScansChanged: (handler) => subscribe(IPC_EXTERNAL_FOLDER_SCANS_CHANGED_EVENT_CHANNEL, handler),
  onCloudFetchingDeployProgress: (handler) => subscribe(IPC_CLOUD_FETCHING_DEPLOY_PROGRESS, handler),
  onRuntimeStateChanged: (handler) => subscribe(IPC_RUNTIME_STATE_CHANGED_EVENT_CHANNEL, handler),
  onManagedInboxUpdated: (handler) => subscribe(IPC_MANAGED_INBOX_UPDATED_EVENT_CHANNEL, handler),
  onGlobalCaptureNavigate: (handler) => subscribe(IPC_GLOBAL_CAPTURE_NAVIGATE_CHANNEL, handler),
  onNodeLinkOpened: (handler) => subscribeToHeld(IPC_NODE_LINK_OPENED_CHANNEL, IPC_NODE_LINK_LISTENING_CHANNEL, handler),
  onWebPageRepairRequested: (handler) =>
    subscribeToHeld(IPC_WEB_PAGE_REPAIR_REQUESTED_CHANNEL, IPC_WEB_PAGE_REPAIR_LISTENING_CHANNEL, handler),
  onNativeMenuCommand: (handler) => subscribe(IPC_MENU_EVENT_CHANNEL, handler),
  onNativeKeyboardInput: (handler) => subscribe(IPC_NATIVE_KEYBOARD_INPUT_EVENT_CHANNEL, handler),
  onReadwiseBookEpubProgress: (handler) => subscribe(IPC_READWISE_BOOK_EPUB_PROGRESS_EVENT_CHANNEL, handler),
  onReadwiseReaderImportProgress: (handler) => subscribe(IPC_READWISE_READER_IMPORT_PROGRESS_EVENT_CHANNEL, handler),
  onSearchIndexRebuildStatus: (handler) => subscribe(IPC_SEARCH_INDEX_REBUILD_STATUS_EVENT_CHANNEL, handler),
  onSearchAliasesChanged: (handler) => subscribe(IPC_SEARCH_ALIASES_CHANGED_EVENT_CHANNEL, handler),
  onSystemColorModeChanged: (handler) => subscribe(IPC_SYSTEM_COLOR_MODE_CHANGED_EVENT_CHANNEL, handler),
  onWorkspaceContentChanged: (handler) => subscribe(IPC_WORKSPACE_CONTENT_CHANGED_EVENT_CHANNEL, handler),
  onWorkspaceSyncApplied: (handler) => subscribe(IPC_WORKSPACE_SYNC_APPLIED_EVENT_CHANNEL, handler),
  onSyncGroupJoinRequestsChanged: (handler) => subscribe(IPC_SYNC_GROUP_JOIN_REQUESTS_CHANGED_CHANNEL, handler),
  onSyncGroupOverviewChanged: (handler) => subscribe(IPC_SYNC_GROUP_OVERVIEW_CHANGED_CHANNEL, handler),
  onSyncGroupDiscoveryChanged: (handler) => subscribe(IPC_SYNC_GROUP_DISCOVERY_CHANGED_CHANNEL, handler),
  onExternalDocumentFileOpened: (handler) => subscribe(IPC_EXTERNAL_DOCUMENT_FILE_OPENED_CHANNEL, handler),
  onAssistantTurnEvent: (handler) => subscribe(IPC_ASSISTANT_TURN_EVENT_CHANNEL, handler),
  onDesktopUpdateState: (handler) => subscribe(IPC_DESKTOP_UPDATE_STATE_EVENT_CHANNEL, handler),
  onWindowResized: (handler) => subscribe(IPC_WINDOW_RESIZED_EVENT_CHANNEL, handler),
  onWindowBlur: (handler) => subscribe(IPC_WINDOW_BLUR_EVENT_CHANNEL, handler),
  runtimeConfig: { guidedSampleLocale: guidedSampleLocaleOverride, systemLanguage },
  setNativeHotkeyRecordingActive: (active) => ipcRenderer.send(IPC_HOTKEY_RECORDER_ACTIVE_CHANNEL, active === true)
};

if (desktopDebugProbeEnabled) {
  electronApi.debug = {
    preloadPath,
    runtimeHead: process.env.FOLIOLE_RUNTIME_HEAD ?? null,
    workspaceDebugBridge: workspaceDebugBridgeEnabled,
    ...(workspaceDebugSeedPersistenceEnabled ? { workspaceDebugSeedPersistence: true } : {})
  };
}

contextBridge.exposeInMainWorld('electronAPI', electronApi);
