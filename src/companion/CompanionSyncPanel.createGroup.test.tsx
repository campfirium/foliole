import { fireEvent, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';

import { renderWithLocalization } from '../shared/localization/testLocalization';

import { CompanionSyncPanel } from './CompanionSyncPanel';

it('offers to create a group next to connecting when this phone is in none', () => {
  const onCreateGroup = vi.fn(async () => undefined);
  const onDiscover = vi.fn(async () => undefined);
  renderWithLocalization(<CompanionSyncPanel
    bootstrapState={{ booted_at: '', database_path: null, database_ready: true, device_id: 'device-1',
      runtime_kind: 'ios-capacitor' }}
    discoveries={[]} endpointUrl={null} error={null} joinRequest={null} joinStatus="idle" lastSyncedAt={null}
    rememberedTargets={[]} syncConflictCount={0} syncEvents={[]} syncProgress={null} syncGroup={null}
    onCancelJoin={vi.fn()} onClearError={vi.fn()} onCreateGroup={onCreateGroup} onDiscover={onDiscover}
    onLeaveSyncGroup={vi.fn()} onOpenSettingsPage={vi.fn()} onPull={vi.fn()} onRemoveRememberedTarget={vi.fn()}
    onRequestJoin={vi.fn()} onSaveEndpoint={vi.fn()} page="sync" status="idle" />);

  fireEvent.click(screen.getByTestId('companion-sync-create'));

  expect(onCreateGroup).toHaveBeenCalledOnce();
  expect(onDiscover).not.toHaveBeenCalled();
});
