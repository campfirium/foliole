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

import {
  createEnabledReadwiseConfig,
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
  const onRunSync = vi.fn().mockResolvedValue(createReadwiseImportRunResult());
  const config = input.config ?? createDefaultReadwiseReaderConfig();

  render(
    <LocalizationProvider>
      <SettingsReadwiseReaderContent
        config={config}
        onChangePolicy={onChangePolicy}
        onRunSync={onRunSync}
        onSave={onSave}
        policy={input.policy ?? createDefaultReadwiseAutoImportPolicy()}
        {...(input.readwiseSourceMode ? { readwiseSourceMode: input.readwiseSourceMode } : {})}
      />
    </LocalizationProvider>
  );
  return { onChangePolicy, onRunSync, onSave };
}

it('runs manual Readwise sync with the current config and saves nothing', async () => {
  const { onRunSync, onSave } = renderReadwiseSettingsHarness({
    config: createEnabledReadwiseConfig(), readwiseSourceMode: 'api'
  });

  fireEvent.click(screen.getByRole('button', { name: 'Sync now' }));

  await waitFor(() => {
    expect(onRunSync).toHaveBeenCalledTimes(1);
  });
  expect(screen.queryByRole('dialog', { name: 'Readwise import preview' })).not.toBeInTheDocument();
  expect(onRunSync).toHaveBeenCalledWith(createEnabledReadwiseConfig());
  expect(onSave).not.toHaveBeenCalled();
  expect(screen.getByText('Readwise sync completed.')).toBeInTheDocument();
});
