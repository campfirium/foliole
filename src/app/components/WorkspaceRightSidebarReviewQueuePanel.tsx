import { Sprout } from 'lucide-react';
import { useMemo, useRef } from 'react';

import type { Node } from '../../features/nodes/model/nodeTypes';
import { useTranslation, type Translate } from '../../shared/localization/LocalizationProvider';
import { useDemoRuntimeState } from '../../shared/platform/runtime/demoRuntime';
import {
  AppTooltip,
  AppTooltipContent,
  AppTooltipTrigger,
  inspectorListHeadingClassName,
  inspectorListInsetPaddingClassName,
  inspectorListMetaClassName
} from '../../shared/ui';
import type { ReviewFlowWindow } from '../../store/dailyFlowPresentation';
import { useWorkspaceStore } from '../../store/workspaceStore';
import { useDailyFlowFuture } from '../hooks/useDailyFlowFuture';
import { useDailyFlowView } from '../hooks/useDailyFlowView';


import { getDemoPreviewDisplayDay } from './workspaceRightSidebarReviewQueueDays';
import { collectDemoFlowNodeIds, DemoDayLabel, renderDemoDaySections } from './WorkspaceRightSidebarReviewQueueDemoSections';
import { buildDisplayQueueNodeIds, FlowSection } from './WorkspaceRightSidebarReviewQueueSections';

interface WorkspaceRightSidebarReviewQueuePanelProps {
  currentNodeId: string | null;
  /** Set only in a Dive, where the heading names the Dive on hover. */
  diveTitle?: string | undefined;
  queueCleared?: boolean | undefined;
  flowWindow: ReviewFlowWindow;
  nodesById: Record<string, Node>;
  onSelectNode: (nodeId: string) => void;
}

type QueueHeaderProps = Pick<WorkspaceRightSidebarReviewQueuePanelProps, 'diveTitle' | 'queueCleared'>;

function QueueHeader({ demoDay, diveTitle, queueCleared }: QueueHeaderProps & { demoDay?: number }) {
  const t = useTranslation();
  const heading = `m-0 shrink-0 whitespace-nowrap px-0 pb-0 text-left ${inspectorListHeadingClassName}`;
  return (
    <header className={`${inspectorListInsetPaddingClassName} flex items-baseline justify-between gap-2 pb-2 pt-3`}>
      <div className="flex items-center gap-1.5">
        {diveTitle === undefined ? <h2 className={heading}>{t('desktop.rightPanel.flow')}</h2> : (
          <AppTooltip>
            <AppTooltipTrigger asChild>
              <h2 className={heading} tabIndex={0}>{t('desktop.nodeList.dive.tree')}</h2>
            </AppTooltipTrigger>
            <AppTooltipContent align="start" side="bottom">{diveTitle}</AppTooltipContent>
          </AppTooltip>
        )}
        {queueCleared ? (
          <span aria-label={t('desktop.reviewSession.summary.clear')} className="mb-2 inline-flex text-[rgb(var(--role-legacy-border-rgb))]" role="img">
            <Sprout aria-hidden="true" className="size-3" strokeWidth={1.5} />
          </span>
        ) : null}
      </div>
      {demoDay ? <DemoDayLabel day={demoDay} /> : null}
    </header>
  );
}

function EmptyQueueState(props: QueueHeaderProps) {
  const t = useTranslation();
  return (
    <section className="min-h-0">
      <QueueHeader {...props} />
      <p className={`${inspectorListInsetPaddingClassName} py-3 ${inspectorListMetaClassName}`}>{t('desktop.rightPanel.flow.empty')}</p>
    </section>
  );
}

function collectFlowNodeIds(flowWindow: ReviewFlowWindow) {
  return [...flowWindow.queueNodeIds, ...flowWindow.readyNodeIds];
}

function FlowPanelContent(props: WorkspaceRightSidebarReviewQueuePanelProps & {
  currentDemoDayIndex: number;
  isDemo: boolean;
  t: Translate;
}) {
  const { queueNodeIds, readyNodeIds } = props.flowWindow;
  // The list measures its rows again only when it receives a different array.
  const nodeIds = useMemo(() => [...buildDisplayQueueNodeIds(queueNodeIds, props.currentNodeId), ...readyNodeIds],
    [queueNodeIds, readyNodeIds, props.currentNodeId]);
  const listRef = useRef<HTMLOListElement>(null);
  return (
    <ol aria-label={props.t('desktop.rightPanel.flow.items')} className="min-h-0 flex-1 overflow-y-auto py-1" ref={listRef}>
      {props.isDemo
        ? renderDemoSections(props)
        : <FlowSection dividerIndex={queueNodeIds.length || undefined} nodeIds={nodeIds} nodesById={props.nodesById}
            onSelectNode={props.onSelectNode} scrollElementRef={listRef} showDivider={false} />}
    </ol>
  );
}

