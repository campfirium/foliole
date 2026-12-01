import { createContext, useContext } from 'react';

import { useTranslation } from '../shared/localization/LocalizationProvider';

import { CompanionMenuRow } from './CompanionMenuSheet';
import { resolveCompanionWorkspaceSyncEndpoint } from './companionWorkspaceSyncEndpoint';
import type { useCompanionWorkspaceSync } from './useCompanionWorkspaceSync';

export const CompanionSyncMenuContext = createContext<ReturnType<typeof useCompanionWorkspaceSync> | null>(null);

/** Manual sync in the page menu; absent until this device knows a computer to sync with. */
export function CompanionSyncMenuRow() {
  const workspaceSync = useContext(CompanionSyncMenuContext);
  const t = useTranslation();
  const endpointUrl = workspaceSync ? resolveCompanionWorkspaceSyncEndpoint(workspaceSync.state) : null;
  if (!workspaceSync || !endpointUrl) return null;
  const syncing = workspaceSync.status === 'syncing';
  return <CompanionMenuRow disabled={syncing} label={t('companion.settings.sync.title')}
    {...(syncing ? { status: t('companion.browse.syncing') } : {})}
    onSelect={() => { void workspaceSync.pullFromDesktop(endpointUrl); }} />;
}
