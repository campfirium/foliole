import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';

const fixture = vi.hoisted(() => ({ run: vi.fn(), status: {
  automatic: true, observationThreshold: 30, usedBytes: 4096, eligibleBytes: 2048,
  trashBytes: 1024, trash: [{ storageKey: 'example.png' }]
} }));
vi.mock('../../../../shared/platform/attachments/attachmentMaintenance', () => ({ runAttachmentMaintenance: fixture.run }));

import { SettingsAttachmentStorageSection } from './SettingsAttachmentStorageSection';

beforeEach(() => {
  fixture.run.mockReset().mockImplementation(async request => {
    if (request.action === 'configure') Object.assign(fixture.status, request.settings);
    return { ...fixture.status };
  });
  Object.assign(fixture.status, { automatic: true, observationThreshold: 30, eligibleBytes: 2048 });
});

it('edits the mobile waiting period in a dialog, rejects invalid input and saves only on confirmation', async () => {
  const view = render(<SettingsAttachmentStorageSection mobile />);
  fireEvent.click(await screen.findByRole('button', { name: 'Days unused before cleanup 30 days' }));
  const dialog = await screen.findByRole('dialog');
  fireEvent.click(within(dialog).getByRole('radio', { name: 'Custom days' }));
  const input = within(dialog).getByRole('textbox', { name: 'Days unused before cleanup' });
  fireEvent.change(input, { target: { value: '0' } });
  fireEvent.click(within(dialog).getByRole('button', { name: 'Done' }));
  expect(within(dialog).getByRole('alert')).toBeInTheDocument();
  expect(fixture.run).toHaveBeenCalledTimes(1);
  fireEvent.change(input, { target: { value: '45' } });
  fireEvent.click(within(dialog).getByRole('button', { name: 'Done' }));
  await waitFor(() => expect(fixture.run).toHaveBeenCalledWith({ action: 'configure', settings: { automatic: true, observationThreshold: 45 } }));
  expect(await screen.findByRole('button', { name: 'Days unused before cleanup 45 days' })).toBeInTheDocument();
  view.unmount();
});

it('keeps moving to trash separate from confirmed permanent deletion', async () => {
  const view = render(<SettingsAttachmentStorageSection mobile />);
  fireEvent.click(await screen.findByRole('button', { name: 'Mark ready to clean' }));
  await waitFor(() => expect(fixture.run).toHaveBeenCalledWith({ action: 'clean' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Clean up' }));
  expect(fixture.run).not.toHaveBeenCalledWith({ action: 'empty-trash' });
  const dialog = await screen.findByRole('dialog');
  expect(dialog).toHaveTextContent(/permanently deletes/);
  fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
  expect(fixture.run).not.toHaveBeenCalledWith({ action: 'empty-trash' });
  view.unmount();
});

it('disables moving attachments when there is no eligible content', async () => {
  fixture.status.eligibleBytes = 0;
  const view = render(<SettingsAttachmentStorageSection mobile />);
  expect(await screen.findByRole('button', { name: 'Mark ready to clean' })).toBeDisabled();
  expect(screen.getByRole('switch', { name: 'Automatic cleanup' })).toBeEnabled();
  view.unmount();
});

it('keeps marking and permanent cleanup distinct when automatic marking is toggled', async () => {
  const view = render(<SettingsAttachmentStorageSection mobile />);
  expect(await screen.findByText('Unused attachments')).toBeInTheDocument();
  expect(screen.getByText('Ready to clean')).toBeInTheDocument();
  expect(screen.queryByText('Trash')).not.toBeInTheDocument();
  expect(screen.getByText('Attachments that stay unused long enough are marked ready to clean automatically.')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('switch', { name: 'Automatic cleanup' }));
  await waitFor(() => expect(screen.getByRole('switch', { name: 'Automatic cleanup' })).not.toBeChecked());
  expect(screen.getByText('Unused attachments')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Mark ready to clean' })).toBeEnabled();
  fireEvent.click(screen.getByRole('button', { name: 'Mark ready to clean' }));
  await waitFor(() => expect(fixture.run).toHaveBeenCalledWith({ action: 'clean' }));
  view.unmount();
});

it('offers touch choices without opening a keyboard and discards an unconfirmed change', async () => {
  render(<SettingsAttachmentStorageSection mobile />);
  const open = await screen.findByRole('button', { name: 'Days unused before cleanup 30 days' });
  fireEvent.click(open);
  const dialog = await screen.findByRole('dialog');
  expect(within(dialog).queryByRole('textbox')).not.toBeInTheDocument();
  expect(within(dialog).getByRole('radio', { name: '30 days' })).toBeChecked();
  fireEvent.click(within(dialog).getByRole('radio', { name: '60 days' }));
  fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
  expect(fixture.run).not.toHaveBeenCalledWith(expect.objectContaining({ action: 'configure' }));
  fireEvent.click(open);
  expect(screen.getByRole('radio', { name: '30 days' })).toBeChecked();
  fireEvent.click(screen.getByRole('radio', { name: '60 days' }));
  fireEvent.click(screen.getByRole('button', { name: 'Done' }));
  await waitFor(() => expect(fixture.run).toHaveBeenCalledWith({ action: 'configure', settings: { automatic: true, observationThreshold: 60 } }));
  expect(await screen.findByRole('button', { name: 'Days unused before cleanup 60 days' })).toBeInTheDocument();
});

it('leaves per-file cleanup to Manage Attachments on desktop', async () => {
  const view = render(<SettingsAttachmentStorageSection />);
  expect(await screen.findByRole('button', { name: 'Manage attachments…' })).toBeInTheDocument();
  expect(screen.queryByText('Unused attachments')).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Mark ready to clean' })).not.toBeInTheDocument();
  expect(screen.queryByText('Ready to clean')).not.toBeInTheDocument();
  view.unmount();
});
