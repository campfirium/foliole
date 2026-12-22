import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

// A rename can reach the disk before the bytes it names do, so a power cut could leave an empty or
// partial file at a content address. Flush the file first; these helpers stay free of Electron imports.

/** Windows only flushes through a writable handle, and a copy keeps the mode of a read-only source. */
export async function flushFile(file: string) {
  const handle = await openWritable(file);
  try { await handle.sync(); } finally { await handle.close(); }
}

async function openWritable(file: string) {
  try { return await fs.promises.open(file, 'r+'); }
  catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code !== 'EACCES' && code !== 'EPERM') throw error;
    await fs.promises.chmod(file, 0o644);
    return fs.promises.open(file, 'r+');
  }
}

export function writeAndFlushSync(file: string, bytes: Uint8Array, flag: 'w' | 'wx' = 'wx') {
  const descriptor = fs.openSync(file, flag);
  try {
    fs.writeFileSync(descriptor, bytes);
    fs.fsyncSync(descriptor);
  } finally { fs.closeSync(descriptor); }
}

const temporaryFor = (destination: string) =>
  path.join(path.dirname(destination), `.attachment-${randomUUID()}.tmp`);

export function writeFileDurablySync(destination: string, bytes: Uint8Array) {
  const temporary = temporaryFor(destination);
  try {
    writeAndFlushSync(temporary, bytes);
    fs.renameSync(temporary, destination);
  } finally { fs.rmSync(temporary, { force: true }); }
}

export async function writeFileDurably(destination: string, bytes: Uint8Array) {
  const temporary = temporaryFor(destination);
  try {
    await fs.promises.writeFile(temporary, bytes, { flag: 'wx' });
    await flushFile(temporary);
    await fs.promises.rename(temporary, destination);
  } finally { await fs.promises.rm(temporary, { force: true }); }
}
