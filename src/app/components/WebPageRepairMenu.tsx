import { useEffect, useState } from 'react';

import { loadTopicRepairTarget } from '../../features/webPageRepair/topicRepairTargetLoader';
import {
  articleRepairTarget,
  requestWebPageRepair,
  type WebPageRepairTarget
} from '../../features/webPageRepair/webPageRepairRequest';
import { useTranslation } from '../../shared/localization/LocalizationProvider';
import { loadRuntimeNodeSourceDetails } from '../../shared/platform/nodeSourceRuntimeRepository';
import {
  AppDropdownMenu,
  AppDropdownMenuContent,
  AppDropdownMenuItem,
  AppDropdownMenuSeparator,
  AppDropdownMenuTrigger,
  AppIconButton
} from '../../shared/ui';

import { MoreOptionsIcon } from './DocumentPanelHeaderIcons';

/** Last in the reading page's menu, for a Topic imported from a web page or holding only its link. Its source is read when the menu opens. */
export function TopicWebPageRepairMenuItem({ nodeId }: { nodeId: string }) {
  const t = useTranslation();
  const [target, setTarget] = useState<WebPageRepairTarget | null>(null);
  useEffect(() => {
    let active = true;
    setTarget(null);
    void loadRuntimeNodeSourceDetails(nodeId).then((details) => loadTopicRepairTarget(nodeId, details)).then((loaded) => {
      if (active) setTarget(loaded);
    });
    return () => { active = false; };
  }, [nodeId]);
  if (!target) return null;
  return (
    <>
      <AppDropdownMenuSeparator />
      <AppDropdownMenuItem onSelect={() => requestWebPageRepair(target)}>{t('desktop.webPageRepair.action')}</AppDropdownMenuItem>
    </>
  );
}

/** The more menu of a Feed post, which has no Topic menu of its own. */
export function FeedPostMoreMenu({ className, url }: { className: string; url: string | null }) {
  const t = useTranslation();
  const target = articleRepairTarget(url);
  if (!target) return null;
  return (
    <AppDropdownMenu>
      <AppDropdownMenuTrigger asChild>
        <AppIconButton className={className} icon={<MoreOptionsIcon />} label={t('desktop.document.moreEditorOptions')} />
      </AppDropdownMenuTrigger>
      <AppDropdownMenuContent align="end" sideOffset={6}>
        <AppDropdownMenuItem onSelect={() => requestWebPageRepair(target)}>{t('desktop.webPageRepair.action')}</AppDropdownMenuItem>
      </AppDropdownMenuContent>
    </AppDropdownMenu>
  );
}
