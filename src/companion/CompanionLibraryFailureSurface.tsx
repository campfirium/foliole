import { useState } from 'react';

import { isOriginalDataProtectionError } from '../../lib/core/localization/startupOriginalDataProtection';
import { useLocalization } from '../shared/localization/LocalizationProvider';
import { formatBuildVersion, loadAppVersion } from '../shared/platform/appVersion';
import { supportsCompanionBackupRestore } from '../shared/platform/companion/backupRestore/companionBackupRestoreRuntimeRepository';
import { switchToEmptyCompanionLibrary } from '../shared/platform/companion/backupRestore/companionLibrarySetAsideRuntimeRepository';
import { writeClipboardText } from '../shared/platform/companion/runtime/textClipboard';
import { requestAppConfirmation } from '../shared/ui/appConfirmation';
import { createStartupErrorSurfaceModel, StartupSurface, type StartupSurfaceAction } from '../shared/ui/StartupSurface';

import { closeForCompanionLibrarySwitch, failCompanionLibrarySwitch } from './companionLibrarySwitch';
import { formatCompanionLibrarySize, readCompanionPreviousLibrary } from './companionPreviousLibrary';
import { formatCompanionTopicDate } from './CompanionRecentArticleList';
import type { CompanionUnopenedLibrary } from './useCompanionBootstrap';

async function copyDiagnostics(reason: string) {
  await writeClipboardText([
    `Foliole ${formatBuildVersion(await loadAppVersion())}`, navigator.userAgent, new Date().toISOString(), reason
  ].join('\n'));
}

/** Asks first, naming an earlier kept library that would be deleted, then reopens on an empty library. */
async function startWithEmptyLibrary(hostName: string, { locale, t }: Pick<ReturnType<typeof useLocalization>, 'locale' | 't'>) {
  const previous = await readCompanionPreviousLibrary();
  const description = [
    t('companion.app.emptyLibrary.kept'), t('companion.app.emptyLibrary.rejoin'), t('companion.app.emptyLibrary.putBack')
  ];
  if (previous) description.push(t('companion.settings.storage.restoreConfirmPrevious', {
    date: previous.savedAt ? formatCompanionTopicDate(previous.savedAt, locale) : '',
    size: formatCompanionLibrarySize(previous.bytes)
  }));
  if (!await requestAppConfirmation({
    confirmLabel: t('companion.app.emptyLibrary.confirm'), description, title: t('companion.app.emptyLibrary.title')
  })) return;
  try {
    await switchToEmptyCompanionLibrary({ close: closeForCompanionLibrarySwitch, hostName, replacePrevious: previous !== null });
  } catch (error) {
    console.error('[companion] could not switch to an empty library', error);
    failCompanionLibrarySwitch(t('companion.app.libraryFailed.message'));
  }
}

/** Shown when the library on this phone cannot be upgraded or opened. */
export function CompanionLibraryFailureSurface({ library, onRetry, reason }: {
  library: CompanionUnopenedLibrary;
  onRetry(): void;
  reason: string;
}) {
  const localization = useLocalization();
  const { t } = localization;
  const [copied, setCopied] = useState(false);
  const retry: StartupSurfaceAction = { label: t('companion.app.retry'), onClick: onRetry, variant: 'emphasis' };
  if (library.newerVersion) {
    return <StartupSurface actions={[retry]} model={createStartupErrorSurfaceModel({
      message: t('companion.app.libraryNewer.message'), title: t('companion.app.libraryNewer.title') })} />;
  }
  const canStartEmpty = supportsCompanionBackupRestore();
  // This failure already has its own explanation, because retrying cannot fix it.
  const message = t(isOriginalDataProtectionError(reason)
    ? 'shared.startup.originalDataProtection' : 'companion.app.libraryFailed.message');
  const actions: StartupSurfaceAction[] = [{
    label: t(copied ? 'companion.sync.diagnostics.copied' : 'shared.startup.copyDiagnostics'),
    onClick: () => void copyDiagnostics(reason).then(() => setCopied(true), () => setCopied(false))
  }];
  if (canStartEmpty) {
    actions.push({ label: t('companion.app.emptyLibrary.open'), onClick: () => void startWithEmptyLibrary(library.hostName, localization) });
  }
  return <StartupSurface actions={[...actions, retry]} model={{
    ...createStartupErrorSurfaceModel({ message, title: t('companion.app.libraryFailed.title') }),
    details: [...(canStartEmpty ? [t('companion.app.libraryFailed.emptyHint')] : []), t('companion.app.libraryFailed.keepApp')]
  }} />;
}
