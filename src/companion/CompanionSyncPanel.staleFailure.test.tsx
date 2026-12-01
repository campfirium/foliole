import { screen } from '@testing-library/react';
import type { ComponentProps } from 'react';
import { expect, it, vi } from 'vitest';

import { renderWithLocalization } from '../shared/localization/testLocalization';

import { CompanionSyncPanel } from './CompanionSyncPanel';
import { createActions, getWorkspaceSyncMock, resetSyncActionMocks } from './companionWorkspaceSyncActions.testSupport';

vi.mock('../shared/platform/companion/sync/companionWebDavRelayStore', () => ({
  loadCompanionWebDavRelay: vi.fn().mockResolvedValue(null),
  loadCompanionWebDavStatus: vi.fn().mockResolvedValue(null),
  subscribeCompanionWebDavRelay: () => () => undefined
}));

async function failManualSyncWithoutPeer() {
  resetSyncActionMocks();
  getWorkspaceSyncMock().resolveReachableCompanionWorkspaceSyncEndpoints
    .mockRejectedValueOnce(new Error('discovery_no_devices'));
  const { actions, callbacks } = createActions();
  await expect(actions.pullFromDesktop('http://desktop:38641')).rejects.toThrow();
  return callbacks.setManualSyncAction.mock.lastCall![0];
}

function panel(overrides: Partial<ComponentProps<typeof CompanionSyncPanel>>) {
  return <CompanionSyncPanel
    bootstrapState={{ booted_at: '', database_path: null, database_ready: true,
      device_id: 'device-1', runtime_kind: 'ios-capacitor' }}
    discoveries={[]} endpointUrl="http://desktop:38641" error={null} joinRequest={null} joinStatus="idle"
    lastSyncedAt={null} rememberedTargets={[]} syncConflictCount={0} syncEvents={[]} syncProgress={null}
    syncGroup={{ created_at: '', devices: [], display_name: 'Studio', group_id: 'group-1',
      local_device_identity_key: 'device-1' }}
    onCancelJoin={vi.fn()} onClearError={vi.fn()} onCreateGroup={vi.fn()} onDiscover={vi.fn()}
    onLeaveSyncGroup={vi.fn()} onOpenSettingsPage={vi.fn()} onPull={vi.fn()}
    onRemoveRememberedTarget={vi.fn()} onRequestJoin={vi.fn()} onSaveEndpoint={vi.fn()}
    page="sync" status="idle" {...overrides} />;
}

const failure = () => screen.queryByTestId('companion-sync-action-failed');

it('keeps the failed action cause until a later sync supersedes it', async () => {
  const manualSyncAction = await failManualSyncWithoutPeer();
  const before = new Date(Date.now() - 60_000).toISOString();
  const view = renderWithLocalization(panel({ manualSyncAction, error: 'discovery_no_devices', lastSyncedAt: before }));
  const cause = failure()!.textContent;

  // A later round clears the shared error; the failed action still says why it failed.
  view.rerender(panel({ manualSyncAction, lastSyncedAt: before }));
  expect(failure()!.textContent).toBe(cause);

  view.rerender(panel({ manualSyncAction, lastSyncedAt: before, status: 'syncing' }));
  expect(failure()).not.toBeInTheDocument();

  view.rerender(panel({ manualSyncAction, lastSyncedAt: new Date(Date.now() + 1000).toISOString() }));
  expect(failure()).not.toBeInTheDocument();
});
