import { useEffect } from 'react';

import { MouseGestureSettingsProvider } from '../features/settings/context/MouseGestureSettingsProvider';
import { useAttachmentObservation } from '../shared/hooks/useAttachmentObservation';
import { LocalizationProvider, useTranslation } from '../shared/localization/LocalizationProvider';
import { useSystemEntryDisplayNamesSnapshot } from '../shared/localization/systemEntryDisplayNamesStore';
import { useCompanionForegroundTime } from '../shared/platform/companion/runtime/useCompanionForegroundTime';
import { AppConfirmationProvider } from '../shared/ui/AppConfirmationProvider';
import { StartupLoadingSurface } from '../shared/ui/StartupLoadingSurface';
import {
  createStartupErrorSurfaceModel,
  StartupSurface
} from '../shared/ui/StartupSurface';

import { CompanionColorModeProvider } from './CompanionColorModeProvider';
import { CompanionLibraryFailureSurface } from './CompanionLibraryFailureSurface';
import { CompanionLibrarySwitchGate } from './CompanionLibrarySwitchGate';
import { useApplyCompanionToolbarAppearance } from './companionSelectionToolbarPreference';
import { CompanionShell } from './CompanionShell';
import { hydrateCompanionSystemEntryDisplayNames } from './companionSystemEntryDisplayNamesHydration';
import { CompanionTextScaleProvider } from './CompanionTextScale';
import { useCompanionBootstrap } from './useCompanionBootstrap';

/** Native bootstrap rejects with this while an interrupted backup restore cannot be finished. */
const RESTORE_UNFINISHED = 'restore_swap_unfinished';

function reloadCompanionRuntime() {
  window.location.reload();
}

function CompanionAppContent() {
  useSystemEntryDisplayNamesSnapshot();
  const t = useTranslation();
  const bootstrap = useCompanionBootstrap();
  useAttachmentObservation(bootstrap.status === 'ready');
  useCompanionForegroundTime(bootstrap.status === 'ready');
  useApplyCompanionToolbarAppearance();
  useEffect(() => {
    if (bootstrap.status === 'ready')
      void hydrateCompanionSystemEntryDisplayNames().catch(() => undefined);
  }, [bootstrap.status]);

  const content = (() => {
    if (bootstrap.status === 'booting') {
      return <StartupLoadingSurface title={t('shared.startup.bootTitle')} />;
    }

    if (bootstrap.status === 'failed' && bootstrap.library) {
      return <CompanionLibrarySwitchGate onReopen={reloadCompanionRuntime}>
        <CompanionLibraryFailureSurface library={bootstrap.library} reason={bootstrap.message} onRetry={reloadCompanionRuntime} />
      </CompanionLibrarySwitchGate>;
    }

    if (bootstrap.status === 'failed') {
      return (
        <StartupSurface
          actions={[
            {
              label: t('companion.app.retry'),
              onClick: reloadCompanionRuntime,
              variant: 'emphasis'
            }
          ]}
          model={createStartupErrorSurfaceModel(bootstrap.message === RESTORE_UNFINISHED ? {
            message: t('companion.app.restoreUnfinished.message'),
            title: t('companion.app.restoreUnfinished.title')
          } : {
            message: bootstrap.message,
            moduleLabel: t('companion.app.bootstrap.module'),
            title: t('companion.app.bootstrapFailed')
          })}
        />
      );
    }

    return <CompanionLibrarySwitchGate onReopen={reloadCompanionRuntime}>
      <CompanionShell bootstrapState={bootstrap.state} />
    </CompanionLibrarySwitchGate>;
  })();

  return <MouseGestureSettingsProvider>{content}</MouseGestureSettingsProvider>;
}

export function CompanionApp() {
  return (
    <LocalizationProvider>
      <CompanionColorModeProvider>
        <AppConfirmationProvider>
          <CompanionTextScaleProvider>
            <CompanionAppContent />
          </CompanionTextScaleProvider>
        </AppConfirmationProvider>
      </CompanionColorModeProvider>
    </LocalizationProvider>
  );
}