function renderDemoSections(args: WorkspaceRightSidebarReviewQueuePanelProps & {
  currentDemoDayIndex: number;
  t: Translate;
}) {
  return renderDemoDaySections({
    currentDayIndex: args.currentDemoDayIndex,
    currentNodeId: args.currentNodeId,
    flowWindow: args.flowWindow,
    nodesById: args.nodesById,
    onSelectNode: args.onSelectNode,
    t: args.t
  });
}

export function WorkspaceRightSidebarReviewQueuePanel(props: WorkspaceRightSidebarReviewQueuePanelProps) {
  return <DailyFlowQueuePanel {...props} />;
}

function DailyFlowQueuePanel(props: WorkspaceRightSidebarReviewQueuePanelProps) {
  const t = useTranslation();
  const libraryScope = useWorkspaceStore(state => state.libraryScope);
  const reviewSession = useWorkspaceStore(state => state.reviewSession);
  const reviewSessionMode = useWorkspaceStore(state => state.reviewSessionMode);
  const isHydrated = useWorkspaceStore(state => state.isHydrated);
  const now = props.flowWindow.queriedAt ?? '';
  const demo = useDemoRuntimeState();
  const future = useDailyFlowFuture(now, demo.isDemo && isHydrated && !reviewSession.dive, true);
  const nodesById = useWorkspaceStore(state => state.nodesById);
  const nodeOrder = useWorkspaceStore(state => state.nodeOrder);
  const trashedNodeIds = useWorkspaceStore(state => state.trashedNodeIds);
  const result = useDailyFlowView({ libraryScope, reviewSession, reviewSessionMode, nodesById, nodeOrder, trashedNodeIds,
    now, includeEntries: true, followDive: true, enabled: isHydrated && Boolean(now) });
  const view = result?.view;
  const [queueNodeIds, readyNodeIds] = useMemo(() => {
    const ids = view?.nodeIds ?? [];
    return [ids.slice(0, view?.queueLength ?? 0), ids.slice(view?.queueLength ?? 0)];
  }, [view]);
  if (result?.error || future?.error) return <p role="alert">Could not load Flow.</p>;
  if (!view) return null;
  const dive = reviewSession.dive;
  const dayBuckets = dive ? [] : future?.view?.dayBuckets ?? [];
  const dayOffsetByNodeId = Object.fromEntries(dayBuckets.flatMap(bucket => bucket.nodeIds.map(id => [id, bucket.dayOffset])));
  return <FlowQueuePanel {...props} {...(dive ? { diveTitle: nodesById[dive.id]?.title ?? t('desktop.nodeList.dive.tree') } : {})}
    queueCleared={view.queueCleared} currentNodeId={view.currentNodeId}
    nodesById={result.nodes ? { ...result.nodes, ...nodesById } : nodesById}
    flowWindow={{ queueNodeIds, readyNodeIds, upcomingNodeIds: dayBuckets.flatMap(bucket => bucket.nodeIds), dayBuckets, dayOffsetByNodeId }} />;
}

export function FlowQueuePanel(props: WorkspaceRightSidebarReviewQueuePanelProps) {
  const t = useTranslation();
  const demoState = useDemoRuntimeState();
  const { isDemo } = demoState;
  const flowNodeIds = isDemo ? collectDemoFlowNodeIds(props.flowWindow) : collectFlowNodeIds(props.flowWindow);
  if (flowNodeIds.length === 0) {
    return <EmptyQueueState diveTitle={props.diveTitle} queueCleared={props.queueCleared} />;
  }

  const missingQueueNodeId = flowNodeIds.find((nodeId) => !props.nodesById[nodeId]);
  if (missingQueueNodeId) {
    return null;
  }

  return (
    <section className="flex min-h-0 flex-col">
      <QueueHeader diveTitle={props.diveTitle} queueCleared={props.queueCleared} {...(isDemo ? { demoDay: getDemoPreviewDisplayDay(demoState.previewDay) } : {})} />
      <FlowPanelContent {...props} currentDemoDayIndex={demoState.previewDay} isDemo={isDemo} t={t} />
    </section>
  );
}
