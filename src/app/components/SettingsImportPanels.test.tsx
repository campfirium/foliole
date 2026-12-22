import { screen, waitFor } from '@testing-library/react';
import { expect, it, vi } from 'vitest';

import { createDefaultImportManagerSettings } from '../../../lib/core/import/importManagerSettings';
import { renderWithLocalization } from '../../shared/localization/testLocalization';

const watchedBindings = vi.hoisted(() => ({ load: vi.fn() }));

vi.mock('../../shared/platform/import/watchedFolderRuntimeRepository', async (importOriginal) => ({
  ...await importOriginal<typeof import('../../shared/platform/import/watchedFolderRuntimeRepository')>(),
  loadWatchedFolderBindingsFromRuntime: watchedBindings.load
}));

import { SettingsImportManagementContent } from './SettingsImportManagementContent';

it('shows watched folders directly in settings', () => {
  watchedBindings.load.mockResolvedValue({ bindings: [], merged_local_rule_ids: [],
    current_host_name: '', current_device_identity_key: null });
  const settings = createDefaultImportManagerSettings();

  renderWithLocalization(
    <SettingsImportManagementContent
      onChange={() => undefined}
      onChangeAction={() => undefined}
      onChangeTitleStrategy={() => undefined}
      onChooseHighlightFolder={() => undefined}
      onChoosePrimaryFolder={() => undefined}
      onCloseSettings={() => undefined}
      onCopySource={() => undefined}
      onDeleteSource={() => undefined}
      onDisableKeepImport={() => undefined}
      onPreviewKeepImport={() => undefined}
      sources={settings.sources}
      titleStrategy={settings.titleStrategy}
    />
  );

  expect(screen.getByText('Watched folders')).toBeInTheDocument();
  expect(screen.getByRole('table', { name: 'Watched folders' })).toBeInTheDocument();
  expect(screen.getByText('Original')).toBeInTheDocument();
  expect(screen.getByText('Highlight')).toBeInTheDocument();
  expect(screen.getByText('Handling')).toBeInTheDocument();
  expect(screen.getAllByRole('button', { name: /Original folder/ }).length).toBeGreaterThan(0);
  expect(screen.getAllByRole('button', { name: /Preview/ }).length).toBeGreaterThan(0);
});

it('shows a merged local watched source only through its selected workgroup source', async () => {
  watchedBindings.load.mockResolvedValue({ bindings: [],
    merged_local_rule_ids: ['draft-import-source-102'],
    current_host_name: 'Mac', current_device_identity_key: 'mac' });
  const settings = createDefaultImportManagerSettings();

  renderWithLocalization(
    <SettingsImportManagementContent
      onChange={() => undefined}
      onChangeAction={() => undefined}
      onChangeTitleStrategy={() => undefined}
      onChooseHighlightFolder={() => undefined}
      onChoosePrimaryFolder={() => undefined}
      onCloseSettings={() => undefined}
      onCopySource={() => undefined}
      onDeleteSource={() => undefined}
      onDisableKeepImport={() => undefined}
      onPreviewKeepImport={() => undefined}
      sources={settings.sources}
      titleStrategy={settings.titleStrategy}
    />
  );

  await waitFor(() => expect(screen.getAllByRole('button', { name: /Original folder/ })).toHaveLength(1));
});
