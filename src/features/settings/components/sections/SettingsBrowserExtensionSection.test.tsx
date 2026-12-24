import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';

const repository = vi.hoisted(() => ({ load: vi.fn(), remove: vi.fn(), setEnabled: vi.fn() }));
vi.mock('../../../../shared/platform/desktop/browserClipperRepository', () => ({ getBrowserClipperRepository: () => repository }));

import { renderWithLocalization } from '../../../../shared/localization/testLocalization';

import { SettingsBrowserExtensionSection } from './SettingsBrowserExtensionSection';

const connection = { browser: 'Chrome', connectedAt: '2026-12-24T03:00:00.000Z', extensionId: 'abc', id: 'one', official: true };
const state = (part: object = {}) => ({ connections: [], enabled: false, listening: false, ...part });

beforeEach(() => {
  vi.resetAllMocks();
  repository.load.mockResolvedValue(state());
});

it('turns the extension on and reports ports taken by other apps', async () => {
  repository.setEnabled.mockResolvedValue(state({ enabled: true }));
  renderWithLocalization(<SettingsBrowserExtensionSection />);
  const toggle = await screen.findByRole('switch', { name: 'Browser extension' });
  await waitFor(() => expect(toggle).toBeEnabled());
  expect(toggle).not.toBeChecked();

  fireEvent.click(toggle);
  await waitFor(() => expect(toggle).toBeChecked());
  expect(repository.setEnabled).toHaveBeenCalledWith(true);
  expect(screen.getByRole('alert')).toHaveTextContent('other apps are using its ports');
});

it('shows a browser allowed while the window was in the background, and disconnects it', async () => {
  repository.load.mockResolvedValueOnce(state({ enabled: true, listening: true }));
  renderWithLocalization(<SettingsBrowserExtensionSection />);
  await waitFor(() => expect(screen.getByRole('switch')).toBeChecked());
  expect(screen.queryByRole('button', { name: 'Disconnect' })).not.toBeInTheDocument();

  repository.load.mockResolvedValue(state({ connections: [connection, { ...connection, id: 'two', official: false }], enabled: true, listening: true }));
  fireEvent.focus(window);
  expect(await screen.findByText('Foliole extension in Chrome')).toBeVisible();
  expect(screen.getByText(/Extension ID: abc/)).toBeVisible();

  repository.remove.mockResolvedValue(state({ enabled: true, listening: true }));
  fireEvent.click(screen.getAllByRole('button', { name: 'Disconnect' })[0]!);
  await waitFor(() => expect(screen.queryByText('Foliole extension in Chrome')).not.toBeInTheDocument());
  expect(repository.remove).toHaveBeenCalledWith('one');
});
