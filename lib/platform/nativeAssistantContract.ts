import type { AideSectionContext } from '../core/assistant/aideSectionContext.js';

import type {
  NativeAssistantImageAttachment,
  NativeAssistantImageDraft
} from './nativeAssistantImageContract.js';
import type { NativeAssistantModelSelection } from './nativeAssistantModelContract.js';

export type { NativeAssistantCommandMap } from './nativeAssistantCommandContract.js';
export type * from './nativeAssistantByokContract.js';
export type * from './nativeAssistantModelContract.js';

export type NativeAssistantProviderId = 'codex-app-server' | 'openai-compatible';

export type NativeAssistantStatusState =
  'busy' | 'disconnected' | 'failed' | 'ready' | 'unavailable';

export type NativeAssistantFailureCategory =
  | 'agent_control_unavailable'
  | 'auth_failed'
  | 'busy'
  | 'internal_error'
  | 'interrupted'
  | 'launch_failed'
  | 'not_configured'
  | 'model_tools_unsupported'
  | 'tool_limit_reached'
  | 'tool_result_uncertain'
  | 'overloaded'
  | 'persistence_failed'
  | 'provider_region_unsupported'
  | 'protocol_error'
  | 'timeout';

export interface NativeAssistantFailure {
  category: NativeAssistantFailureCategory;
  message?: string;
}

export interface NativeAssistantCapabilityStatus {
  enabled: boolean;
  name: 'agentControl' | 'sendMessage' | 'status' | 'threadIndex';
}

export interface NativeAssistantThreadNodeLocation {
  nodeId: string;
  type: 'node';
}

export interface NativeAssistantThreadWorkspaceLocation {
  type: 'workspace';
}

export type NativeAssistantThreadOpeningLocation =
  NativeAssistantThreadNodeLocation | NativeAssistantThreadWorkspaceLocation;

export type NativeAssistantThreadIndexStatus = 'active' | 'archived' | 'deleted';
export type NativeAssistantThreadReadState = 'available' | 'failed' | 'not_requested';
/** Version of Aide's own actions (skills, help since 4, and rule lookup since 5) a provider thread was created with; 0 means it has none. */
export const CURRENT_ASSISTANT_SKILL_TOOL_VERSION = 5;
export const CURRENT_ASSISTANT_AGENT_TOOL_VERSION = 5;

export interface NativeAssistantThreadIndexRecord {
  agentToolVersion: number;
  archivedAt: string | null;
  continuedFromThreadId: string | null;
  createdAt: string;
  deletedAt: string | null;
  lastOpenedAt: string;
  location: NativeAssistantThreadOpeningLocation;
  linkedMaterialIds?: string[];
  preview: string;
  provider: NativeAssistantProviderId;
  providerThreadId: string;
  readError: string | null;
  readState: NativeAssistantThreadReadState;
  skillToolVersion?: number;
  status: NativeAssistantThreadIndexStatus;
  title: string;
  updatedAt: string;
}

export interface NativeAssistantThreadMessageRecord {
  createdAt: string;
  id: string;
  provider: NativeAssistantProviderId;
  providerThreadId: string;
  role: 'assistant' | 'user';
  text: string;
  // Narration the model wrote on the way to the reply; never part of `text`.
  progress?: string[];
  /** Names of the Aide skills this reply followed, in the order it used them. */
  skillsUsed?: string[];
  images?: NativeAssistantImageAttachment[];
  // Main-process only: Foliole context attached to this user message; stripped before reaching the renderer.
  attachedContext?: { materialId: string; text: string };
}

export interface NativeAssistantStatusResult {
  agentControl?: NativeAssistantAgentControlContext;
  capabilities: NativeAssistantCapabilityStatus[];
  failure?: NativeAssistantFailure;
  provider: NativeAssistantProviderId;
  state: NativeAssistantStatusState;
}

/** Interface names Aide's help refers to, keyed by reference: as shown to the person, and in English. */
export type NativeAssistantHelpLabels = Record<string, { current: string; english: string }>;

export interface NativeAssistantSendMessageArgs {
  clientTurnId?: string;
  helpLabels?: NativeAssistantHelpLabels;
  images?: NativeAssistantImageDraft[];
  message: string;
  modelSelection?: NativeAssistantModelSelection;
  openingLocation?: NativeAssistantThreadOpeningLocation;
  linkedMaterialIds?: string[];
  provider: NativeAssistantProviderId;
  providerThreadId?: string;
  workspaceContext?: NativeAssistantWorkspaceContext;
}

