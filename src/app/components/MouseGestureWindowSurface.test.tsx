import { fireEvent, render, screen } from '@testing-library/react';
import { createPortal } from 'react-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { MouseGestureSettingsProvider } from '../../features/settings/context/MouseGestureSettingsProvider';
import { APP_COMMAND_IDS } from '../../shared/commands/ids';
import { PublicCommandProvider } from '../../shared/commands/publicCommandContext';
import { APP_SETTINGS_STORAGE_KEYS } from '../../shared/config/appSettings';
import { LocalizationProvider } from '../../shared/localization/LocalizationProvider';

import { FolderListMouseGestureSurface } from './FolderListMouseGestureSurface';
import { MouseGestureWindowSurface } from './MouseGestureWindowSurface';

function renderWindow() {
  const openMenu = vi.fn();
  const runCommand = vi.fn();
  render(
    <LocalizationProvider>
      <PublicCommandProvider items={[]} runCommand={runCommand}>
        <MouseGestureSettingsProvider>
          <MouseGestureWindowSurface className="" style={{}}>
            <button onContextMenu={(event) => openMenu(event.clientX, event.clientY)}>Row</button>
            <FolderListMouseGestureSurface surfaceRef={{ current: null }}>List</FolderListMouseGestureSurface>
            <div role="dialog">Dialog</div>
            {createPortal(<div>Portal</div>, document.body)}
          </MouseGestureWindowSurface>
        </MouseGestureSettingsProvider>
      </PublicCommandProvider>
    </LocalizationProvider>
  );
  return { openMenu, runCommand };
}

const down = (target: Element) => fireEvent.mouseDown(target, { button: 2, buttons: 2, clientX: 80, clientY: 80 });
const menuEvent = (target: Element) => fireEvent.contextMenu(target, { button: 2, clientX: 80, clientY: 80 });

function dragRight(target: Element) {
  down(target);
  fireEvent.mouseMove(window, { button: 2, buttons: 2, clientX: 120, clientY: 80 });
  fireEvent.mouseUp(window, { button: 2, buttons: 0, clientX: 120, clientY: 80 });
}

describe('MouseGestureWindowSurface', () => {
  beforeEach(() => window.localStorage.clear());

  it('opens an area menu once, after release, when contextmenu arrives with the press', () => {
    const { openMenu } = renderWindow();
    const row = screen.getByRole('button', { name: 'Row' });
    down(row);
    menuEvent(row);
    expect(openMenu).not.toHaveBeenCalled();
    fireEvent.mouseUp(window, { button: 2, clientX: 80, clientY: 80 });
    expect(openMenu.mock.calls).toEqual([[80, 80]]);
  });

  it('opens an area menu once when contextmenu arrives after release', () => {
    const { openMenu } = renderWindow();
    const row = screen.getByRole('button', { name: 'Row' });
    down(row);
    fireEvent.mouseUp(window, { button: 2, clientX: 80, clientY: 80 });
    menuEvent(row);
    expect(openMenu).toHaveBeenCalledTimes(1);
  });

  it.each(['Row', 'List'])('runs one command for a gesture from %s and opens no menu where it ends', (name) => {
    const { openMenu, runCommand } = renderWindow();
    dragRight(screen.getByText(name));
    menuEvent(screen.getByText('Row'));
    expect(runCommand.mock.calls).toEqual([[APP_COMMAND_IDS.goForward]]);
    expect(openMenu).not.toHaveBeenCalled();
  });

  it.each(['Dialog', 'Portal'])('takes no gesture from %s', (name) => {
    const { runCommand } = renderWindow();
    dragRight(screen.getByText(name));
    expect(runCommand).not.toHaveBeenCalled();
  });

  it('leaves the right-click menu alone when gestures are off', () => {
    window.localStorage.setItem(APP_SETTINGS_STORAGE_KEYS.mouseGesturesEnabled, 'false');
    const { openMenu, runCommand } = renderWindow();
    const row = screen.getByText('Row');
    down(row);
    menuEvent(row);
    expect(openMenu).toHaveBeenCalledTimes(1);
    dragRight(row);
    expect(runCommand).not.toHaveBeenCalled();
  });
});
