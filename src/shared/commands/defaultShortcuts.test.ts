import { describe, expect, it } from 'vitest';

import { DEFAULT_APP_COMMAND_SHORTCUTS, getPlatformDefaultCommandShortcuts } from './defaultShortcuts';
import { APP_COMMAND_IDS } from './ids';
import { matchesShortcutSet } from './shortcuts';

function keyEvent(init: KeyboardEventInit) {
  const code = init.code || (init.altKey && /^[a-z]$/i.test(init.key ?? '')
    ? `Key${init.key?.toUpperCase()}`
    : undefined);
  return new KeyboardEvent('keydown', { ...init, ...(code ? { code } : {}) });
}

it('uses an explicit Apple-native default table on macOS', () => {
  const macShortcuts = getPlatformDefaultCommandShortcuts('MacIntel');

  expect(matchesShortcutSet(
    keyEvent({ key: 'n', metaKey: true }),
    macShortcuts[APP_COMMAND_IDS.createTopic]
  )).toBe(true);
  expect(matchesShortcutSet(
    keyEvent({ key: 'n', ctrlKey: true }),
    macShortcuts[APP_COMMAND_IDS.createTopic]
  )).toBe(false);
  expect(matchesShortcutSet(
    keyEvent({ key: 'o', metaKey: true }),
    macShortcuts[APP_COMMAND_IDS.openLocalFile]
  )).toBe(true);
  expect(macShortcuts[APP_COMMAND_IDS.importSingleFile]).toBeUndefined();
  expect(macShortcuts[APP_COMMAND_IDS.openCommandPalette]).toEqual({
    primary: { key: 'p', metaKey: true, shiftKey: true }
  });
  expect(macShortcuts[APP_COMMAND_IDS.openWorkspaceSearch]).toEqual({
    primary: { key: 'f', metaKey: true, shiftKey: true }
  });
  expect(macShortcuts[APP_COMMAND_IDS.createFolder]).toEqual({
    primary: { key: 'n', metaKey: true, shiftKey: true }
  });
  expect(macShortcuts[APP_COMMAND_IDS.renameNode]).toEqual({ primary: { key: 'F2' } });
  expect(macShortcuts[APP_COMMAND_IDS.copyNodeLink]).toEqual({ primary: { key: 'c', metaKey: true, shiftKey: true } });
  expect(macShortcuts[APP_COMMAND_IDS.enterPriorityMode]).toEqual({ primary: { key: 'm', ctrlKey: true } });
  expect(macShortcuts[APP_COMMAND_IDS.createSelectionHighlight]).toEqual({ primary: { key: 'z', altKey: true } });
  expect(macShortcuts[APP_COMMAND_IDS.createSelectionCloze]).toEqual({ primary: { key: 'x', altKey: true } });
  expect(macShortcuts[APP_COMMAND_IDS.addSelectionNote]).toEqual({
    primary: { key: 'a', metaKey: true, shiftKey: true }
  });
  expect(macShortcuts[APP_COMMAND_IDS.deleteReviewSourceTopic]).toEqual({
    primary: { key: 't', altKey: true }
  });
  expect(macShortcuts[APP_COMMAND_IDS.toggleImmersiveMode]).toBeUndefined();
});

it('maps all four application navigation commands to platform defaults', () => {
  const mac = getPlatformDefaultCommandShortcuts('MacIntel');
  const windows = getPlatformDefaultCommandShortcuts('Win32');
  expect(mac[APP_COMMAND_IDS.goBack]).toEqual({ primary: { key: 'ArrowLeft', metaKey: true } });
  expect(mac[APP_COMMAND_IDS.goForward]).toEqual({ primary: { key: 'ArrowRight', metaKey: true } });
  expect(mac[APP_COMMAND_IDS.goParent]).toEqual({ primary: { key: 'ArrowUp', metaKey: true } });
  expect(mac[APP_COMMAND_IDS.goToLastChild]).toEqual({ primary: { key: 'ArrowDown', metaKey: true } });
  expect(windows[APP_COMMAND_IDS.goBack]).toEqual({ primary: { altKey: true, key: 'ArrowLeft' } });
  expect(windows[APP_COMMAND_IDS.goForward]).toEqual({ primary: { altKey: true, key: 'ArrowRight' } });
  expect(windows[APP_COMMAND_IDS.goParent]).toEqual({ primary: { ctrlKey: true, key: 'ArrowUp' } });
  expect(windows[APP_COMMAND_IDS.goToLastChild]).toEqual({ primary: { ctrlKey: true, key: 'ArrowDown' } });
});

