import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';

import { LocalizationProvider, useTranslation } from '../../shared/localization/LocalizationProvider';

const runtime = vi.hoisted(() => ({
  activate: vi.fn(), changed: null as null | (() => void), confirm: vi.fn(), load: vi.fn(), preview: vi.fn(), start: vi.fn()
}));
vi.mock('../../shared/platform/desktopSyncGroupRuntimeRepository', () => ({
  onDesktopSyncGroupOverviewChanged: (handler: () => void) => { runtime.changed = handler; return () => undefined; }
}));
vi.mock('../../shared/platform/import/readwiseHostAssignmentRuntimeRepository', () => ({
  activateReadwiseOnThisHostInRuntime: runtime.activate,
  loadReadwiseHostAssignmentFromRuntime: runtime.load
}));
vi.mock('../../shared/platform/import/readwiseSourceCutoverRuntimeRepository', () => ({
  previewReadwiseSourceCutoverInRuntime: runtime.preview
}));
vi.mock('../../shared/ui', async (importOriginal) => ({
  ...await importOriginal<typeof import('../../shared/ui')>(), requestAppConfirmation: runtime.confirm
}));

import { ReadwiseApiMigrationAction } from './ReadwiseApiMigrationAction';
import { requestReadwiseApiMigration } from './readwiseApiMigrationRequest';
import { useReadwiseEnableOwnership } from './useReadwiseEnableOwnership';

const IDLE = { handoff_pending: false, is_active: false };
const WAITING = 'Waiting for the other computer to stop importing. Open Foliole on that computer.';
const READY = 'This device now handles importing. You can enable API mode.';
const SETTLING = 'The sync group’s settings haven’t reached this device yet. Enable API mode after sync finishes.';
const FAILED = 'The switch did not complete. Try again.';

function preview(status: string, counts: { topics?: number; unrecognized?: number } = {}) {
  return { completed_count: 0, error_reason: null, phase: null, status, topic_count: counts.topics ?? 0,
    total_count: null, unrecognized_topic_count: counts.unrecognized ?? 0 };
}

function Probe() {
  const t = useTranslation();
  const ownership = useReadwiseEnableOwnership();
  return <ReadwiseApiMigrationAction connected onCancel={vi.fn()} ownership={ownership.status}
    onMigrate={() => void requestReadwiseApiMigration({ beforeStart: vi.fn(), ownership, start: runtime.start, t })} />;
}

function clickEnable() {
  render(<LocalizationProvider><Probe /></LocalizationProvider>);
  fireEvent.click(screen.getByRole('button', { name: 'Enable API mode…' }));
}

beforeEach(() => {
  Object.values(runtime).forEach((value) => { if (typeof value === 'function' && 'mockReset' in value) value.mockReset(); });
  runtime.load.mockResolvedValue(IDLE);
  runtime.start.mockResolvedValue(undefined);
  runtime.confirm.mockResolvedValue(true);
});

it('takes over importing first and then continues without a second click', async () => {
  runtime.preview.mockResolvedValueOnce(preview('not_active_host')).mockResolvedValue(preview('ready'));
  runtime.activate.mockResolvedValue({ handoff_pending: false, is_active: true });
  clickEnable();
  await waitFor(() => expect(runtime.start).toHaveBeenCalledOnce());
  expect(screen.queryByRole('status')).not.toBeInTheDocument();
});

it('waits for the other computer, then lets the user enable instead of enabling by itself', async () => {
  runtime.preview.mockResolvedValue(preview('not_active_host'));
  runtime.activate.mockResolvedValue({ handoff_pending: true, handoff_waiting_for: 'device', is_active: false });
  clickEnable();
  expect(await screen.findByText(WAITING)).toBeInTheDocument();
  runtime.load.mockResolvedValue({ handoff_pending: false, is_active: true });
  act(() => runtime.changed?.());
  expect(await screen.findByText(READY)).toBeInTheDocument();
  expect(runtime.start).not.toHaveBeenCalled();
});

