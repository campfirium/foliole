// @vitest-environment jsdom
import { render } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';

import * as runtime from '../../../shared/platform/runtime';
import * as operatingSystem from '../../../shared/platform/runtime/operatingSystem';

import { SettingsExternalFoldersWindowsNote } from './SettingsExternalFoldersWindowsNote';

afterEach(() => vi.restoreAllMocks());

it.each([
  ['windows', true],
  ['macos', false]
] as const)('mentions locked parent folders on %s desktop: %s', (platform, shown) => {
  vi.spyOn(runtime, 'isDesktopRuntime').mockReturnValue(true);
  vi.spyOn(operatingSystem, 'resolveRuntimeOperatingSystem').mockReturnValue(platform);

  const view = render(<SettingsExternalFoldersWindowsNote />);

  expect(view.queryByText(/Fully exit Foliole/) !== null).toBe(shown);
});