it('maps Flow, Feed and Main to Cmd+1/2/3 on macOS and Ctrl+1/2/3 elsewhere', () => {
  const mac = getPlatformDefaultCommandShortcuts({ includeBrowserReservedShortcuts: true, platform: 'MacIntel' });
  const windows = getPlatformDefaultCommandShortcuts({ includeBrowserReservedShortcuts: true, platform: 'Win32' });
  const ids = [APP_COMMAND_IDS.goToFlow, APP_COMMAND_IDS.goToFeed, APP_COMMAND_IDS.goToMain];
  ids.forEach((id, index) => {
    const key = String(index + 1);
    expect(mac[id]).toEqual({ primary: { key, metaKey: true } });
    expect(windows[id]).toEqual({ primary: { key, ctrlKey: true } });
  });
});

it('leaves the go-to number keys to the browser outside the desktop app', () => {
  const web = getPlatformDefaultCommandShortcuts({ includeBrowserReservedShortcuts: false, platform: 'Win32' });
  expect(web[APP_COMMAND_IDS.goToFlow]).toBeUndefined();
  expect(web[APP_COMMAND_IDS.goToFeed]).toBeUndefined();
  expect(web[APP_COMMAND_IDS.goToMain]).toBeUndefined();
});

it('uses the host-specific global capture default in the unified shortcut map', () => {
  expect(getPlatformDefaultCommandShortcuts('MacIntel')[APP_COMMAND_IDS.globalCaptureToInbox]).toEqual({
    primary: { key: 'a', altKey: true }
  });
  expect(getPlatformDefaultCommandShortcuts('Win32')[APP_COMMAND_IDS.globalCaptureToInbox]).toEqual({
    primary: { key: 'c', altKey: true, shiftKey: true }
  });
});

it('keeps only standard undo and redo defaults on macOS', () => {
  const macShortcuts = getPlatformDefaultCommandShortcuts('MacIntel');

  expect(macShortcuts[APP_COMMAND_IDS.undo]).toEqual({ primary: { key: 'z', metaKey: true } });
  expect(macShortcuts[APP_COMMAND_IDS.redo]).toEqual({
    primary: { key: 'z', metaKey: true, shiftKey: true }
  });
});

it('uses standard focused-content sizing shortcuts on macOS and Windows', () => {
  const mac = getPlatformDefaultCommandShortcuts('MacIntel');
  const windows = getPlatformDefaultCommandShortcuts('Win32');
  expect(matchesShortcutSet(keyEvent({ key: '=', metaKey: true }), mac[APP_COMMAND_IDS.increaseContentRegionScale])).toBe(true);
  expect(matchesShortcutSet(keyEvent({ key: '+', metaKey: true, shiftKey: true }), mac[APP_COMMAND_IDS.increaseContentRegionScale])).toBe(true);
  expect(matchesShortcutSet(keyEvent({ key: '-', ctrlKey: true }), windows[APP_COMMAND_IDS.decreaseContentRegionScale])).toBe(true);
  expect(matchesShortcutSet(keyEvent({ key: '0', ctrlKey: true }), windows[APP_COMMAND_IDS.resetContentRegionScale])).toBe(true);
});

it('leaves the Windows and Linux default table unchanged', () => {
  expect(getPlatformDefaultCommandShortcuts({
    includeBrowserReservedShortcuts: true,
    platform: 'Win32'
  })).toEqual(DEFAULT_APP_COMMAND_SHORTCUTS);
  expect(getPlatformDefaultCommandShortcuts({
    includeBrowserReservedShortcuts: true,
    platform: 'Linux x86_64'
  })).toEqual(DEFAULT_APP_COMMAND_SHORTCUTS);
});

