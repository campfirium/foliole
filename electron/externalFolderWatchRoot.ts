import { execFile } from 'node:child_process';
import { promises as fs, watch } from 'node:fs';

export type ExternalFolderRoot =
  | { kind: 'missing' }
  | { identity: string; kind: 'present'; realPath: string };

export interface ExternalFolderWatchHandle {
  close(): void;
}

export type ExternalFolderWatchListener = (renamed: boolean, relativePath: string | null) => void;

/** `mount` marks every volume that lives on this machine with the `local` flag. */
export function isNetworkMountPath(mountOutput: string, realPath: string) {
  let longest = '';
  let local = true;
  for (const line of mountOutput.split('\n')) {
    const match = /^.+? on (.+) \(([^()]*)\)$/.exec(line.trim());
    if (!match) continue;
    const [, mountPoint = '', flags = ''] = match;
    const prefix = mountPoint.endsWith('/') ? mountPoint : `${mountPoint}/`;
    if (!`${realPath}/`.startsWith(prefix) || mountPoint.length < longest.length) continue;
    longest = mountPoint;
    local = flags.split(',').some((flag) => flag.trim() === 'local');
  }
  return !local;
}

function readMountTable() {
  return new Promise<string>((resolve) => {
    execFile('/sbin/mount', { timeout: 5000 }, (error, stdout) => resolve(error ? '' : stdout));
  });
}

/** Changes made elsewhere to a folder on a network drive may never be reported. */
export async function isRemoteExternalFolderRoot(realPath: string) {
  // The native real path of a mapped Windows drive is its network share.
  if (process.platform === 'win32') return realPath.startsWith('\\\\') && !realPath.startsWith('\\\\?\\');
  if (process.platform === 'darwin') return isNetworkMountPath(await readMountTable(), realPath);
  return false;
}

export async function readExternalFolderRoot(folderPath: string): Promise<ExternalFolderRoot> {
  try {
    const realPath = await fs.realpath(folderPath);
    const stat = await fs.stat(realPath, { bigint: true });
    if (!stat.isDirectory()) return { kind: 'missing' };
    return { identity: `${stat.dev}:${stat.ino}`, kind: 'present', realPath };
  } catch {
    // A folder that cannot be reached is waited for, whatever the reason.
    return { kind: 'missing' };
  }
}

export function watchExternalFolderRoot(
  realPath: string,
  listener: ExternalFolderWatchListener,
  onError: (error: unknown) => void,
  watchDirectory: typeof watch = watch
): ExternalFolderWatchHandle {
  let closed = false;
  const watcher = watchDirectory(realPath, { recursive: true }, (type, name) => {
    if (closed) return;
    const reported = name === null ? null : String(name);
    // Windows reports a deleted root by its full device path, hundreds of thousands of times, and keeps the
    // directory from disappearing until the watch is closed.
    if (reported?.startsWith('\\\\?\\')) {
      close();
      onError(new Error('the watched folder was deleted'));
      return;
    }
    listener(type === 'rename', reported === null ? null : reported.replace(/\\/g, '/'));
  });
  const close = () => {
    closed = true;
    watcher.close();
  };
  watcher.on('error', onError);
  return { close };
}
