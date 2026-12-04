import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';

const support = vi.hoisted(() => ({ run: vi.fn(), emit: () => {} }));
vi.mock('../../../../shared/platform/supportLog/desktopSupportLog', () => ({
  runDesktopSupportLogAction: support.run,
  subscribeDesktopSupportLogChanged: (listener: () => void) => { support.emit = listener; return () => {}; }
}));

import { LocalizationProvider } from '../../../../shared/localization/LocalizationProvider';
import { AppTooltipProvider } from '../../../../shared/ui/Tooltip';

import { SettingsLogRow } from './SettingsLogRow';

afterEach(() => { cleanup(); vi.useRealTimers(); });

it('counts elapsed seconds without re-reading and re-reads when the recording ends', async () => {
  vi.useFakeTimers();
  support.run.mockResolvedValue({ phase: 'recording', startedAt: Date.now() });
  render(<LocalizationProvider><AppTooltipProvider><SettingsLogRow /></AppTooltipProvider></LocalizationProvider>);
  await act(async () => { await vi.advanceTimersByTimeAsync(65_000); });
  expect(screen.getByText('01:05')).toBeTruthy();
  expect(support.run).toHaveBeenCalledTimes(1);
  support.run.mockResolvedValue({ phase: 'ready' });
  await act(async () => { support.emit(); });
  expect(support.run).toHaveBeenCalledTimes(2);
  expect(screen.queryByText('01:05')).toBeNull();
});
