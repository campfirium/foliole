import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';

const fixture = vi.hoisted(() => ({ run: vi.fn(), status: {
  automatic: true, observationThreshold: 30, usedBytes: 4096, eligibleBytes: 2048, lastObservationDay: null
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
  fireEvent.click(await screen.findByRole('button', { name: 'Days unused before deletion 30 days' }));
  const dialog = await screen.findByRole('dialog');
  fireEvent.click(within(dialog).getByRole('radio', { name: 'Custom days' }));
  const input = within(dialog).getByRole('textbox', { name: 'Days unused before deletion' });
  fireEvent.change(input, { target: { value: '0' } });
  fireEvent.click(within(dialog).getByRole('button', { name: 'Done' }));
  expect(within(dialog).getByRole('alert')).toBeInTheDocument();
  expect(fixture.run).toHaveBeenCalledTimes(1);
  fireEvent.change(input, { target: { value: '45' } });
  fireEvent.click(within(dialog).getByRole('button', { name: 'Done' }));
  await waitFor(() => expect(fixture.run).toHaveBeenCalledWith({ action: 'configure', settings: { automatic: true, observationThreshold: 45 } }));
  expect(await screen.findByRole('button', { name: 'Days unused before deletion 45 days' })).toBeInTheDocument();
  view.unmount();
});

it('offers only automatic deletion settings and storage used on mobile', async () => {
  const view = render(<SettingsAttachmentStorageSection mobile />);
  expect(await screen.findByText('Attachments that stay unused long enough are deleted permanently.')).toBeInTheDocument();
  expect(screen.getByText('Storage used')).toBeInTheDocument();
  expect(screen.getByText('4.0 KB')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /clean|trash|delete/i })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('switch', { name: 'Automatic cleanup' }));
  await waitFor(() => expect(fixture.run).toHaveBeenCalledWith({ action: 'configure', settings: { automatic: false, observationThreshold: 30 } }));
  expect(fixture.run.mock.calls.map(([request]) => request.action)).toEqual(['status', 'configure']);
  view.unmount();
});

it('offers touch choices without opening a keyboard and discards an unconfirmed change', async () => {
  render(<SettingsAttachmentStorageSection mobile />);
  const open = await screen.findByRole('button', { name: 'Days unused before deletion 30 days' });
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
  expect(await screen.findByRole('button', { name: 'Days unused before deletion 60 days' })).toBeInTheDocument();
});

it('leaves per-file cleanup to Manage Attachments on desktop', async () => {
  const view = render(<SettingsAttachmentStorageSection />);
  expect(await screen.findByRole('button', { name: 'Manage attachments…' })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /clean|trash/i })).not.toBeInTheDocument();
  view.unmount();
});
