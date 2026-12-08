import { afterEach, describe, expect, it, vi } from 'vitest';

import { APP_COMMAND_IDS } from '../../shared/commands/ids';

import { subscribeDocumentOutlineRequests, type DocumentOutlineRequest } from './documentOutlineRequests';
import { handleImmersiveKeydown } from './immersiveReadingKeydown';
import type { ImmersiveKeydownSource } from './immersiveReadingKeydownTypes';
import type { ImmersiveShortcutMap } from './immersiveReadingShortcuts';

const unsubscribers: Array<() => void> = [];

afterEach(() => {
  unsubscribers.splice(0).forEach((unsubscribe) => unsubscribe());
});

function recordOutlineRequests() {
  const requests: DocumentOutlineRequest[] = [];
  unsubscribers.push(subscribeDocumentOutlineRequests((request) => requests.push(request)));
  return requests;
}

function press(init: KeyboardEventInit, readingShortcuts?: ImmersiveShortcutMap) {
  const event = new KeyboardEvent('keydown', { cancelable: true, ...init });
  handleImmersiveKeydown({
    canToggleImmersiveMode: true,
    event,
    getReadingSelection: () => null,
    isImmersiveEditing: false,
    markNextProgrammaticScroll: vi.fn(),
    props: { editorAdapterRef: { current: null }, isImmersiveMode: true } as unknown as ImmersiveKeydownSource,
    ...(readingShortcuts ? { readingShortcuts } : {}),
    setIsImmersiveEditing: vi.fn(),
    setIsShortcutsOverlayOpen: vi.fn(),
    setReadingSelection: vi.fn(),
    toggleImmersiveReading: vi.fn(),
    toggleShortcuts: undefined
  });
  return event;
}

describe('immersive reading custom shortcuts', () => {
  it('toggles the outline with the default C key when no map is provided', () => {
    const requests = recordOutlineRequests();

    expect(press({ key: 'c' }).defaultPrevented).toBe(true);
    expect(requests).toEqual(['toggle']);
  });

  it('uses a rebound outline key and stops answering the old one', () => {
    const requests = recordOutlineRequests();
    const shortcuts = { [APP_COMMAND_IDS.immersiveToggleOutline]: { primary: { key: 'o' } } };

    expect(press({ key: 'c' }, shortcuts).defaultPrevented).toBe(false);
    expect(press({ key: 'o' }, shortcuts).defaultPrevented).toBe(true);
    expect(requests).toEqual(['toggle']);
  });

  it('accepts a modified shortcut for a reading command', () => {
    const requests = recordOutlineRequests();
    const shortcuts = { [APP_COMMAND_IDS.immersiveToggleOutline]: { primary: { key: 'o', altKey: true } } };

    expect(press({ altKey: true, code: 'KeyO', key: 'ø' }, shortcuts).defaultPrevented).toBe(true);
    expect(requests).toEqual(['toggle']);
  });

  it('leaves a cleared shortcut unbound instead of falling back to the default', () => {
    const requests = recordOutlineRequests();
    const shortcuts = { [APP_COMMAND_IDS.immersiveToggleOutline]: undefined };

    expect(press({ key: 'c' }, shortcuts).defaultPrevented).toBe(false);
    expect(requests).toEqual([]);
  });

  it('moves by paragraph with a rebound J key', () => {
    const requests = recordOutlineRequests();
    const shortcuts = { [APP_COMMAND_IDS.immersiveNextParagraph]: { primary: { key: 'j' } } };

    expect(press({ key: 'j' }, shortcuts).defaultPrevented).toBe(true);
    expect(requests).toEqual(['dismiss']);
  });
});
