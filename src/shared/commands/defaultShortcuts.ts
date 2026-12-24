import { canUseBrowserReservedAppShortcuts } from '../platform/browserReservedShortcuts';
import { usesMacShortcutProjection } from '../platform/runtime/operatingSystem';

import { APP_COMMAND_IDS, type AppCommandId } from './ids';
import { MACOS_DEFAULT_APP_COMMAND_SHORTCUTS } from './macosDefaultShortcuts';
import type { CommandShortcut, CommandShortcutSet } from './types';

export type DefaultCommandShortcuts = Partial<Record<AppCommandId, CommandShortcutSet>>;

export const DEFAULT_APP_COMMAND_SHORTCUTS: DefaultCommandShortcuts = {
  [APP_COMMAND_IDS.toggleCommandPaletteMac]: { primary: { key: 'p', metaKey: true } },
  [APP_COMMAND_IDS.toggleCommandPaletteWin]: { primary: { key: 'p', ctrlKey: true } },
  [APP_COMMAND_IDS.openCommandPalette]: { primary: { key: 'p', ctrlKey: true }, secondary: { key: 'p', metaKey: true } },
  [APP_COMMAND_IDS.openWorkspaceSearch]: { primary: { key: 'k', ctrlKey: true }, secondary: { key: 'k', metaKey: true } },
  [APP_COMMAND_IDS.openMaterialHistory]: { primary: { key: 'h', ctrlKey: true, shiftKey: true } },
  [APP_COMMAND_IDS.closeCommandPalette]: { primary: { key: 'Escape' } },
  [APP_COMMAND_IDS.closeSettings]: { primary: { key: 'Escape' } },
  [APP_COMMAND_IDS.closeContextMenu]: { primary: { key: 'Escape' } },
  [APP_COMMAND_IDS.increaseContentRegionScale]: { primary: { key: '=', ctrlKey: true }, secondary: { key: '+', ctrlKey: true, shiftKey: true } },
  [APP_COMMAND_IDS.decreaseContentRegionScale]: { primary: { key: '-', ctrlKey: true } },
  [APP_COMMAND_IDS.resetContentRegionScale]: { primary: { key: '0', ctrlKey: true } },
  [APP_COMMAND_IDS.undo]: { primary: { key: 'z', ctrlKey: true }, secondary: { key: 'z', metaKey: true } },
  [APP_COMMAND_IDS.redo]: {
    primary: { key: 'z', ctrlKey: true, shiftKey: true },
    secondary: { key: 'y', ctrlKey: true }
  },
  [APP_COMMAND_IDS.goToFlow]: { primary: { key: '1', ctrlKey: true } },
  [APP_COMMAND_IDS.goToFeed]: { primary: { key: '2', ctrlKey: true } },
  [APP_COMMAND_IDS.goToMain]: { primary: { key: '3', ctrlKey: true } },
  [APP_COMMAND_IDS.goBack]: { primary: { key: 'ArrowLeft', altKey: true } },
  [APP_COMMAND_IDS.goForward]: { primary: { key: 'ArrowRight', altKey: true } },
  [APP_COMMAND_IDS.goParent]: { primary: { key: 'ArrowUp', ctrlKey: true } },
  [APP_COMMAND_IDS.goToLastChild]: { primary: { key: 'ArrowDown', ctrlKey: true } },
  [APP_COMMAND_IDS.renameNode]: { primary: { key: 'F2' } },
  [APP_COMMAND_IDS.copyNodeLink]: { primary: { key: 'c', ctrlKey: true, shiftKey: true } },
  [APP_COMMAND_IDS.createFolder]: { primary: { key: 'f', ctrlKey: true, altKey: true }, secondary: { key: 'f', metaKey: true, altKey: true } },
  [APP_COMMAND_IDS.createTopic]: { primary: { key: 'n', ctrlKey: true } },
  [APP_COMMAND_IDS.createItem]: { primary: { key: 'n', ctrlKey: true, altKey: true } },
  [APP_COMMAND_IDS.importSingleFile]: { primary: { key: 'o', ctrlKey: true } },
  [APP_COMMAND_IDS.clipboardImport]: { primary: { key: 'v', ctrlKey: true, altKey: true } },
  [APP_COMMAND_IDS.globalCaptureToInbox]: { primary: { key: 'c', altKey: true, shiftKey: true } },
  [APP_COMMAND_IDS.sendToEdge]: { primary: { key: 'e', ctrlKey: true, shiftKey: true } },
  [APP_COMMAND_IDS.findInTopic]: { primary: { key: 'f', ctrlKey: true }, secondary: { key: 'f', metaKey: true } },
  [APP_COMMAND_IDS.createSelectionHighlight]: { primary: { key: 'z', altKey: true } },
  [APP_COMMAND_IDS.createSelectionCloze]: { primary: { key: 'x', altKey: true } },
  [APP_COMMAND_IDS.addSelectionNote]: { primary: { key: 'a', altKey: true } },
  [APP_COMMAND_IDS.enterPriorityMode]: { primary: { key: 'm', ctrlKey: true }, secondary: { key: 'm', metaKey: true } },
  [APP_COMMAND_IDS.toggleBold]: { primary: { key: 'b', ctrlKey: true } },
  [APP_COMMAND_IDS.toggleItalic]: { primary: { key: 'i', ctrlKey: true } },
  [APP_COMMAND_IDS.toggleEditorDisplayMode]: { primary: { key: '\\', ctrlKey: true }, secondary: { key: '\\', metaKey: true } },
  [APP_COMMAND_IDS.toggleImmersiveMode]: { primary: { key: 'F11' } },
  [APP_COMMAND_IDS.immersiveNextParagraph]: { primary: { key: ' ' }, secondary: { key: 'ArrowDown' } },
  [APP_COMMAND_IDS.immersivePreviousParagraph]: { primary: { key: ' ', shiftKey: true }, secondary: { key: 'ArrowUp' } },
  [APP_COMMAND_IDS.immersiveHighlightParagraph]: { primary: { key: 'h' } },
  [APP_COMMAND_IDS.immersiveCreateNote]: { primary: { key: 'n' } },
  [APP_COMMAND_IDS.immersiveToggleOutline]: { primary: { key: 'c' } },
  [APP_COMMAND_IDS.immersiveToggleAide]: { primary: { key: 'a' } },
  [APP_COMMAND_IDS.feedNextPost]: { primary: { key: 'j' }, secondary: { key: 'ArrowDown' } },
  [APP_COMMAND_IDS.feedPreviousPost]: { primary: { key: 'k' }, secondary: { key: 'ArrowUp' } },
  [APP_COMMAND_IDS.feedNextSource]: { primary: { key: 'j', shiftKey: true } },
  [APP_COMMAND_IDS.feedPreviousSource]: { primary: { key: 'k', shiftKey: true } },
  [APP_COMMAND_IDS.feedAllPosts]: { primary: { key: 'a' } },
  [APP_COMMAND_IDS.feedToggleRead]: { primary: { key: 'm' } },
  [APP_COMMAND_IDS.feedSave]: { primary: { key: 's' } },
  [APP_COMMAND_IDS.feedOpenOriginal]: { primary: { key: 'b' }, secondary: { key: 'v' } },
  [APP_COMMAND_IDS.feedMarkAllRead]: { primary: { key: 'a', shiftKey: true } },
  [APP_COMMAND_IDS.feedMarkBelowRead]: { primary: { key: 'm', shiftKey: true } },
  [APP_COMMAND_IDS.feedSearch]: { primary: { key: '/' } },
  [APP_COMMAND_IDS.feedFetchFullText]: { primary: { key: 'w' } },
  [APP_COMMAND_IDS.feedToggleUnreadOnly]: { primary: { key: 'u' } },
  [APP_COMMAND_IDS.feedRefresh]: { primary: { key: 'r' } },
  [APP_COMMAND_IDS.feedPageDown]: { primary: { key: ' ' } },
  [APP_COMMAND_IDS.feedPageUp]: { primary: { key: ' ', shiftKey: true } },
  [APP_COMMAND_IDS.toggleDevTools]: { primary: { key: 'i', ctrlKey: true, shiftKey: true }, secondary: { key: 'i', metaKey: true, altKey: true } },
  [APP_COMMAND_IDS.toggleList]: {
    primary: { key: '[' },
    secondary: { key: 'l', ctrlKey: true, shiftKey: true }
  },
  [APP_COMMAND_IDS.toggleRightSidebar]: { primary: { key: ']' } },
  [APP_COMMAND_IDS.toggleBothSidebars]: { primary: { key: '\\' } },
  [APP_COMMAND_IDS.startStudyMode]: { primary: { key: 'r', altKey: true }, secondary: { key: 'F1' } },
  [APP_COMMAND_IDS.revealReviewAnswer]: { primary: { key: 'f' } },
  [APP_COMMAND_IDS.gradeReviewAgain]: { primary: { key: '1' } },
  [APP_COMMAND_IDS.gradeReviewHard]: { primary: { key: '2' } },
  [APP_COMMAND_IDS.gradeReviewGood]: { primary: { key: 'f' }, secondary: { key: '3' } },
  [APP_COMMAND_IDS.gradeReviewEasy]: { primary: { key: '4' } },
  [APP_COMMAND_IDS.readingReviewSoon]: { primary: { key: '1' } },
  [APP_COMMAND_IDS.readingReviewLater]: { primary: { key: '2' } },
  [APP_COMMAND_IDS.readingReviewPostpone]: { primary: { key: 'j', ctrlKey: true }, secondary: { key: 'j', metaKey: true } },
  [APP_COMMAND_IDS.readingReviewRead]: { primary: { key: 'f' }, secondary: { key: '3' } },
  [APP_COMMAND_IDS.readingReviewDismiss]: { primary: { key: '4' }, secondary: { key: 'r' } },
  [APP_COMMAND_IDS.reviewScrollReadingDown]: { primary: { key: ' ' } },
  [APP_COMMAND_IDS.reviewScrollReadingUp]: { primary: { key: ' ', shiftKey: true } },
  [APP_COMMAND_IDS.deleteCurrentReviewItem]: { primary: { key: 't' }, secondary: { key: 'Delete' } },
  [APP_COMMAND_IDS.reviewNavigateParent]: { primary: { key: 'w' } },
  [APP_COMMAND_IDS.reviewNavigateBack]: { primary: { key: 'a' } },
  [APP_COMMAND_IDS.reviewNavigateForward]: { primary: { key: 'd' } },
  [APP_COMMAND_IDS.reviewNavigateDown]: { primary: { key: 's' } },
  [APP_COMMAND_IDS.reviewNavigatePreviousSibling]: { primary: { key: 'q' } },
  [APP_COMMAND_IDS.reviewNavigateNextSibling]: { primary: { key: 'e' } },
  [APP_COMMAND_IDS.deleteReviewSourceTopic]: { primary: { key: 't', altKey: true } }
};

