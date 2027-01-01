import { NATIVE_COMMANDS } from '../../lib/platform/nativeCommands.js';

import type { NativeCommandRegistryEntry } from './nativeCommandRegistry.js';

export const NATIVE_IMPORT_FILE_COMMAND_REGISTRY = [
  { command: NATIVE_COMMANDS.openGlobalCapturePanel, route: 'import', capability: 'importMutation' },
  { command: NATIVE_COMMANDS.runClipboardImport, route: 'import', capability: 'importMutation' },
  { command: NATIVE_COMMANDS.runDirectoryImport, route: 'import', capability: 'importMutation' },
  { command: NATIVE_COMMANDS.runTextFileImport, route: 'import', capability: 'importMutation' },
  { command: NATIVE_COMMANDS.pickSuperMemoSource, route: 'import', capability: 'read' },
  { command: NATIVE_COMMANDS.readSuperMemoSource, route: 'import', capability: 'read' },
  { command: NATIVE_COMMANDS.getSuperMemoSourceSelection, route: 'import', capability: 'read' },
  { command: NATIVE_COMMANDS.activateSavedSuperMemoSource, route: 'import', capability: 'importMutation' },
  { command: NATIVE_COMMANDS.clearSuperMemoSourceSelection, route: 'import', capability: 'importMutation' },
  { command: NATIVE_COMMANDS.selectSuperMemoCollection, route: 'import', capability: 'read' },
  { command: NATIVE_COMMANDS.listSuperMemoImports, route: 'import', capability: 'read' },
  { command: NATIVE_COMMANDS.previewSuperMemoAdjustment, route: 'import', capability: 'read' },
  { command: NATIVE_COMMANDS.adjustSuperMemoImport, route: 'import', capability: 'importMutation' },
  { command: NATIVE_COMMANDS.runSuperMemoImport, route: 'import', capability: 'importMutation' },
  { command: NATIVE_COMMANDS.previewSuperMemoImport, route: 'import', capability: 'read' },
  { command: NATIVE_COMMANDS.selectImportDirectory, route: 'import', capability: 'read' },
  { command: NATIVE_COMMANDS.selectImportTextFile, route: 'import', capability: 'read' },
  { command: NATIVE_COMMANDS.loadHighlightImportActionState, route: 'import', capability: 'read' },
  { command: NATIVE_COMMANDS.pickHighlightImportSource, route: 'import', capability: 'read' },
  { command: NATIVE_COMMANDS.previewHighlightImport, route: 'import', capability: 'read' },
  { command: NATIVE_COMMANDS.runHighlightImport, route: 'import', capability: 'importMutation' },
  { command: NATIVE_COMMANDS.releaseHighlightImportSource, route: 'import', capability: 'read' },
  { command: NATIVE_COMMANDS.loadKindleImportBooks, route: 'import', capability: 'read' },
  { command: NATIVE_COMMANDS.runKindleBookImport, route: 'import', capability: 'importMutation' },
  { command: NATIVE_COMMANDS.loadKindleLinkActionState, route: 'import', capability: 'read' },
  { command: NATIVE_COMMANDS.listKindleLinkOriginals, route: 'import', capability: 'read' },
  { command: NATIVE_COMMANDS.previewKindleLink, route: 'import', capability: 'read' },
  { command: NATIVE_COMMANDS.runKindleLink, route: 'import', capability: 'importMutation' },
] as const satisfies readonly NativeCommandRegistryEntry[];
