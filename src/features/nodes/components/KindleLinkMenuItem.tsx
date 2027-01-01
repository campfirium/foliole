import { Link2 } from 'lucide-react';
import { useEffect, useState } from 'react';

import { useTranslation } from '../../../shared/localization/LocalizationProvider';
import { canLinkKindleOriginal } from '../../../shared/platform/import/kindleImportRuntimeRepository';
import { useWorkspaceStore } from '../../../store/workspaceStore';
import { requestKindleLink } from '../../highlightImport/kindleImportRequest';

import { NodeContextMenuItem, NodeContextMenuSeparator } from './nodeListContextMenuPresentation';

/** Only for the highlights of a Kindle book that have no original yet. */
export function KindleLinkMenuItem(props: { hasPreviousGroup: boolean; nodeId: string | null }) {
  const t = useTranslation();
  const { nodeId } = props;
  const [availableFor, setAvailableFor] = useState<string | null>(null);
  useEffect(() => {
    let active = true;
    setAvailableFor(null);
    if (!nodeId) return undefined;
    void canLinkKindleOriginal(nodeId).catch(() => false).then((available) => {
      if (active && available) setAvailableFor(nodeId);
    });
    return () => { active = false; };
  }, [nodeId]);
  if (!nodeId || availableFor !== nodeId) return null;
  return (
    <>
      {props.hasPreviousGroup ? <NodeContextMenuSeparator /> : null}
      <NodeContextMenuItem icon={Link2}
        onSelect={() => requestKindleLink(nodeId, useWorkspaceStore.getState().nodesById[nodeId]?.title ?? '')}>
        {t('desktop.kindleLink.action')}
      </NodeContextMenuItem>
    </>
  );
}