const SHORTCUT_SET_SLOTS = ['primary', 'secondary'] as const;

interface PlatformDefaultCommandShortcutOptions {
  includeBrowserReservedShortcuts?: boolean;
  platform?: string;
}

function resolveDefaultShortcutOptions(
  platformOrOptions?: PlatformDefaultCommandShortcutOptions | string
): PlatformDefaultCommandShortcutOptions {
  if (typeof platformOrOptions === 'string') {
    return { platform: platformOrOptions };
  }
  return platformOrOptions ?? {};
}

// Browsers keep F11 (full screen) and Cmd/Ctrl+1…9 (tab switching) for themselves.
const BROWSER_RESERVED_COMMAND_IDS: ReadonlySet<AppCommandId> = new Set([
  APP_COMMAND_IDS.toggleImmersiveMode,
  APP_COMMAND_IDS.goToFlow,
  APP_COMMAND_IDS.goToFeed,
  APP_COMMAND_IDS.goToMain
]);

function shouldKeepDefaultShortcut(commandId: AppCommandId, options: PlatformDefaultCommandShortcutOptions) {
  const includeBrowserReservedShortcuts =
    options.includeBrowserReservedShortcuts ?? canUseBrowserReservedAppShortcuts();
  return !BROWSER_RESERVED_COMMAND_IDS.has(commandId) || includeBrowserReservedShortcuts;
}

