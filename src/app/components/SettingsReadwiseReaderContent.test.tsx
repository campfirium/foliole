import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { expect, it, vi } from 'vitest';

import type { ReadwiseSourceMode } from '../../../lib/core/import/importManagerSettings';
import {
  createDefaultReadwiseAutoImportPolicy,
  type ReadwiseAutoImportPolicy
} from '../../../lib/core/import/readwiseAutoImportPolicy';
import { createDefaultReadwiseReaderConfig } from '../../../lib/core/import/readwiseReaderSettings';
import type { ReadwiseReaderConfig } from '../../../lib/core/import/readwiseReaderSettings';
import { LocalizationProvider } from '../../shared/localization/LocalizationProvider';

import { createReadwiseImportSources } from './importSourceWorkspaceModel';
import {
  createEnabledReadwiseConfig,
  createReadwiseImportPreview,
  createReadwiseImportRunResult
} from './readwiseReaderSettingsTestSupport';
import { SettingsReadwiseReaderContent } from './SettingsReadwiseReaderContent';

function renderReadwiseSettingsHarness(input: {
  config?: ReadwiseReaderConfig;
  policy?: ReadwiseAutoImportPolicy;
  readwiseSourceMode?: ReadwiseSourceMode;
} = {}) {
  const onSave = vi.fn();
  const onChangePolicy = vi.fn();
  const onPreviewSync = vi.fn().mockResolvedValue(createReadwiseImportPreview());
  const onRunSync = vi.fn().mockResolvedValue(createReadwiseImportRunResult());
  const config = input.config ?? createDefaultReadwiseReaderConfig();
  const readwiseSources = createReadwiseImportSources('/Readwise');

  render(
    <LocalizationProvider>
      <SettingsReadwiseReaderContent
        config={config}
        onChangePolicy={onChangePolicy}
        onPreviewSync={onPreviewSync}
        onRunSync={onRunSync}
        onSave={onSave}
        policy={input.policy ?? createDefaultReadwiseAutoImportPolicy()}
        readwiseRootPath="/Readwise"
        {...(input.readwiseSourceMode ? { readwiseSourceMode: input.readwiseSourceMode } : {})}
        readwiseSources={readwiseSources}
      />
    </LocalizationProvider>
  );
  return { onChangePolicy, onPreviewSync, onRunSync, onSave };
}

it('runs manual Readwise sync without opening the preview confirmation', async () => {
  const { onPreviewSync, onRunSync, onSave } = renderReadwiseSettingsHarness({
    config: createEnabledReadwiseConfig(), readwiseSourceMode: 'api'
  });

  fireEvent.click(screen.getByRole('button', { name: 'Sync now' }));

  await waitFor(() => {
    expect(onRunSync).toHaveBeenCalledTimes(1);
  });
  expect(screen.queryByRole('dialog', { name: 'Readwise import preview' })).not.toBeInTheDocument();
  expect(onPreviewSync).not.toHaveBeenCalled();
  expect(onSave).not.toHaveBeenCalled();
  expect(screen.getByText('Readwise sync completed.')).toBeInTheDocument();
});
