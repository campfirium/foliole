import fs from 'node:fs/promises';
import path from 'node:path';

import type { ImportSourceKind } from '../../lib/core/import/contract.js';
import { resolveImportFileKind } from '../../lib/core/import/importFileKind.js';
import { resolveLocalImageInboxImportMode, type LocalImageInboxImportMode } from '../import/localImageInboxSource.js';
import { isSameOrNestedPath } from '../libraryPathSafety.js';

type DirectoryImportAdapterId = 'html_directory' | 'markdown_directory' | 'obsidian_vault' | 'text_directory';

export interface ImportSourceDescriptor {
  adapterId: DirectoryImportAdapterId | 'text_file';
  filePath: string;
  kind: ImportSourceKind;
  sourceName: string;
}

export interface DirectoryImportSourceDescriptor extends ImportSourceDescriptor {
  adapterId: DirectoryImportAdapterId;
  importMode?: LocalImageInboxImportMode;
  mtimeMs: number;
  sizeBytes: number;
}

const HTML_EXTENSIONS = new Set(['.htm', '.html']);
const MARKDOWN_EXTENSIONS = new Set(['.md', '.markdown']);
const EPUB_EXTENSIONS = new Set(['.epub']);
const PDF_EXTENSIONS = new Set(['.pdf']);
const TEXT_EXTENSIONS = new Set(['.txt']);
const SKIPPED_DIRECTORY_NAMES = new Set(['.git', '.obsidian', 'node_modules']);

// Images, styles and scripts sit beside the Markdown and HTML files that use them; they are not documents to import.
const PAGE_ASSET_EXTENSIONS = new Set(['.css', '.js', '.map', '.woff', '.woff2', '.ttf', '.otf', '.ico']);

function isCompanionFile(entryName: string) {
  return entryName.startsWith('.') || PAGE_ASSET_EXTENSIONS.has(path.extname(entryName).toLowerCase()) ||
    resolveLocalImageInboxImportMode(entryName) !== null;
}

export const MANAGED_INBOX_SUPPORTED_KINDS: ImportSourceKind[] = ['epub', 'html', 'markdown', 'pdf', 'text'];

function resolveDirectoryAdapter(
  rootIsObsidianVault: boolean,
  extension: string,
  supportedKinds: ReadonlySet<ImportSourceKind>
): DirectoryImportAdapterId | null {
  if (EPUB_EXTENSIONS.has(extension) && supportedKinds.has('epub')) return 'text_directory';
  if (PDF_EXTENSIONS.has(extension) && supportedKinds.has('pdf')) return 'text_directory';
  if (HTML_EXTENSIONS.has(extension) && supportedKinds.has('html')) return 'html_directory';
  if (MARKDOWN_EXTENSIONS.has(extension) && supportedKinds.has('markdown')) {
    return rootIsObsidianVault ? 'obsidian_vault' : 'markdown_directory';
  }
  if (TEXT_EXTENSIONS.has(extension) && supportedKinds.has('text')) return 'text_directory';
  return null;
}

export function resolveImportKind(filePath: string): ImportSourceKind {
  return resolveImportFileKind(path.extname(filePath));
}

export function canImportFileKind(filePath: string) {
  try {
    resolveImportKind(filePath);
    return true;
  } catch {
    return false;
  }
}

async function detectObsidianVaultRoot(rootDir: string) {
  try {
    return (await fs.stat(path.join(rootDir, '.obsidian'))).isDirectory();
  } catch {
    return false;
  }
}

function shouldSkipDirectory(name: string, entryPath: string, excludedPaths: readonly string[]) {
  return SKIPPED_DIRECTORY_NAMES.has(name) || excludedPaths.some((excludedPath) => isSameOrNestedPath(entryPath, excludedPath));
}

async function collectFileSource(args: {
  onUnsupportedFile?: ((sourceName: string) => void) | undefined;
  collected: DirectoryImportSourceDescriptor[];
  includeLocalImages: boolean;
  rootDir: string;
  rootIsObsidianVault: boolean;
  sourceNameMode: 'basename' | 'relative';
  supportedKinds: ReadonlySet<ImportSourceKind>;
}, entryName: string, filePath: string) {
  const adapterId = resolveDirectoryAdapter(args.rootIsObsidianVault, path.extname(entryName).toLowerCase(), args.supportedKinds);
  const stats = await fs.stat(filePath);
  const sourceName = args.sourceNameMode === 'basename' ? path.basename(filePath) : path.relative(args.rootDir, filePath);
  if (!adapterId) {
    const importMode = args.includeLocalImages ? resolveLocalImageInboxImportMode(filePath) : null;
    if (!importMode) {
      if (!isCompanionFile(entryName)) args.onUnsupportedFile?.(sourceName);
      return;
    }
    args.collected.push({
      adapterId: 'markdown_directory',
      filePath,
      importMode,
      kind: 'markdown',
      mtimeMs: stats.mtimeMs,
      sizeBytes: stats.size,
      sourceName
    });
    return;
  }
  args.collected.push({
    adapterId,
    filePath,
    kind: resolveImportKind(filePath),
    mtimeMs: stats.mtimeMs,
    sizeBytes: stats.size,
    sourceName
  });
}

async function collectDirectorySources(args: {
  onUnsupportedFile?: ((sourceName: string) => void) | undefined;
  collected: DirectoryImportSourceDescriptor[];
  currentDir: string;
  excludedPaths: readonly string[];
  includeLocalImages: boolean;
  rootDir: string;
  rootIsObsidianVault: boolean;
  sourceNameMode: 'basename' | 'relative';
  supportedKinds: ReadonlySet<ImportSourceKind>;
}) {
  const entries = await fs.readdir(args.currentDir, { withFileTypes: true });
  const sortedEntries = [...entries].sort((left, right) => left.name.localeCompare(right.name));
  for (const entry of sortedEntries) {
    const entryPath = path.join(args.currentDir, entry.name);
    if (entry.isDirectory()) {
      if (shouldSkipDirectory(entry.name, entryPath, args.excludedPaths)) continue;
      await collectDirectorySources({ ...args, currentDir: entryPath });
      continue;
    }
    if (entry.isFile()) await collectFileSource(args, entry.name, entryPath);
  }
}

export async function discoverDirectoryImportSources(
  rootDir: string,
  options?: {
    excludedPaths?: string[];
    includeLocalImages?: boolean;
    /** Called for each file left out because of its format, except hidden files and the assets of a page. */
    onUnsupportedFile?: (sourceName: string) => void;
    sourceNameMode?: 'basename' | 'relative';
    supportedKinds?: ImportSourceKind[];
  }
) {
  const collected: DirectoryImportSourceDescriptor[] = [];
  await collectDirectorySources({
    collected,
    currentDir: rootDir,
    excludedPaths: options?.excludedPaths ?? [],
    includeLocalImages: options?.includeLocalImages ?? false,
    onUnsupportedFile: options?.onUnsupportedFile,
    rootDir,
    rootIsObsidianVault: await detectObsidianVaultRoot(rootDir),
    sourceNameMode: options?.sourceNameMode ?? 'relative',
    supportedKinds: new Set<ImportSourceKind>(options?.supportedKinds ?? ['html', 'markdown'])
  });
  return collected;
}
