import { act, fireEvent, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { APP_COMMAND_IDS } from '../../shared/commands/ids';
import { renderWithLocalization } from '../../shared/localization/testLocalization';

import { EditorContextMenu } from './EditorContextMenu';
import { closeImmersiveAide, isImmersiveAideOpen, openImmersiveAide, setImmersiveReadingActive } from './immersiveAidePanel';
import { handleImmersiveKeydown } from './immersiveReadingKeydown';
import type { ImmersiveKeydownSource } from './immersiveReadingKeydownTypes';
import type { ImmersiveShortcutMap } from './immersiveReadingShortcuts';
import { readReadingParagraphContext } from './workspaceRightSidebarAssistantSend';

afterEach(() => {
  act(() => setImmersiveReadingActive(false));
  closeImmersiveAide();
});

function press(init: KeyboardEventInit & { target?: EventTarget }, options: { readingShortcuts?: ImmersiveShortcutMap } = {}) {
  const event = new KeyboardEvent('keydown', { cancelable: true, ...init });
  if (init.target) Object.defineProperty(event, 'target', { value: init.target });
  const focus = vi.fn();
  const toggleImmersiveReading = vi.fn();
  handleImmersiveKeydown({
    canToggleImmersiveMode: true,
    event,
    getReadingSelection: () => null,
    isImmersiveEditing: false,
    markNextProgrammaticScroll: vi.fn(),
    props: { editorAdapterRef: { current: { focus } }, isImmersiveMode: true } as unknown as ImmersiveKeydownSource,
    ...(options.readingShortcuts ? { readingShortcuts: options.readingShortcuts } : {}),
    setIsImmersiveEditing: vi.fn(),
    setIsShortcutsOverlayOpen: vi.fn(),
    setReadingSelection: vi.fn(),
    toggleImmersiveReading,
    toggleShortcuts: undefined
  });
  return { event, focus, toggleImmersiveReading };
}

describe('reading mode Aide key', () => {
  it('opens and closes Aide with the default A key', () => {
    setImmersiveReadingActive(true);
    expect(press({ key: 'a' }).event.defaultPrevented).toBe(true);
    expect(isImmersiveAideOpen()).toBe(true);
    press({ key: 'a' });
    expect(isImmersiveAideOpen()).toBe(false);
  });

  it('follows a rebound Aide key', () => {
    setImmersiveReadingActive(true);
    const shortcuts = { [APP_COMMAND_IDS.immersiveToggleAide]: { primary: { key: 'i' } } };
    expect(press({ key: 'a' }, { readingShortcuts: shortcuts }).event.defaultPrevented).toBe(false);
    press({ key: 'i' }, { readingShortcuts: shortcuts });
    expect(isImmersiveAideOpen()).toBe(true);
  });

  it('closes Aide on Esc and returns to the text before leaving reading mode', () => {
    setImmersiveReadingActive(true);
    openImmersiveAide();
    const input = document.createElement('textarea');
    document.body.append(input);
    const first = press({ key: 'Escape', target: input });
    expect(isImmersiveAideOpen()).toBe(false);
    expect(first.focus).toHaveBeenCalled();
    expect(first.toggleImmersiveReading).not.toHaveBeenCalled();
    expect(press({ key: 'Escape' }).toggleImmersiveReading).toHaveBeenCalled();
    input.remove();
  });

  it('leaves Aide open when Esc closes one of its menus', () => {
    setImmersiveReadingActive(true);
    openImmersiveAide();
    const menu = document.createElement('div');
    menu.setAttribute('role', 'listbox');
    const option = document.createElement('div');
    menu.append(option);
    document.body.append(menu);
    const result = press({ key: 'Escape', target: option });
    expect(isImmersiveAideOpen()).toBe(true);
    expect(result.toggleImmersiveReading).not.toHaveBeenCalled();
    menu.remove();
  });

  it('closes Aide when reading mode ends', () => {
    setImmersiveReadingActive(true);
    openImmersiveAide();
    setImmersiveReadingActive(false);
    expect(isImmersiveAideOpen()).toBe(false);
  });
});

describe('reading mode Aide context', () => {
  it('quotes the paragraph under the reading guide when nothing is selected', () => {
    const content = 'First paragraph.\n\nSecond paragraph here.\n\nThird.';
    const caret = content.indexOf('paragraph here');
    const context = readReadingParagraphContext({
      getContent: () => content,
      getSelection: () => ({ from: caret, to: caret })
    });
    expect(context?.text).toBe('Second paragraph here.');
    expect(context?.ranges).toEqual([{ from: content.indexOf('Second'), to: content.indexOf('Second') + 'Second paragraph here.'.length }]);
  });
});

describe('selection toolbar Aide entry', () => {
  function renderToolbar(onClose = vi.fn()) {
    renderWithLocalization(
      <EditorContextMenu
        kind="selection"
        left={16}
        mode="annotation-toolbar"
        top={24}
        onClose={onClose}
        onCopyImage={vi.fn()}
        onCreateCloze={vi.fn()}
        onCreateClozeFromPayload={vi.fn()}
        onCreateHighlight={vi.fn()}
        onCreateHighlightFromPayload={vi.fn()}
        onCreateNote={vi.fn()}
        onCutImage={vi.fn()}
        onDeleteExistingHighlight={vi.fn()}
        onDeleteImage={vi.fn()}
        onExportImage={vi.fn()}
        onOpenExistingHighlight={vi.fn()}
      />
    );
    return onClose;
  }

  it('is absent outside reading mode', () => {
    renderToolbar();
    expect(screen.queryByRole('button', { name: 'Aide' })).toBeNull();
  });

  it('opens Aide from the toolbar in reading mode', () => {
    setImmersiveReadingActive(true);
    const onClose = renderToolbar();
    fireEvent.click(screen.getByRole('button', { name: 'Aide' }));
    expect(onClose).toHaveBeenCalled();
    expect(isImmersiveAideOpen()).toBe(true);
  });
});
