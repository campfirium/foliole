import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

import type { WorkspaceSnapshot } from '../../lib/core/database/workspaceSnapshot';
import { resolveInternalLink } from '../features/nodes/model/internalLinks';
import type { Node } from '../features/nodes/model/nodeTypes';
import { useTranslation } from '../shared/localization/LocalizationProvider';

const NOTICE_DURATION_MS = 3000;

const CompanionNodeLinkContext = createContext<((title: string) => void) | null>(null);

/** Opens the topic a `[[...]]` link in the body points at; null where the surface cannot navigate. */
export function useCompanionNodeLinkOpener() {
  return useContext(CompanionNodeLinkContext);
}

/** The phone never creates a topic for an unknown title: it says so and stays where it is. */
export function CompanionNodeLinkProvider(props: {
  children: ReactNode;
  isEditing(): boolean;
  onOpenNode(nodeId: string): void;
  snapshot: WorkspaceSnapshot | null | undefined;
}) {
  const t = useTranslation();
  const [message, setMessage] = useState<string | null>(null);
  const latest = useRef(props);
  latest.current = props;
  useEffect(() => {
    if (!message) return undefined;
    const timer = setTimeout(() => setMessage(null), NOTICE_DURATION_MS);
    return () => clearTimeout(timer);
  }, [message]);
  const open = useCallback((title: string) => {
    const { isEditing, onOpenNode, snapshot } = latest.current;
    if (isEditing()) return;
    const target = snapshot ? resolveInternalLink({
      nodeOrder: snapshot.nodeOrder,
      nodesById: snapshot.nodesById as unknown as Record<string, Node>,
      trashedNodeIds: snapshot.trashedNodeIds,
      title
    }) : { status: 'missing' as const };
    if (target.status === 'found') onOpenNode(target.nodeId);
    else setMessage(t(target.status === 'deleted' ? 'desktop.links.targetDeleted' : 'desktop.links.targetNotFound'));
  }, [t]);
  const value = useMemo(() => open, [open]);
  return <CompanionNodeLinkContext.Provider value={value}>
    {props.children}
    {message ? <div className="pointer-events-none fixed inset-x-0 bottom-24 z-floating flex justify-center px-4" role="status">
      <p className="max-w-full rounded-full bg-companion-subtle px-4 py-2 text-sm text-foreground shadow-popover">{message}</p>
    </div> : null}
  </CompanionNodeLinkContext.Provider>;
}
