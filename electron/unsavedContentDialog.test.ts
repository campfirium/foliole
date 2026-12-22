// @vitest-environment node

import { beforeEach, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  focusWindow: vi.fn(),
  getLocale: vi.fn(() => 'en-US'),
  showMessageBox: vi.fn(async () => ({ checkboxChecked: false, response: 1 }))
}));

vi.mock('electron', () => ({ app: { getLocale: mocks.getLocale }, dialog: { showMessageBox: mocks.showMessageBox } }));
vi.mock('./runtimeMainSupport.js', () => ({ focusWindow: mocks.focusWindow }));

import { createUnsavedContentConfirmation, resolveUnsavedContentDialogOptions } from './unsavedContentDialog.js';

beforeEach(() => {
  vi.clearAllMocks();
});

it('says in Simplified Chinese what closing now would lose', () => {
  expect(resolveUnsavedContentDialogOptions('close', 'zh-CN')).toMatchObject({
    buttons: ['不保存并关闭', '返回 Foliole'],
    cancelId: 1,
    defaultId: 1,
    detail: 'Foliole 正在继续保存，存好后会自动关闭。现在关闭会丢失这些修改。',
    message: '还有修改没保存'
  });
});

it.each([
  ['close', 'Close Without Saving', 'will close when it’s done. If you close now'],
  ['quit', 'Quit Without Saving', 'will quit when it’s done. If you quit now'],
  ['restart', 'Restart Without Saving', 'will restart when it’s done. If you restart now']
] as const)('names the %s action it is holding', (action, button, detail) => {
  const options = resolveUnsavedContentDialogOptions(action, 'en-US');
  expect(options.buttons).toEqual([button, 'Return to Foliole']);
  expect(options.detail).toContain(detail);
});

it('asks in the window that holds the changes and can be withdrawn', async () => {
  const window = { isVisible: vi.fn(() => false), show: vi.fn() } as never as Electron.BrowserWindow;
  const { signal } = new AbortController();
  const confirm = createUnsavedContentConfirmation('quit');

  await expect(confirm(window, signal)).resolves.toBe('keep-open');
  expect(window.show).toHaveBeenCalledOnce();
  expect(mocks.showMessageBox).toHaveBeenCalledWith(window, expect.objectContaining({ signal }));

  mocks.showMessageBox.mockResolvedValueOnce({ checkboxChecked: false, response: 0 });
  await expect(confirm(window, signal)).resolves.toBe('discard');
});
