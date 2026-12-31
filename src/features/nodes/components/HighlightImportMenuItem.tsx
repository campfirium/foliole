import { Highlighter } from 'lucide-react';
import { useEffect, useState } from 'react';

import { useTranslation } from '../../../shared/localization/LocalizationProvider';
import { canImportHighlightsInto } from '../../../shared/platform/import/highlightImportRuntimeRepository';
import { requestHighlightImport } from '../../highlightImport/highlightImportRequest';

import { NodeContextMenuItem, NodeContextMenuSeparator } from './nodeListContextMenuPresentation';

export function HighlightImportMenuItem(props: { hasPreviousGroup: boolean; nodeId: string | null }) {
  const t = useTranslation();
  const { nodeId } = props;
  const [availableFor, setAvailableFor] = useState<string | null>(null);
  useEffect(() => {
    let active = true;
    setAvailableFor(null);
    if (!nodeId) return undefined;
    void canImportHighlightsInto(nodeId).catch(() => false).then((available) => {
      if (active && available) setAvailableFor(nodeId);
    });
    return () => { active = false; };
  }, [nodeId]);
  if (!nodeId || availableFor !== nodeId) return null;
  return (
    <>
      {props.hasPreviousGroup ? <NodeContextMenuSeparator /> : null}
      <NodeContextMenuItem icon={Highlighter} onSelect={() => requestHighlightImport(nodeId)}>
        {t('desktop.highlightImport.action')}
      </NodeContextMenuItem>
    </>
  );
}
