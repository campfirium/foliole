import type { EpubSplitDepth } from '../../../lib/core/import/epub/epubSplitDepth';
import { NATIVE_COMMANDS } from '../../../lib/platform/nativeCommands';

import {
  toRuntimeDirectoryImportResult,
  toRuntimeImportedTextFile,
  toRuntimeTextImportResult,
  type RuntimeDirectoryImportResult,
  type RuntimeImportedTextFile,
  type RuntimeTextImportResult,
  type RuntimeUnsupportedImportFile
} from './importRuntimePayloads';
import { getRuntimeInvoke } from './runtimeInvoke';
import { logRuntimeWarning } from './runtimeLogging';

export type ImportHighlightPolicy = 'adopt' | 'reference_only';
export type ImportNodeTitleStrategy = 'file_name' | 'heading';
type ImportSequentialReadingMode = 'free' | 'sequential';
export interface RuntimeTextImportOptions {
  epubSplitDepth?: EpubSplitDepth;
  filePath?: string;
  sequentialReadingMode?: ImportSequentialReadingMode;
  targetParentNodeId?: string;
  /** The clipboard import downloads this paper's PDF, whatever its size, instead of reading the clipboard. */
  webLinkPdfUrl?: string;
}
export type {
  RuntimeDirectoryImportResult, RuntimeImportedTextFile, RuntimeTextImportResult, RuntimeUnsupportedImportFile
} from './importRuntimePayloads';

function toImportArgs(
  highlightPolicy?: ImportHighlightPolicy,
  titleStrategy?: ImportNodeTitleStrategy,
  options?: RuntimeTextImportOptions
) {
  return {
    ...(options?.epubSplitDepth !== undefined ? { epub_split_depth: options.epubSplitDepth } : {}),
    ...(options?.filePath ? { file_path: options.filePath } : {}),
    ...(highlightPolicy ? { highlight_policy: highlightPolicy } : {}),
    ...(options?.sequentialReadingMode ? { sequential_reading_mode: options.sequentialReadingMode } : {}),
    ...(options?.targetParentNodeId ? { target_parent_node_id: options.targetParentNodeId } : {}),
    ...(titleStrategy ? { title_strategy: titleStrategy } : {}),
    ...(options?.webLinkPdfUrl ? { web_link_pdf_url: options.webLinkPdfUrl } : {})
  };
}

export async function selectRuntimeImportTextFile(
  highlightPolicy?: ImportHighlightPolicy,
  titleStrategy?: ImportNodeTitleStrategy
): Promise<(RuntimeImportedTextFile | RuntimeUnsupportedImportFile)[] | null> {
  const runtimeInvoke = getRuntimeInvoke();
  if (!runtimeInvoke) {
    return null;
  }

  try {
    const result = await runtimeInvoke(NATIVE_COMMANDS.selectImportTextFile, toImportArgs(highlightPolicy, titleStrategy));
    if (result === null) {
      return null;
    }
    const importedFiles = Array.isArray(result) ? result.map(toRuntimeImportedTextFile) : null;
    const importedFile = importedFiles?.length && importedFiles.every((file) => file !== null)
      ? importedFiles as (RuntimeImportedTextFile | RuntimeUnsupportedImportFile)[]
      : null;
    if (!importedFile) {
      logRuntimeWarning('native import file payload invalid', {
        action: 'select_runtime_import_text_file',
        area: 'bridge',
        command: NATIVE_COMMANDS.selectImportTextFile,
        fallback: 'return_null'
      });
    }
    return importedFile;
  } catch (error) {
    logRuntimeWarning('native import file selection failed', {
      action: 'select_runtime_import_text_file',
      area: 'bridge',
      command: NATIVE_COMMANDS.selectImportTextFile,
      fallback: 'rethrow_to_ui',
      error
    });
    throw error;
  }
}

export async function runRuntimeTextFileImport(
  highlightPolicy?: ImportHighlightPolicy,
  titleStrategy?: ImportNodeTitleStrategy,
  options?: RuntimeTextImportOptions
): Promise<RuntimeTextImportResult | null> {
  const runtimeInvoke = getRuntimeInvoke();
  if (!runtimeInvoke) {
    return null;
  }

  try {
    const result = await runtimeInvoke(NATIVE_COMMANDS.runTextFileImport, toImportArgs(highlightPolicy, titleStrategy, options));
    if (result === null) {
      return null;
    }
    const importedFile = toRuntimeTextImportResult(result);
    if (!importedFile) {
      logRuntimeWarning('native text import payload invalid', {
        action: 'run_runtime_text_file_import',
        area: 'bridge',
        command: NATIVE_COMMANDS.runTextFileImport,
        fallback: 'return_null'
      });
    }
    return importedFile;
  } catch (error) {
    logRuntimeWarning('native text import failed', {
      action: 'run_runtime_text_file_import',
      area: 'bridge',
      command: NATIVE_COMMANDS.runTextFileImport,
      fallback: 'rethrow_to_ui',
      error
    });
    throw error;
  }
}

export async function runRuntimeClipboardImport(
  highlightPolicy?: ImportHighlightPolicy,
  titleStrategy?: ImportNodeTitleStrategy,
  options?: Pick<RuntimeTextImportOptions, 'targetParentNodeId' | 'webLinkPdfUrl'>
): Promise<RuntimeTextImportResult | null> {
  const runtimeInvoke = getRuntimeInvoke();
  if (!runtimeInvoke) {
    return null;
  }

  try {
    const result = await runtimeInvoke(NATIVE_COMMANDS.runClipboardImport, toImportArgs(highlightPolicy, titleStrategy, options));
    if (result === null) {
      return null;
    }
    const imported = toRuntimeTextImportResult(result);
    if (!imported) {
      logRuntimeWarning('native clipboard import payload invalid', {
        action: 'run_runtime_clipboard_import',
        area: 'bridge',
        command: NATIVE_COMMANDS.runClipboardImport,
        fallback: 'return_null'
      });
    }
    return imported;
  } catch (error) {
    logRuntimeWarning('native clipboard import failed', {
      action: 'run_runtime_clipboard_import',
      area: 'bridge',
      command: NATIVE_COMMANDS.runClipboardImport,
      fallback: 'rethrow_to_ui',
      error
    });
    throw error;
  }
}

export async function runRuntimeDirectoryImport(titleStrategy?: ImportNodeTitleStrategy): Promise<RuntimeDirectoryImportResult | null> {
  const runtimeInvoke = getRuntimeInvoke();
  if (!runtimeInvoke) {
    return null;
  }

  try {
    const result = await runtimeInvoke(NATIVE_COMMANDS.runDirectoryImport, toImportArgs(undefined, titleStrategy));
    if (result === null) {
      return null;
    }
    const importedDirectory = toRuntimeDirectoryImportResult(result);
    if (!importedDirectory) {
      logRuntimeWarning('native directory import payload invalid', {
        action: 'run_runtime_directory_import',
        area: 'bridge',
        command: NATIVE_COMMANDS.runDirectoryImport,
        fallback: 'return_null'
      });
    }
    return importedDirectory;
  } catch (error) {
    logRuntimeWarning('native directory import failed', {
      action: 'run_runtime_directory_import',
      area: 'bridge',
      command: NATIVE_COMMANDS.runDirectoryImport,
      fallback: 'rethrow_to_ui',
      error
    });
    throw error;
  }
}
