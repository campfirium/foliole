import fs from 'node:fs';
import path from 'node:path';

const PARTIAL_NAME = /^\.attachment-([a-f0-9]{64})\.partial$/u;

export function listIdleAttachmentPartials(assetsDir: string, idleMs: number): string[] {
  if (!fs.existsSync(assetsDir)) return [];
  return fs.readdirSync(assetsDir).flatMap((name) => {
    const hash = PARTIAL_NAME.exec(name)?.[1];
    return hash && isIdleFile(path.join(assetsDir, name), idleMs) ? [hash] : [];
  });
}

/** Checked and removed in one synchronous step; a block written since the listing makes the partial recent again. */
export function removeIdleAttachmentPartial(assetsDir: string, hash: string, idleMs: number) {
  const name = `.attachment-${hash}.partial`;
  if (!PARTIAL_NAME.test(name)) throw new Error('attachment_partial_hash_invalid');
  const file = path.join(assetsDir, name);
  if (isIdleFile(file, idleMs)) fs.unlinkSync(file);
}

function isIdleFile(file: string, idleMs: number) {
  const stat = fs.lstatSync(file, { throwIfNoEntry: false });
  return Boolean(stat?.isFile()) && Date.now() - stat!.mtimeMs > idleMs;
}
