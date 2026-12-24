import type { NodeBacklinkSourceChange } from '../../lib/core/database/nodeBacklinks.js';
import type { WorkspaceRefreshScope } from '../../lib/core/database/workspaceSnapshotRefresh.js';
import type { NativeInvokeRequest } from '../../lib/platform/nativeContract.js';

export const IPC_ATTACHMENT_RESOURCE_AVAILABLE_EVENT_CHANNEL = 'foliole:attachment-resource-available';
export const IPC_DATABASE_BACKUPS_CHANGED_EVENT_CHANNEL = 'foliole:database-backups-changed';
export const IPC_EXTERNAL_FOLDER_SCANS_CHANGED_EVENT_CHANNEL = 'foliole:external-folder-scans-changed';
export const IPC_RUNTIME_STATE_CHANGED_EVENT_CHANNEL = 'foliole:runtime-state-changed';
export const IPC_CLOUD_FETCHING_DEPLOY_PROGRESS = 'foliole:cloud-fetching-deploy-progress';
export const IPC_INVOKE_CHANNEL = 'foliole:invoke';
export const IPC_DIAGNOSTIC_LOG_CHANNEL = 'foliole:diagnostics:log-event';
export const IPC_DESKTOP_UPDATE_STATE_EVENT_CHANNEL = 'foliole:desktop-update-state';
export const IPC_SYNC_GROUP_JOIN_REQUESTS_CHANGED_CHANNEL = 'foliole:sync-group-join-requests-changed';
export const IPC_SYNC_GROUP_OVERVIEW_CHANGED_CHANNEL = 'foliole:sync-group-overview-changed';
export const IPC_SYNC_GROUP_DISCOVERY_CHANGED_CHANNEL = 'foliole:sync-group-discovery-changed';
export const IPC_EXTERNAL_DOCUMENT_FILE_OPENED_CHANNEL = 'foliole:external-document-file-opened';
export const IPC_GLOBAL_CAPTURE_NAVIGATE_CHANNEL = 'foliole:global-capture-navigate';
export const IPC_NODE_LINK_OPENED_CHANNEL = 'foliole:node-link-opened';
export const IPC_NODE_LINK_LISTENING_CHANNEL = 'foliole:node-link-listening';
export const IPC_WEB_PAGE_REPAIR_REQUESTED_CHANNEL = 'foliole:web-page-repair-requested';
export const IPC_WEB_PAGE_REPAIR_LISTENING_CHANNEL = 'foliole:web-page-repair-listening';
export const IPC_MANAGED_INBOX_UPDATED_EVENT_CHANNEL = 'foliole:managed-inbox-updated';
export const IPC_MENU_EVENT_CHANNEL = 'foliole:native-menu-command';
export const IPC_READWISE_BOOK_EPUB_PROGRESS_EVENT_CHANNEL = 'foliole:readwise-book-epub-progress';
export const IPC_READWISE_READER_IMPORT_PROGRESS_EVENT_CHANNEL = 'foliole:readwise-reader-import-progress';
export const IPC_WORKSPACE_CONTENT_CHANGED_EVENT_CHANNEL = 'foliole:workspace-content-changed';
export const IPC_SEARCH_INDEX_REBUILD_STATUS_EVENT_CHANNEL = 'foliole:search-index-rebuild-status';
export const IPC_SEARCH_ALIASES_CHANGED_EVENT_CHANNEL = 'foliole:search-aliases-changed';
export const IPC_SYSTEM_COLOR_MODE_CHANGED_EVENT_CHANNEL = 'foliole:system-color-mode-changed';
export const IPC_WORKSPACE_SYNC_APPLIED_EVENT_CHANNEL = 'foliole:workspace-sync-applied';
export const IPC_WINDOW_RESIZED_EVENT_CHANNEL = 'foliole:window-resized';
export const IPC_WINDOW_BLUR_EVENT_CHANNEL = 'foliole:window-blur';
export const IPC_HOTKEY_RECORDER_ACTIVE_CHANNEL = 'foliole:hotkey-recorder-active';
export const IPC_NATIVE_KEYBOARD_INPUT_EVENT_CHANNEL = 'foliole:native-keyboard-input';

interface UnknownInvokeRequest {
  command: string;
  args?: Record<string, unknown>;
}

export type InvokeRequest = NativeInvokeRequest | UnknownInvokeRequest;

export interface MenuCommandEvent {
  commandId: string;
}

export interface NativeKeyboardInputEvent {
  altKey: boolean;
  code: string;
  controlKey: boolean;
  key: string;
  metaKey: boolean;
  shiftKey: boolean;
  type: string;
}

export interface WorkspaceSyncAppliedEvent {
  appliedNodeIds: string[];
  appliedObjectIds: string[];
  appliedReviewOpIds: string[];
  workspaceScope?: WorkspaceRefreshScope;
  libraryScope?: string;
}

export interface WorkspaceContentChangedEvent {
  backlinkSourceChange?: NodeBacklinkSourceChange;
  workspaceScope?: WorkspaceRefreshScope;
  libraryScope?: string;
  scope: 'workspace';
  refreshWorkspace?: false;
}

export interface SearchIndexRebuildStatusEvent {
  error?: string;
  status: 'failed' | 'ready' | 'rebuilding';
  strategy: 'cjk-trigram' | 'word-based';
}