export interface NativeAssistantWorkspaceChildSummary {
  anchorKind?: 'cloze' | 'highlight' | 'image-excerpt';
  bodyStatus?: 'empty' | 'failed' | 'fetching' | 'missing' | 'ready';
  hasContent: boolean;
  kind: string;
  nodeId: string;
  preview?: string;
  specialKind?: string;
  title: string;
  updatedAt?: string;
}

export interface NativeAssistantWorkspaceDocumentContext {
  bodyStatus: 'empty' | 'failed' | 'fetching' | 'missing' | 'ready';
  charCount?: number;
  preview?: string;
  truncated?: boolean;
}

export interface NativeAssistantWorkspaceFolderContext {
  childCount: number;
  children: NativeAssistantWorkspaceChildSummary[];
  truncated: boolean;
}

export interface NativeAssistantWorkspaceSelectionContext {
  charCount: number;
  ranges: Array<{ from: number; to: number }>;
  text: string;
  truncated: boolean;
}

export interface NativeAssistantWorkspaceAnchorContext {
  id: string;
  kind: 'cloze' | 'highlight' | 'image-excerpt';
  page?: number;
  parentNodeId?: string;
  parentTitle?: string;
  text?: string;
}

export interface NativeAssistantAgentControlContext {
  capabilities: string[];
  lastError?: string;
  state: 'failed' | 'running' | 'stopped';
}

export interface NativeAssistantWorkspaceContext {
  /** `feedPostId` is set by the main process for a Feed post that is not in the library. */
  conversationMaterials?: Array<{ feedPostId?: string; nodeId: string; title: string }>;
  activeNodeId?: string;
  activeParentNodeId?: string;
  activeKind?: string;
  activeSpecialKind?: string;
  activeTitle?: string;
  agentControl?: NativeAssistantAgentControlContext;
  anchor?: NativeAssistantWorkspaceAnchorContext;
  document?: NativeAssistantWorkspaceDocumentContext;
  folder?: NativeAssistantWorkspaceFolderContext;
  path?: string[];
  /** The section of the open material this turn is about. Sent every turn, never stored in the history. */
  section?: AideSectionContext;
  selection?: NativeAssistantWorkspaceSelectionContext;
  schemaVersion?: 1;
  scope: 'node' | 'workspace';
}

export interface NativeAssistantThreadIndexListArgs {
  includeArchived?: boolean;
  includeDeleted?: boolean;
  limit?: number;
  location?: NativeAssistantThreadOpeningLocation;
}

export interface NativeAssistantThreadIndexMutationArgs {
  provider: NativeAssistantProviderId;
  providerThreadId: string;
}

export interface NativeAssistantThreadMessageListArgs {
  provider: NativeAssistantProviderId;
  providerThreadId: string;
}

export interface NativeAssistantMessageResult {
  /** Messages narrating the work of this turn, oldest first. They are not part of `text`. */
  progress?: string[];
  /** Names of the Aide skills this reply followed. */
  skillsUsed?: string[];
  text: string;
  threadId?: string;
  turnId?: string;
}

export interface NativeAssistantSendMessageResult {
  failure?: NativeAssistantFailure;
  message?: NativeAssistantMessageResult;
  provider: NativeAssistantProviderId;
  state: NativeAssistantStatusState;
  threadIndex?: NativeAssistantThreadIndexRecord;
}

export type NativeAssistantLoginResult = Pick<
  NativeAssistantSendMessageResult,
  'failure' | 'provider' | 'state'
>;

export type NativeAssistantTurnEventKind = 'approval_cancelled' | 'approval_requested' | 'completed' | 'delta' | 'failed' | 'started';

/** One change Aide wants to make, described for the person who must allow it. */
export interface NativeAssistantWriteChangeDetail {
  field:
    | 'answer' | 'content' | 'description' | 'materials' | 'parent' | 'previous' | 'question' | 'title'
    | 'contentSelector' | 'linksSelector' | 'removeSelector' | 'subscription' | 'titleSelector';
  /** An empty parent is the library root. Empty content describes clearing the text. */
  value: string;
}

/** One change waiting for the person: what the tool does, to which material, and with what. */
export interface NativeAssistantWriteChange {
  details: NativeAssistantWriteChangeDetail[];
  target?: string;
  tool: string;
}

export interface NativeAssistantWriteApproval {
  changes: NativeAssistantWriteChange[];
  id: string;
}

export interface NativeAssistantTurnEvent {
  approval?: NativeAssistantWriteApproval;
  approvalId?: string;
  clientTurnId: string;
  failure?: NativeAssistantFailure;
  kind: NativeAssistantTurnEventKind;
  provider: NativeAssistantProviderId;
  providerThreadId?: string;
  /** Both `progress` and `text` are full snapshots of the turn so far. */
  progress?: string[];
  text?: string;
  turnId?: string;
}
