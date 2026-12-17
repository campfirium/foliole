/** Rules for a package of Markdown or HTML files with their images, shared by every platform. */
const NOTE_ENTRY = /\.(?:md|markdown|html?)$/i;
const HTML_ENTRY = /\.html?$/i;

export function isZipImportName(name: string) {
  return /\.zip$/i.test(name);
}

/**
 * Archivers that do not flag UTF-8 write either UTF-8 (macOS) or the system code page (Chinese Windows).
 * Common GBK names such as 图片 are also valid UTF-8, as two-byte characters, so outside Unix those read as GBK.
 */
export function decodeZipEntryName(bytes: Uint8Array, source: { madeOnUnix: boolean; utf8Flagged: boolean }) {
  if (source.utf8Flagged) return new TextDecoder().decode(bytes);
  try {
    const name = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    if (source.madeOnUnix || !/[\u0080-߿]/.test(name)) return name;
  } catch {
    // Not UTF-8 at all.
  }
  return new TextDecoder('gbk').decode(bytes);
}

function isArchiverMetadata(name: string) {
  return name.startsWith('__MACOSX/') || (name.split('/').pop() ?? '').startsWith('._');
}

/** The entries of a package by NFC name, without what the archiver added. */
export function listZipImportEntries<Entry>(index: ReadonlyMap<string, Entry>) {
  const entries = new Map<string, Entry>();
  for (const [name, entry] of index) {
    if (!isArchiverMetadata(name)) entries.set(name.normalize('NFC'), entry);
  }
  return entries;
}

export function zipImportNoteKind(name: string): 'html' | 'markdown' {
  return HTML_ENTRY.test(name) ? 'html' : 'markdown';
}

/** A page a browser saved with its resources: frames inside `Page_files/` belong to `Page.html`, not new notes. */
function isSavedPageResource(name: string, entries: ReadonlyMap<string, unknown>) {
  const match = /^(.*?)_files\//.exec(name);
  if (!match) return false;
  const page = match[1] ?? '';
  return entries.has(`${page}.html`) || entries.has(`${page}.htm`);
}

export function listZipImportNotes(entries: ReadonlyMap<string, unknown>) {
  return [...entries.keys()]
    .filter(name => NOTE_ENTRY.test(name) && !(HTML_ENTRY.test(name) && isSavedPageResource(name, entries)))
    .sort();
}

function decodeImagePath(destination: string) {
  try {
    return decodeURIComponent(destination);
  } catch {
    return destination;
  }
}

/** The path as written comes first; looser readings only apply when it names no file. */
export function readImagePathSpellings(destination: string) {
  const withoutQuery = destination.split('?')[0] ?? '';
  const written = [destination, withoutQuery].filter(Boolean).map(decodeImagePath);
  return [...new Set([...written, ...written.map(spelling => spelling.replace(/\\/g, '/'))])];
}

/** Joins a relative path onto a folder of the package; null when it leaves the package. */
function joinPackagePath(folder: string, relative: string) {
  const parts = folder ? folder.split('/') : [];
  for (const part of relative.split('/')) {
    if (!part || part === '.') continue;
    if (part !== '..') parts.push(part);
    else if (parts.pop() === undefined) return null;
  }
  return parts.join('/');
}

/** The entry an image destination names, relative to its note; nothing outside the package qualifies. */
export function findZipImageEntry(entries: ReadonlyMap<string, unknown>, noteName: string, destination: string) {
  const folder = noteName.slice(0, Math.max(0, noteName.lastIndexOf('/')));
  for (const spelling of readImagePathSpellings(destination)) {
    if (spelling.startsWith('/') || /^(?:[a-z]|file):/i.test(spelling)) continue;
    const name = joinPackagePath(folder, spelling)?.normalize('NFC');
    if (name && entries.has(name)) return name;
  }
  return null;
}