describe('default command shortcuts', () => {
  it('keeps priority mode available on Windows and macOS modifiers', () => {
    const shortcuts = DEFAULT_APP_COMMAND_SHORTCUTS[APP_COMMAND_IDS.enterPriorityMode];

    expect(matchesShortcutSet(keyEvent({ key: 'm', ctrlKey: true }), shortcuts)).toBe(true);
    expect(matchesShortcutSet(keyEvent({ key: 'm', metaKey: true }), shortcuts)).toBe(true);
  });

  it('keeps DevTools available on Windows and macOS modifiers', () => {
    const shortcuts = DEFAULT_APP_COMMAND_SHORTCUTS[APP_COMMAND_IDS.toggleDevTools];

    expect(matchesShortcutSet(keyEvent({ key: 'i', ctrlKey: true, shiftKey: true }), shortcuts)).toBe(true);
    expect(matchesShortcutSet(keyEvent({ key: 'i', metaKey: true, altKey: true }), shortcuts)).toBe(true);
  });

  it('registers create commands on the Windows default shortcut set', () => {
    expect(matchesShortcutSet(
      keyEvent({ key: 'f', ctrlKey: true, altKey: true }),
      DEFAULT_APP_COMMAND_SHORTCUTS[APP_COMMAND_IDS.createFolder]
    )).toBe(true);
    expect(matchesShortcutSet(
      keyEvent({ key: 'n', ctrlKey: true }),
      DEFAULT_APP_COMMAND_SHORTCUTS[APP_COMMAND_IDS.createTopic]
    )).toBe(true);
    expect(matchesShortcutSet(
      keyEvent({ key: 'n', ctrlKey: true, altKey: true }),
      DEFAULT_APP_COMMAND_SHORTCUTS[APP_COMMAND_IDS.createItem]
    )).toBe(true);
    expect(matchesShortcutSet(
      keyEvent({ key: 'i', metaKey: true, altKey: true }),
      DEFAULT_APP_COMMAND_SHORTCUTS[APP_COMMAND_IDS.createItem]
    )).toBe(false);
  });

  it('registers import commands on the Windows default shortcut set', () => {
    expect(matchesShortcutSet(
      keyEvent({ key: 'o', ctrlKey: true }),
      DEFAULT_APP_COMMAND_SHORTCUTS[APP_COMMAND_IDS.importSingleFile]
    )).toBe(true);
    expect(matchesShortcutSet(
      keyEvent({ key: 'v', ctrlKey: true, altKey: true }),
      DEFAULT_APP_COMMAND_SHORTCUTS[APP_COMMAND_IDS.clipboardImport]
    )).toBe(true);
  });
});

describe('workspace default command shortcuts', () => {
  it('registers toggle list on left bracket with modifier fallbacks', () => {
    const shortcuts = DEFAULT_APP_COMMAND_SHORTCUTS[APP_COMMAND_IDS.toggleList];

    expect(matchesShortcutSet(keyEvent({ key: '[' }), shortcuts)).toBe(true);
    expect(matchesShortcutSet(keyEvent({ key: 'l', ctrlKey: true, shiftKey: true }), shortcuts)).toBe(true);
  });

  it('registers bracket sidebar shortcuts', () => {
    expect(matchesShortcutSet(keyEvent({ key: ']' }), DEFAULT_APP_COMMAND_SHORTCUTS[APP_COMMAND_IDS.toggleRightSidebar])).toBe(true);
    expect(matchesShortcutSet(keyEvent({ key: '\\' }), DEFAULT_APP_COMMAND_SHORTCUTS[APP_COMMAND_IDS.toggleBothSidebars])).toBe(true);
    expect(matchesShortcutSet(keyEvent({ key: '\\', ctrlKey: true }), DEFAULT_APP_COMMAND_SHORTCUTS[APP_COMMAND_IDS.toggleBothSidebars])).toBe(false);
  });

  it('registers the single-key sidebar shortcuts on macOS too', () => {
    const mac = getPlatformDefaultCommandShortcuts('MacIntel');

    expect(matchesShortcutSet(keyEvent({ key: '[' }), mac[APP_COMMAND_IDS.toggleList])).toBe(true);
    expect(matchesShortcutSet(keyEvent({ key: ']' }), mac[APP_COMMAND_IDS.toggleRightSidebar])).toBe(true);
    expect(matchesShortcutSet(keyEvent({ key: '\\' }), mac[APP_COMMAND_IDS.toggleBothSidebars])).toBe(true);
    expect(matchesShortcutSet(keyEvent({ key: '\\', metaKey: true }), mac[APP_COMMAND_IDS.toggleBothSidebars])).toBe(false);
  });

  it('registers editor display mode on Ctrl or Cmd backslash', () => {
    const shortcuts = DEFAULT_APP_COMMAND_SHORTCUTS[APP_COMMAND_IDS.toggleEditorDisplayMode];

    expect(matchesShortcutSet(keyEvent({ key: '\\', ctrlKey: true }), shortcuts)).toBe(true);
    expect(matchesShortcutSet(keyEvent({ key: '\\', metaKey: true }), shortcuts)).toBe(true);
  });

  it('registers rename on F2', () => {
    expect(matchesShortcutSet(keyEvent({ key: 'F2' }), DEFAULT_APP_COMMAND_SHORTCUTS[APP_COMMAND_IDS.renameNode])).toBe(true);
  });

  it('registers review entry on Alt R with F1 as the auxiliary entry', () => {
    const shortcuts = DEFAULT_APP_COMMAND_SHORTCUTS[APP_COMMAND_IDS.startStudyMode];

    expect(matchesShortcutSet(keyEvent({ key: 'r', altKey: true }), shortcuts)).toBe(true);
    expect(matchesShortcutSet(keyEvent({ key: 'F1' }), shortcuts)).toBe(true);
  });
});

