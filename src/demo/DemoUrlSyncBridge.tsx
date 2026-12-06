import { useEffect } from 'react';

import { useLocalization } from '../shared/localization/LocalizationProvider';
import { getExternalFolderRuntimeProvider } from '../shared/platform/externalFolderRuntime';
import { useWorkspaceStore } from '../store/workspaceStore';

import { DEMO_SAMPLE_FOLDER_ID } from './demoExternalSampleFolder';
import { syncDemoUrlToNode } from './demoUrlSync';
import { syncDemoWorkspaceSnapshotLocale } from './demoWorkspaceReset';

export function DemoUrlSyncBridge() {
  const { languagePreference, locale } = useLocalization();
  const activeNodeId = useWorkspaceStore((state) => state.activeNodeId);

  useEffect(() => {
    syncDemoUrlToNode(activeNodeId, languagePreference, locale);
    syncDemoWorkspaceSnapshotLocale();
    void getExternalFolderRuntimeProvider().rebuildIndex(DEMO_SAMPLE_FOLDER_ID);
  }, [activeNodeId, languagePreference, locale]);

  return null;
}