function getShortcutSignature(shortcut: CommandShortcut) {
  return [
    `m:${shortcut.metaKey ? 1 : 0}`,
    `c:${shortcut.ctrlKey ? 1 : 0}`,
    `a:${shortcut.altKey ? 1 : 0}`,
    `s:${shortcut.shiftKey ? 1 : 0}`,
    `k:${shortcut.key}`
  ].join('|');
}

export function getPlatformDefaultCommandShortcuts(
  platformOrOptions?: PlatformDefaultCommandShortcutOptions | string
): DefaultCommandShortcuts {
  const options = resolveDefaultShortcutOptions(platformOrOptions);
  const resolved: DefaultCommandShortcuts = {};
  const platformDefaults = usesMacShortcutProjection(options.platform)
    ? MACOS_DEFAULT_APP_COMMAND_SHORTCUTS
    : DEFAULT_APP_COMMAND_SHORTCUTS;
  for (const [commandId, shortcuts] of Object.entries(platformDefaults)) {
    if (!shouldKeepDefaultShortcut(commandId as AppCommandId, options)) {
      continue;
    }
    const nextSet: CommandShortcutSet = {};
    const seen = new Set<string>();
    for (const slot of SHORTCUT_SET_SLOTS) {
      const shortcut = shortcuts?.[slot];
      if (!shortcut) {
        continue;
      }
      const signature = getShortcutSignature(shortcut);
      if (seen.has(signature)) {
        continue;
      }
      seen.add(signature);
      nextSet[slot] = shortcut;
    }
    resolved[commandId as AppCommandId] = nextSet;
  }
  return resolved;
}