describe('review default command shortcuts', () => {
  it('registers reading review defaults without consuming QWE navigation keys', () => {
    expect(matchesShortcutSet(keyEvent({ key: 'q' }), DEFAULT_APP_COMMAND_SHORTCUTS[APP_COMMAND_IDS.readingReviewSoon])).toBe(false);
    expect(matchesShortcutSet(keyEvent({ key: '1' }), DEFAULT_APP_COMMAND_SHORTCUTS[APP_COMMAND_IDS.readingReviewSoon])).toBe(true);
    expect(matchesShortcutSet(keyEvent({ key: 'q' }), DEFAULT_APP_COMMAND_SHORTCUTS[APP_COMMAND_IDS.readingReviewLater])).toBe(false);
    expect(matchesShortcutSet(keyEvent({ key: '2' }), DEFAULT_APP_COMMAND_SHORTCUTS[APP_COMMAND_IDS.readingReviewLater])).toBe(true);
    expect(matchesShortcutSet(keyEvent({ key: 'j', ctrlKey: true }), DEFAULT_APP_COMMAND_SHORTCUTS[APP_COMMAND_IDS.readingReviewPostpone])).toBe(true);
    expect(matchesShortcutSet(keyEvent({ key: 'j', metaKey: true }), DEFAULT_APP_COMMAND_SHORTCUTS[APP_COMMAND_IDS.readingReviewPostpone])).toBe(true);
    expect(matchesShortcutSet(keyEvent({ key: 'w' }), DEFAULT_APP_COMMAND_SHORTCUTS[APP_COMMAND_IDS.readingReviewRead])).toBe(false);
    expect(matchesShortcutSet(keyEvent({ key: 'f' }), DEFAULT_APP_COMMAND_SHORTCUTS[APP_COMMAND_IDS.readingReviewRead])).toBe(true);
    expect(matchesShortcutSet(keyEvent({ key: '3' }), DEFAULT_APP_COMMAND_SHORTCUTS[APP_COMMAND_IDS.readingReviewRead])).toBe(true);
    expect(matchesShortcutSet(keyEvent({ key: ' ' }), DEFAULT_APP_COMMAND_SHORTCUTS[APP_COMMAND_IDS.readingReviewRead])).toBe(false);
    expect(matchesShortcutSet(keyEvent({ key: ' ' }), DEFAULT_APP_COMMAND_SHORTCUTS[APP_COMMAND_IDS.reviewScrollReadingDown])).toBe(true);
    expect(matchesShortcutSet(keyEvent({ key: ' ', shiftKey: true }), DEFAULT_APP_COMMAND_SHORTCUTS[APP_COMMAND_IDS.reviewScrollReadingUp])).toBe(true);
    expect(matchesShortcutSet(keyEvent({ key: 'e' }), DEFAULT_APP_COMMAND_SHORTCUTS[APP_COMMAND_IDS.readingReviewDismiss])).toBe(false);
    expect(matchesShortcutSet(keyEvent({ key: '4' }), DEFAULT_APP_COMMAND_SHORTCUTS[APP_COMMAND_IDS.readingReviewDismiss])).toBe(true);
    expect(matchesShortcutSet(keyEvent({ key: 'r' }), DEFAULT_APP_COMMAND_SHORTCUTS[APP_COMMAND_IDS.readingReviewDismiss])).toBe(true);
  });

  it('registers review game navigation defaults', () => {
    const cases = [
      ['w', APP_COMMAND_IDS.reviewNavigateParent],
      ['a', APP_COMMAND_IDS.reviewNavigateBack],
      ['s', APP_COMMAND_IDS.reviewNavigateDown],
      ['d', APP_COMMAND_IDS.reviewNavigateForward],
      ['q', APP_COMMAND_IDS.reviewNavigatePreviousSibling],
      ['e', APP_COMMAND_IDS.reviewNavigateNextSibling]
    ] as const;
    expect(cases.every(([key, id]) => matchesShortcutSet(keyEvent({ key }), DEFAULT_APP_COMMAND_SHORTCUTS[id]))).toBe(true);
    expect(matchesShortcutSet(keyEvent({ key: 't', altKey: true }), DEFAULT_APP_COMMAND_SHORTCUTS[APP_COMMAND_IDS.deleteReviewSourceTopic])).toBe(true);
  });
});

