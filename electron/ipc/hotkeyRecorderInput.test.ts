import { EventEmitter } from 'node:events';

import { describe, expect, it, vi } from 'vitest';

vi.mock('electron', () => ({
  ipcMain: {
    on: vi.fn()
  }
}));

import { bindHotkeyRecorderInput, forwardWebviewEscape } from './hotkeyRecorderInput.js';

function createWindow() {
  const window = new EventEmitter() as EventEmitter & {
    webContents: EventEmitter & { send: ReturnType<typeof vi.fn> };
  };
  window.webContents = new EventEmitter() as EventEmitter & { send: ReturnType<typeof vi.fn> };
  window.webContents.send = vi.fn();
  return window;
}

function emitInput(window: ReturnType<typeof createWindow>, input: Record<string, unknown>) {
  const event = { preventDefault: vi.fn() };
  window.webContents.emit('before-input-event', event, {
    alt: false,
    code: '',
    control: false,
    key: '',
    meta: false,
    shift: false,
    type: 'keyDown',
    ...input
  });
  return event;
}

describe('bindHotkeyRecorderInput command shortcuts', () => {
  it('leaves formal command shortcuts to the configured native menu and renderer map', () => {
    const window = createWindow();
    bindHotkeyRecorderInput(window as unknown as Parameters<typeof bindHotkeyRecorderInput>[0]);

    const importFileEvent = emitInput(window, { control: true, key: 'o' });
    const clipboardEvent = emitInput(window, { alt: true, control: true, key: 'v' });
    const undoEvent = emitInput(window, { control: true, key: 'z' });
    const redoShiftEvent = emitInput(window, { control: true, key: 'z', shift: true });
    const redoYEvent = emitInput(window, { control: true, key: 'y' });

    expect(importFileEvent.preventDefault).not.toHaveBeenCalled();
    expect(clipboardEvent.preventDefault).not.toHaveBeenCalled();
    expect(undoEvent.preventDefault).not.toHaveBeenCalled();
    expect(redoShiftEvent.preventDefault).not.toHaveBeenCalled();
    expect(redoYEvent.preventDefault).not.toHaveBeenCalled();
    expect(window.webContents.send).not.toHaveBeenCalled();
  });

  it('forwards physical Ctrl+M without consuming it so PDF focus has a renderer fallback', () => {
    const window = createWindow();
    bindHotkeyRecorderInput(window as unknown as Parameters<typeof bindHotkeyRecorderInput>[0]);

    const event = emitInput(window, { code: 'KeyM', control: true, key: 'Enter' });

    expect(event.preventDefault).not.toHaveBeenCalled();
    expect(window.webContents.send).toHaveBeenCalledWith(
      'foliole:native-keyboard-input',
      expect.objectContaining({ code: 'KeyM', controlKey: true, key: 'Enter' })
    );
  });

  it('dispatches Ctrl+M through the enabled native menu projection when PDF owns focus', () => {
    const window = createWindow();
    const canDispatchMenuAccelerator = vi.fn(() => true);
    bindHotkeyRecorderInput(
      window as unknown as Parameters<typeof bindHotkeyRecorderInput>[0],
      canDispatchMenuAccelerator
    );

    const event = emitInput(window, { code: 'KeyM', control: true, key: 'Enter' });

    expect(canDispatchMenuAccelerator).toHaveBeenCalledWith('nodes.enterPriorityMode', 'Control+M');
    expect(event.preventDefault).toHaveBeenCalledTimes(1);
    expect(window.webContents.send).toHaveBeenCalledWith(
      'foliole:native-menu-command',
      { commandId: 'nodes.enterPriorityMode' }
    );
  });

  it('leaves unrelated shortcuts on the normal page path', () => {
    const window = createWindow();
    bindHotkeyRecorderInput(window as unknown as Parameters<typeof bindHotkeyRecorderInput>[0]);

    const event = emitInput(window, { control: true, key: 'f' });

    expect(event.preventDefault).not.toHaveBeenCalled();
    expect(window.webContents.send).not.toHaveBeenCalled();
  });
});

describe('forwardWebviewEscape', () => {
  function createContents(type: string) {
    const host = { isDestroyed: () => false, send: vi.fn() };
    const contents = Object.assign(new EventEmitter(), { getType: () => type, hostWebContents: host });
    forwardWebviewEscape(contents as unknown as Parameters<typeof forwardWebviewEscape>[0]);
    return { contents, host };
  }

  it('hands Escape pressed inside a web page to the window around it', () => {
    const { contents, host } = createContents('webview');
    contents.emit('before-input-event', {}, { key: 'Escape', type: 'keyDown' });
    expect(host.send).toHaveBeenCalledTimes(1);
    expect(host.send).toHaveBeenCalledWith('foliole:native-keyboard-input', expect.objectContaining({ key: 'Escape' }));
  });

  it('keeps other keys, key releases and input method cancellation in the web page', () => {
    const { contents, host } = createContents('webview');
    contents.emit('before-input-event', {}, { key: 'a', type: 'keyDown' });
    contents.emit('before-input-event', {}, { key: 'Escape', type: 'keyUp' });
    contents.emit('before-input-event', {}, { isComposing: true, key: 'Escape', type: 'keyDown' });
    expect(host.send).not.toHaveBeenCalled();
  });

  it('ignores windows that are not embedded web pages', () => {
    expect(createContents('window').contents.listenerCount('before-input-event')).toBe(0);
  });
});
