import { memo, useContext } from 'react';

import type { Node } from '../../features/nodes/model/nodeTypes';
import { INBOX_NODE_ID, VIRTUAL_ROOT_NODE_ID } from '../../features/nodes/model/specialNodes';
import type { WorkspaceListNodesById } from '../../features/nodes/model/workspaceListNode';
import { StudySessionCompleteSummary } from '../../features/review/components/StudySessionCompleteSummary';
import type { StudySessionCompleteSummaryProps } from '../../features/review/components/StudySessionCompleteSummary';
import { definedProps } from '../../shared/lib/definedProps';
import { useTranslation } from '../../shared/localization/LocalizationProvider';
import type {
  ExternalLibraryBrowseEntry,
  ExternalLibraryFolder
} from '../../shared/platform/externalLibraryBrowseRepository';

import { DiveTargetExpiredNotice, useDiveCheckpointTargetRefresh } from './DiveCheckpointTarget';
import { DiveFlowCheckpointContext } from './diveFlowActionContext';
import type { ExternalLibrarySelection } from './externalLibraryBrowseModel';
import { FeedDocumentColumn, FeedListColumns, FeedModeSwap } from './feed/FeedModeColumns';
import type { FeedModeValue } from './feed/FeedModeContext';
import { WhatsNewDocumentColumn, WhatsNewListColumns } from './whatsNew/WhatsNewColumns';
import { useDiveCheckpointTitle } from './WorkspaceDiveFlowChoice';
import { WorkspaceDocumentSurface } from './WorkspaceDocumentSurface';
import type { WorkspaceDocumentSurfaceProps } from './workspaceDocumentSurfaceProps';
import { WorkspaceDualListContent } from './WorkspaceDualListContent';
import type { WorkspaceDualListContentProps } from './WorkspaceDualListContent';
import { areWorkspaceListAreaPropsEqual } from './workspaceListAreaMemo';
import { WorkspaceListEmptyState, WorkspaceListLoadingState } from './WorkspaceListStates';

export interface WorkspaceListAreaProps {
  activeNodeId: string | null;
  browseRootNodeId?: string;
  activeVirtualNodeId: string | null;
  isStudyMode: boolean;
  isTrashViewOpen: boolean;
  isVirtualViewOpen: boolean;
  isExternalViewOpen: boolean;
  isWorkspaceHydrated?: boolean;
  listNodesById: WorkspaceListNodesById;
  nodesById: Record<string, Node>;
  nodeOrder: string[];
  onCreateChildNode?: WorkspaceDualListContentProps['onCreateChildNode'] | undefined;
  onFocusTopicEditor?: WorkspaceDualListContentProps['onFocusTopicEditor'];
  onOpenMoveToNode: () => void;
  onOpenPostponeTopicPanel?: (nodeId?: string | null) => boolean;
  onOpenNotesView: () => void;
  onOpenExternalSelection: (selection: ExternalLibrarySelection) => void;
  onOpenExternalLibrarySettings: () => void;
  onChangeExternalFolder?: (folderId: string) => void;
  onRemoveExternalFolder?: (folderId: string) => void;
  onRescanExternalFolder?: (folderId: string) => void;
  onOpenTrashView: () => void;
  onOpenVirtualView: (nodeId?: string) => void;
  onSelectNode: (nodeId: string) => void;
  onSelectNodeInVirtualView: (nodeId: string) => void;
  onSelectTrashNode: (nodeId: string) => void;
  reviewCurrentNodeId: string | null;
  selectedTrashNodeId: string | null;
  trashedNodeIds: string[];
  externalEntriesByFolderId: Record<string, ExternalLibraryBrowseEntry[] | undefined>;
  externalFolders: ExternalLibraryFolder[];
  externalSelection: ExternalLibrarySelection;
}

function shouldShowWorkspaceEmptyState(args: {
  isTrashViewOpen: boolean;
  isVirtualViewOpen: boolean;
  isExternalViewOpen: boolean;
  isWorkspaceHydrated?: boolean;
  nodeOrder: string[];
  trashedNodeIds: string[];
}) {
  const hasVisibleWorkspaceNodes = args.nodeOrder.some(
    (nodeId) =>
      nodeId !== INBOX_NODE_ID &&
      nodeId !== VIRTUAL_ROOT_NODE_ID &&
      !args.trashedNodeIds.includes(nodeId)
  );

  return (
    Boolean(
      args.isWorkspaceHydrated &&
      !args.isTrashViewOpen &&
      !args.isVirtualViewOpen &&
      !args.isExternalViewOpen &&
      !hasVisibleWorkspaceNodes
    )
  );
}

