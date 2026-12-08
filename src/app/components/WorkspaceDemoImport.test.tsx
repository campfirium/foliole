import { fireEvent, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';

import { createBrowserDemoRuntimeController } from '../../demo/demoRuntimeController';
import { resetDemoWorkspaceSnapshot } from '../../demo/demoWorkspaceReset';
import { INBOX_NODE_ID } from '../../features/nodes/model/specialNodes';
import { APP_COMMAND_IDS } from '../../shared/commands/ids';
import type { Translate } from '../../shared/localization/LocalizationProvider';
import { renderWithLocalization } from '../../shared/localization/testLocalization';
import { installDemoRuntimeController } from '../../shared/platform/runtime/demoRuntime';
import { showAppRuntimeNotice } from '../../shared/ui/AppRuntimeNotice';
import { runDemoCommandPreview } from '../hooks/appPaletteDemoCommand';

import { requestClipboardImport, requestFileImport } from './importActivityRequests';
import { WorkspaceDemoImport } from './WorkspaceDemoImport';

vi.mock('../../shared/ui/AppRuntimeNotice', () => ({ showAppRuntimeNotice: vi.fn() }));

afterEach(() => {
  vi.restoreAllMocks();
  window.localStorage.clear();
});

function directoryFile(path: string, text: string) {
  const file = new File([text], path.split('/').at(-1)!);
  Object.defineProperties(file, { webkitRelativePath: { value: path }, text: { value: async () => text } });
  return file;
}

it('opens a directory from Import Folder and preserves paths when importing into the Demo Inbox', async () => {
  resetDemoWorkspaceSnapshot('/en/demo/');
  const controller = createBrowserDemoRuntimeController();
  installDemoRuntimeController(controller);
  const { container } = renderWithLocalization(<WorkspaceDemoImport />);
  const input = container.querySelector<HTMLInputElement>('input[type="file"]')!;
  const click = vi.spyOn(input, 'click').mockImplementation(() => undefined);
  const translate: Translate = key => key;

  expect(runDemoCommandPreview(APP_COMMAND_IDS.importFolder, translate)).toBe(true);
  expect(click).toHaveBeenCalledOnce();
  expect(input).toHaveAttribute('webkitdirectory');
  fireEvent.change(input, { target: { files: [
    directoryFile('Vault/Area/Nested/notes.md', '# Deep note\n\nDeep text'),
    directoryFile('Vault/Other/notes.txt', 'Other text'),
    directoryFile('Vault/.hidden/secret.md', '# Ignored hidden note'),
    directoryFile('Vault/ignored.png', 'Ignored image')
  ] } });

  await waitFor(() => expect(controller.getState().importedTopicCount).toBe(2));
  const { state } = JSON.parse(window.localStorage.getItem('foliole-workspace-v1')!);
  const nodes = state.nodesById;
  const imported = nodes[nodes[INBOX_NODE_ID].manualChildOrder.at(-1)];
  expect(imported.title).toBe('Imported Markdown');
  const vault = nodes[imported.manualChildOrder[0]];
  expect(vault.title).toBe('Vault');
  const [area, other] = vault.manualChildOrder.map((id: string) => nodes[id]);
  expect(area.title).toBe('Area');
  expect(other.title).toBe('Other');
  const nested = nodes[area.manualChildOrder[0]];
  expect(nested.title).toBe('Nested');
  expect(nodes[nested.manualChildOrder[0]]).toMatchObject({ title: 'Deep note', content: '# Deep note\n\nDeep text' });
  expect(nodes[other.manualChildOrder[0]]).toMatchObject({ title: 'notes', content: 'Other text' });

  requestFileImport();
  expect(click).toHaveBeenCalledTimes(2);
  expect(input).not.toHaveAttribute('webkitdirectory');
});

it('skips a file over 20 MB, shows a notice, and still imports the other picked files', async () => {
  resetDemoWorkspaceSnapshot('/en/demo/');
  const controller = createBrowserDemoRuntimeController();
  installDemoRuntimeController(controller);
  const { container } = renderWithLocalization(<WorkspaceDemoImport />);
  const input = container.querySelector<HTMLInputElement>('input[type="file"]')!;
  const big = new File(['# Big'], 'big.md');
  Object.defineProperty(big, 'size', { value: 21 * 1024 * 1024 });
  const bigText = vi.fn(async () => '# Big');
  Object.defineProperty(big, 'text', { value: bigText });
  const small = new File(['Small text'], 'small.md');
  Object.defineProperty(small, 'text', { value: async () => 'Small text' });
  fireEvent.change(input, { target: { files: [big, small] } });

  await waitFor(() => expect(controller.getState().importedTopicCount).toBe(1));
  expect(bigText).not.toHaveBeenCalled();
  expect(showAppRuntimeNotice).toHaveBeenCalledWith(expect.stringMatching(/too large for the online demo/u), 'error');
});

it('tells the visitor when the browser refuses to read the clipboard or it holds no text', async () => {
  resetDemoWorkspaceSnapshot('/en/demo/');
  installDemoRuntimeController(createBrowserDemoRuntimeController());
  renderWithLocalization(<WorkspaceDemoImport />);
  const readText = vi.fn().mockRejectedValueOnce(new Error('Read permission denied.')).mockResolvedValueOnce('  ');
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { readText } });

  requestClipboardImport();
  await waitFor(() => expect(showAppRuntimeNotice).toHaveBeenCalledWith(expect.stringMatching(/Could not read the clipboard/u), 'error'));
  requestClipboardImport();
  await waitFor(() => expect(showAppRuntimeNotice).toHaveBeenCalledWith('No supported clipboard content found', 'info'));
});
