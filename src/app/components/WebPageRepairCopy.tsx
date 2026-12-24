import type { WebPageRepairTarget } from '../../features/webPageRepair/webPageRepairRequest';
import { webPageRepairAgentText } from '../../features/webPageRepair/webPageRepairText';
import { useTranslation } from '../../shared/localization/LocalizationProvider';
import { AppButton } from '../../shared/ui';
import { showAppRuntimeNotice } from '../../shared/ui/AppRuntimeNotice';

/** Hands the page to an agent outside Foliole, whether Aide has no model or the person prefers another agent. */
export function WebPageRepairCopy(props: { className: string; onCopied: () => void; target: WebPageRepairTarget }) {
  const t = useTranslation();
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(webPageRepairAgentText(props.target, t));
      props.onCopied();
      showAppRuntimeNotice(t('desktop.webPageRepair.copied'), 'success');
    } catch {
      showAppRuntimeNotice(t('desktop.webPageRepair.copyFailed'));
    }
  };
  return (
    <AppButton className={props.className} onClick={() => void copy()} size="sm" type="button">
      {t('desktop.webPageRepair.copyForAgent')}
    </AppButton>
  );
}