it.each([
  ['the pending switch waits for settings', () => runtime.activate.mockResolvedValue(
    { handoff_pending: true, handoff_waiting_for: 'settings', is_active: false })],
  ['a merged group is still settling', () => runtime.activate.mockRejectedValue(
    new Error('Error invoking remote method: readwise_group_setup_settling'))]
])('asks to finish syncing first when %s', async (_case, arrange) => {
  runtime.preview.mockResolvedValue(preview('not_active_host'));
  arrange();
  clickEnable();
  expect(await screen.findByText(SETTLING)).toBeInTheDocument();
  expect(runtime.start).not.toHaveBeenCalled();
});

it('says so when the switch fails right away or while waiting', async () => {
  runtime.preview.mockResolvedValue(preview('not_active_host'));
  runtime.activate.mockRejectedValueOnce(new Error('sync_protocol_incompatible'));
  clickEnable();
  expect(await screen.findByText(FAILED)).toBeInTheDocument();
  runtime.activate.mockResolvedValue({ handoff_pending: true, handoff_waiting_for: 'device', is_active: false });
  fireEvent.click(screen.getByRole('button', { name: 'Enable API mode…' }));
  expect(await screen.findByText(WAITING)).toBeInTheDocument();
  act(() => runtime.changed?.());
  expect(await screen.findByText(FAILED)).toBeInTheDocument();
});

it('shows a wait that was already running when settings open', async () => {
  runtime.load.mockResolvedValue({ handoff_pending: true, handoff_waiting_for: 'device', is_active: false });
  render(<LocalizationProvider><Probe /></LocalizationProvider>);
  expect(await screen.findByText(WAITING)).toBeInTheDocument();
});

it('explains unrecognized Topics even when none were imported on this computer', async () => {
  runtime.preview.mockResolvedValue(preview('ready', { unrecognized: 35 }));
  runtime.confirm.mockResolvedValue(false);
  clickEnable();
  await waitFor(() => expect(runtime.confirm).toHaveBeenCalledOnce());
  expect(runtime.confirm.mock.calls[0]![0].description).toEqual([
    expect.stringContaining('at least 35 earlier Topics'), expect.stringContaining('on another computer')
  ]);
  expect(runtime.start).not.toHaveBeenCalled();
});

it('leaves the group’s import computer alone when the user declines', async () => {
  runtime.preview.mockResolvedValue(preview('not_active_host', { unrecognized: 35 }));
  runtime.confirm.mockResolvedValue(false);
  clickEnable();
  await waitFor(() => expect(runtime.confirm).toHaveBeenCalledOnce());
  await waitFor(() => expect(screen.getByRole('button', { name: 'Enable API mode…' })).toBeEnabled());
  expect(runtime.activate).not.toHaveBeenCalled();
  expect(runtime.start).not.toHaveBeenCalled();
});

it('takes over after one confirmation', async () => {
  runtime.preview.mockResolvedValueOnce(preview('not_active_host', { unrecognized: 35 }))
    .mockResolvedValue(preview('ready', { topics: 2 }));
  runtime.activate.mockResolvedValue({ handoff_pending: false, is_active: true });
  clickEnable();
  await waitFor(() => expect(runtime.start).toHaveBeenCalledWith(2));
  expect(runtime.confirm).toHaveBeenCalledOnce();
  expect(runtime.confirm.mock.invocationCallOrder[0]!).toBeLessThan(runtime.activate.mock.invocationCallOrder[0]!);
});

it('keeps showing an earlier wait when the user declines a second request', async () => {
  runtime.load.mockResolvedValue({ handoff_pending: true, handoff_waiting_for: 'device', is_active: false });
  runtime.preview.mockResolvedValue(preview('not_active_host', { unrecognized: 35 }));
  runtime.confirm.mockResolvedValue(false);
  render(<LocalizationProvider><Probe /></LocalizationProvider>);
  expect(await screen.findByText(WAITING)).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Enable API mode…' }));
  await waitFor(() => expect(runtime.confirm).toHaveBeenCalledOnce());
  expect(await screen.findByText(WAITING)).toBeInTheDocument();
});
