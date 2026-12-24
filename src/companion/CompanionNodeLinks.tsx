import { createContext, useContext, useMemo, useRef, type ReactNode } from 'react';

import type { WorkspaceSnapshot } from '../../lib/core/database/workspaceSnapshot';
import { normalizeOpenExternalUrl } from '../../lib/platform/externalUrl';
import { parseNodeLink } from '../../lib/platform/nodeLink';
import { resolveInternalLink } from '../features/nodes/model/internalLinks';
import type { Node } from '../features/nodes/model/nodeTypes';
import { useTranslation } from '../shared/localization/LocalizationProvider';
import type { TranslationKey } from '../shared/localization/translations';
import { canOpenMobileNodeLink } from '../shared/platform/companion/navigation/mobileNodeLink';
import { isFolioleLink } from '../shared/platform/runtime/nodeLinkOpen';
import { openExternalUrl } from '../shared/platform/runtimeExternalNavigation';

import { useCompanionNotice } from './CompanionNotice';

type LinkTarget = { nodeId: string } | { problem: TranslationKey };

interface CompanionBodyLinks {
  /** Opens the topic a `[[...]]` link points at. */
  openTitle(title: string): void;
  /** Opens a `foliole://node/<ID>` link inside the app and web or mail addresses outside it. */
  openAddress(href: string): void;
}

const CompanionNodeLinkContext = createContext<CompanionBodyLinks | null>(null);

/** Null where the surface cannot navigate. */
export function useCompanionBodyLinks() {
  return useContext(CompanionNodeLinkContext);
}

function resolveTitle(snapshot: WorkspaceSnapshot | null | undefined, title: string): LinkTarget {
  const target = snapshot ? resolveInternalLink({
    nodeOrder: snapshot.nodeOrder,
    nodesById: snapshot.nodesById as unknown as Record<string, Node>,
    trashedNodeIds: snapshot.trashedNodeIds,
    title
  }) : { status: 'missing' as const };
  if (target.status === 'found') return { nodeId: target.nodeId };
  return { problem: target.status === 'deleted' ? 'desktop.links.targetDeleted' : 'desktop.links.targetNotFound' };
}

function resolveAddress(snapshot: WorkspaceSnapshot | null | undefined, href: string): LinkTarget {
  const nodeId = parseNodeLink(href);
  return nodeId && canOpenMobileNodeLink(snapshot ?? null, nodeId) ? { nodeId } : { problem: 'desktop.nodeLink.missing' };
}

/** The phone never creates a topic for an unknown title: it says so and stays where it is. */
export function CompanionNodeLinkProvider(props: {
  children: ReactNode;
  isEditing(): boolean;
  onOpenNode(nodeId: string): void;
  snapshot: WorkspaceSnapshot | null | undefined;
}) {
  const t = useTranslation();
  const notice = useCompanionNotice();
  const latest = useRef({ ...props, t, notice });
  latest.current = { ...props, t, notice };
  const value = useMemo<CompanionBodyLinks>(() => {
    const open = (resolve: typeof resolveTitle, link: string) => {
      const current = latest.current;
      if (current.isEditing()) return;
      const target = resolve(current.snapshot, link);
      if ('nodeId' in target) current.onOpenNode(target.nodeId);
      else current.notice.show(current.t(target.problem));
    };
    return {
      openTitle: title => open(resolveTitle, title),
      openAddress: href => {
        if (isFolioleLink(href)) open(resolveAddress, href);
        // Only absolute addresses: a relative one would resolve against the app's own origin and replace the app.
        else if (!latest.current.isEditing() && normalizeOpenExternalUrl(href)) void openExternalUrl(href);
      }
    };
  }, []);
  return <CompanionNodeLinkContext.Provider value={value}>
    {props.children}
    {notice.element}
  </CompanionNodeLinkContext.Provider>;
}
