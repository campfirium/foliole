import fs from 'node:fs';
import path from 'node:path';

function isWithinFolder(filePath: string, folderPath: string) {
  const relative = path.relative(folderPath, filePath);
  return relative !== '..' && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative);
}

function readRealPath(value: string) {
  try { return fs.realpathSync(value); } catch { return path.resolve(value); }
}

function pickMostSpecific<T>(candidates: { folder: T; folderPath: string }[]) {
  return candidates
    .sort((left, right) => path.resolve(right.folderPath).length - path.resolve(left.folderPath).length)[0]?.folder ?? null;
}

export function resolveExternalSearchFolder<T extends { folder_path: string }>(
  documentAbsolutePath: string,
  folders: T[]
): T | null {
  if (!documentAbsolutePath.trim()) return null;
  const candidates = folders.filter((folder) => folder.folder_path.trim())
    .map((folder) => ({ folder, folderPath: folder.folder_path }));
  const asRegistered = pickMostSpecific(
    candidates.filter((candidate) => isWithinFolder(documentAbsolutePath, candidate.folderPath))
  );
  if (asRegistered) return asRegistered;
  // Import authorization hands over real paths, while a folder may be registered through a link.
  const documentRealPath = readRealPath(documentAbsolutePath);
  return pickMostSpecific(candidates
    .map(({ folder, folderPath }) => ({ folder, folderPath: readRealPath(folderPath) }))
    .filter((candidate) => isWithinFolder(documentRealPath, candidate.folderPath)));
}