export const WorkspaceListArea = memo(function WorkspaceListArea(props: WorkspaceListAreaProps) {
  const shouldShowEmptyState = shouldShowWorkspaceEmptyState({
    isTrashViewOpen: props.isTrashViewOpen,
    isVirtualViewOpen: props.isVirtualViewOpen,
    isExternalViewOpen: props.isExternalViewOpen,
    nodeOrder: props.nodeOrder,
    trashedNodeIds: props.trashedNodeIds,
    ...definedProps({ isWorkspaceHydrated: props.isWorkspaceHydrated })
  });

  return (
    <div className="workspace-region-main-folder relative flex min-h-0 flex-1 flex-col overflow-hidden text-foreground" data-undo-history-owner="workspace">
      <FeedModeSwap layer={renderFeedListColumns} whatsNewLayer={WHATS_NEW_LIST_COLUMNS}>
        {renderWorkspaceListBody({
          ...props,
          shouldShowEmptyState,
          ...definedProps({ isWorkspaceHydrated: props.isWorkspaceHydrated })
        })}
      </FeedModeSwap>
    </div>
  );
}, areWorkspaceListAreaPropsEqual);

function renderWorkspaceListBody(
  props: Pick<
    WorkspaceListAreaProps,
    | 'activeNodeId'
    | 'activeVirtualNodeId'
    | 'browseRootNodeId'
    | 'externalEntriesByFolderId'
    | 'externalFolders'
    | 'externalSelection'
    | 'isExternalViewOpen'
    | 'isStudyMode'
    | 'isTrashViewOpen'
    | 'isVirtualViewOpen'
    | 'isWorkspaceHydrated'
    | 'listNodesById'
    | 'nodesById'
    | 'nodeOrder'
    | 'onCreateChildNode'
    | 'onFocusTopicEditor'
    | 'onOpenMoveToNode'
    | 'onOpenPostponeTopicPanel'
    | 'onOpenNotesView'
    | 'onOpenExternalSelection'
    | 'onOpenExternalLibrarySettings'
    | 'onChangeExternalFolder'
    | 'onRemoveExternalFolder'
    | 'onRescanExternalFolder'
    | 'onOpenTrashView'
    | 'onOpenVirtualView'
    | 'onSelectNode'
    | 'onSelectNodeInVirtualView'
    | 'onSelectTrashNode'
    | 'reviewCurrentNodeId'
    | 'selectedTrashNodeId'
    | 'trashedNodeIds'
  > & { shouldShowEmptyState: boolean }
) {
  if (!props.isWorkspaceHydrated) {
    return <WorkspaceListLoadingState />;
  }
  if (props.shouldShowEmptyState) {
    return <WorkspaceListEmptyState />;
  }
  const { onFocusTopicEditor, ...dualListProps } = props;
  return (
    <WorkspaceDualListContent
      {...dualListProps}
      {...definedProps({ onFocusTopicEditor })}
    />
  );
}

const WHATS_NEW_LIST_COLUMNS = <WhatsNewListColumns />;
const WHATS_NEW_DOCUMENT_COLUMN = <WhatsNewDocumentColumn />;
const renderFeedListColumns = (feed: FeedModeValue) => <FeedListColumns feed={feed} />;

export const WorkspaceDocumentArea = memo(function WorkspaceDocumentArea({
  documentSurfaceProps,
  showFeedDocumentOutline,
  studySessionCompleteSummaryProps
}: {
  documentSurfaceProps: WorkspaceDocumentSurfaceProps;
  showFeedDocumentOutline?: boolean;
  studySessionCompleteSummaryProps: StudySessionCompleteSummaryProps | null;
}) {
  const t = useTranslation();
  const diveTitle = useDiveCheckpointTitle();
  const checkpoint = useContext(DiveFlowCheckpointContext);
  useDiveCheckpointTargetRefresh(checkpoint);
  return (
    <section data-workspace-document-focus-target tabIndex={-1} aria-label={t('desktop.workspace.documentAndReviewArea')} className="relative row-start-1 flex min-h-0 min-w-0 flex-1 flex-col gap-0" data-undo-history-owner="content">
      <FeedModeSwap layer={(feed) => (
        <FeedDocumentColumn
          feed={feed}
          {...(showFeedDocumentOutline === undefined ? {} : { showDocumentOutline: showFeedDocumentOutline })}
        />
      )} whatsNewLayer={WHATS_NEW_DOCUMENT_COLUMN}>
      {diveTitle !== undefined && checkpoint ? (
        <StudySessionCompleteSummary title={diveTitle} completedAt={null} sessionStartedAt={null}
          createdItemCount={0} createdTopicCount={0} reviewSessionMode={checkpoint.dive.mode} {...checkpoint.totals}
          {...(checkpoint.dive.targetExpired ? { action: <DiveTargetExpiredNotice checkpoint={checkpoint} /> } : {})} />
      ) : studySessionCompleteSummaryProps ? (
        <StudySessionCompleteSummary {...studySessionCompleteSummaryProps} />
      ) : (
        <WorkspaceDocumentSurface {...documentSurfaceProps} />
      )}
      </FeedModeSwap>
    </section>
  );
});
