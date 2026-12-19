import { useTranslation } from '../../shared/localization/LocalizationProvider';
import { AppIconButton, ToolbarActionGroup } from '../../shared/ui';

import { ArrowLeftIcon, ArrowRightIcon } from './DocumentPanelHeaderIcons';

export interface DocumentPanelHeaderNavigationProps {
  canGoBack: boolean;
  canGoForward: boolean;
  canGoParent: boolean;
  onGoBack: () => void;
  onGoForward: () => void;
  onGoParent: () => void;
}

function NavigationButtons({ canGoBack, canGoForward, canGoParent, onGoBack, onGoForward, onGoParent }: DocumentPanelHeaderNavigationProps) {
  const t = useTranslation();
  return (
    <div className="flex shrink-0 items-center gap-1">
      <AppIconButton className="size-8 text-foreground/70 hover:bg-foreground/[0.04] hover:text-foreground" disabled={!canGoBack} icon={<ArrowLeftIcon />} label={t('desktop.navigation.back')} onClick={onGoBack} />
      <AppIconButton className="size-8 text-foreground/70 hover:bg-foreground/[0.04] hover:text-foreground" disabled={!canGoForward} icon={<ArrowRightIcon />} label={t('desktop.navigation.forward')} onClick={onGoForward} />
      <button aria-label={t('desktop.navigation.parent')} className="sr-only app-focus-reveal" disabled={!canGoParent} onClick={onGoParent} type="button">
        {t('desktop.navigation.parent')}
      </button>
    </div>
  );
}

export function DocumentPanelHeaderNavigation(props: DocumentPanelHeaderNavigationProps) {
  const t = useTranslation();
  return (
    <ToolbarActionGroup ariaLabel={t('desktop.navigation.documentActions')}>
      <NavigationButtons {...props} />
    </ToolbarActionGroup>
  );
}

export function FolderListHeaderNavigation(props: DocumentPanelHeaderNavigationProps) {
  return (
    <div className="group relative h-3.5 w-20">
      <div className="pointer-events-none absolute left-0 top-0.5 opacity-0 transition-opacity duration-150 group-hover:pointer-events-auto group-hover:opacity-100 focus-within:pointer-events-auto focus-within:opacity-100">
        <DocumentPanelHeaderNavigation {...props} />
      </div>
    </div>
  );
}