it('keeps F as the primary review action while Space stays free', () => {
  const revealShortcuts = DEFAULT_APP_COMMAND_SHORTCUTS[APP_COMMAND_IDS.revealReviewAnswer];
  const goodShortcuts = DEFAULT_APP_COMMAND_SHORTCUTS[APP_COMMAND_IDS.gradeReviewGood];

  expect(matchesShortcutSet(keyEvent({ key: 'f' }), revealShortcuts)).toBe(true);
  expect(matchesShortcutSet(keyEvent({ key: 'Enter' }), revealShortcuts)).toBe(false);
  expect(matchesShortcutSet(keyEvent({ key: ' ' }), revealShortcuts)).toBe(false);
  expect(matchesShortcutSet(keyEvent({ key: 'f' }), goodShortcuts)).toBe(true);
  expect(matchesShortcutSet(keyEvent({ key: '3' }), goodShortcuts)).toBe(true);
  expect(matchesShortcutSet(keyEvent({ key: ' ' }), goodShortcuts)).toBe(false);
});

it('registers app undo and redo without editor-only modifiers', () => {
  expect(matchesShortcutSet(keyEvent({ key: 'z', ctrlKey: true }), DEFAULT_APP_COMMAND_SHORTCUTS[APP_COMMAND_IDS.undo])).toBe(true);
  expect(matchesShortcutSet(keyEvent({ key: 'z', metaKey: true }), DEFAULT_APP_COMMAND_SHORTCUTS[APP_COMMAND_IDS.undo])).toBe(true);
  expect(matchesShortcutSet(keyEvent({ key: 'z', ctrlKey: true, shiftKey: true }), DEFAULT_APP_COMMAND_SHORTCUTS[APP_COMMAND_IDS.redo])).toBe(true);
  expect(matchesShortcutSet(keyEvent({ key: 'y', ctrlKey: true }), DEFAULT_APP_COMMAND_SHORTCUTS[APP_COMMAND_IDS.redo])).toBe(true);
});

it('registers core selection annotation shortcuts on Alt Z, Alt X, and Alt A', () => {
  const cases = [['z', APP_COMMAND_IDS.createSelectionHighlight], ['x', APP_COMMAND_IDS.createSelectionCloze], ['a', APP_COMMAND_IDS.addSelectionNote]] as const;
  expect(cases.every(([key, id]) => matchesShortcutSet(keyEvent({ key, altKey: true }), DEFAULT_APP_COMMAND_SHORTCUTS[id]))).toBe(true);
});
