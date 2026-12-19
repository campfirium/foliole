import { requestWebPageRepair, type WebPageRepairTarget } from '../../../features/webPageRepair/webPageRepairRequest';
import type { Translate } from '../../../shared/localization/LocalizationProvider';

/** The action a failure notice carries when the failure may come from how the page is read. */
export function repairNoticeAction(target: WebPageRepairTarget | null, t: Translate) {
  return target ? { label: t('desktop.webPageRepair.action'), onSelect: () => requestWebPageRepair(target) } : undefined;
}
