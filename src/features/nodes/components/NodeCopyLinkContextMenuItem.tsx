import { useTranslation } from '../../../shared/localization/LocalizationProvider';
import { copyNodeLink, resolveCopyableNodeLink } from '../nodeLinkCopy';

import { CopyLinkMenuIcon, NodeContextMenuItem } from './nodeListContextMenuPresentation';

export function NodeCopyLinkContextMenuItem(props: { nodeId: string | null | undefined }) {
  const t = useTranslation();
  if (!resolveCopyableNodeLink(props.nodeId)) return null;
  return (
    <NodeContextMenuItem icon={CopyLinkMenuIcon} onSelect={() => void copyNodeLink(props.nodeId, t)}>
      {t('desktop.command.copyLink')}
    </NodeContextMenuItem>
  );
}
