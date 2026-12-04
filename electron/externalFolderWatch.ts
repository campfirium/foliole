import type { ExternalFolderChange } from './database/externalFolderScan.js';
import {
  closeWatchedFolder,
  collectWatchReport,
  createWatchedFolder,
  toWatchTargetKey,
  type ExternalFolderWatchTarget,
  type WatchedFolder
} from './externalFolderWatchedFolder.js';
import type {
  ExternalFolderRoot,
  ExternalFolderWatchHandle,
  ExternalFolderWatchListener
} from './externalFolderWatchRoot.js';

/**
 * A disk leaving or returning and a renamed parent raise no event, so each root is looked at. Only the
 * root itself is read; nothing inside the folder is listed.
 */
const ROOT_CHECK_MS = 60_000;
/** Only folders whose changes cannot all be reported are scanned again on a schedule. */
const UNREPORTED_RESCAN_MS = 15 * 60_000;

export type { ExternalFolderWatchTarget };

export interface ExternalFolderWatchArgs {
  isRemoteRoot: (realPath: string) => Promise<boolean>;
  loadTargets: () => Promise<ExternalFolderWatchTarget[]>;
  readRoot: (folderPath: string) => Promise<ExternalFolderRoot>;
  /** Without a folder every folder is scanned; without changes the folder is scanned whole. */
  scan: (request: { changes?: ExternalFolderChange[]; folderId?: string }) => Promise<unknown>;
  watch: (realPath: string, listener: ExternalFolderWatchListener, onError: (error: unknown) => void) => ExternalFolderWatchHandle;
}

/** The root went away, came back or was replaced, so the watch no longer follows the folder. */
function hasMoved(folder: WatchedFolder, root: ExternalFolderRoot) {
  return (root.kind === 'missing' ? null : root.identity) !== folder.identity;
}

class ExternalFolderWatch {
  private active = false;
  private readonly folders = new Map<string, WatchedFolder>();
  private queue: Promise<unknown> = Promise.resolve();
  private rootTimer: ReturnType<typeof setInterval> | null = null;

  constructor(private readonly args: ExternalFolderWatchArgs) {}

  /** Watches every folder anew and scans each one, for whatever changed while nobody was listening. */
  reconcile() {
    this.active = true;
    return this.follow(() => this.dropAll(), (folder) => this.attachAndScan(folder));
  }

  /** Follows added, removed and reconfigured folders. Scanning them is up to the caller. */
  sync() {
    return this.follow(() => undefined, (folder) => this.attach(folder));
  }

  isActive() {
    return this.active;
  }

  async stop() {
    this.active = false;
    this.dropAll();
    this.updateRootTimer();
    await this.queue;
  }

  private async follow(prepare: () => void, start: (folder: WatchedFolder) => Promise<void>) {
    let added: WatchedFolder[] = [];
    await this.changeFolders(async () => {
      prepare();
      added = await this.matchTargets();
    });
    await Promise.all(added.map((folder) => this.inTurn(folder, () => start(folder))));
  }

  // Changes to the set of folders take turns.
  private changeFolders(run: () => Promise<void>) {
    this.queue = this.queue.then(async () => { if (this.active) await run(); })
      .catch((error) => console.error('[external-search] folder watch failed', error));
    return this.queue;
  }

  private inTurn(folder: WatchedFolder, run: () => Promise<unknown>) {
    folder.turn = folder.turn.then(async () => { if (this.isCurrent(folder)) await run(); })
      .catch((error) => console.error('[external-search] folder watch failed', error));
    return folder.turn;
  }

  private scan(request: { changes?: ExternalFolderChange[]; folderId?: string }) {
    void this.args.scan(request).catch((error) => console.error('[external-search] folder scan failed', error));
  }

  private isCurrent(folder: WatchedFolder) {
    return this.active && this.folders.get(folder.target.id) === folder;
  }

  private async attach(folder: WatchedFolder) {
    closeWatchedFolder(folder);
    const root = await this.args.readRoot(folder.target.folder_path);
    const remote = root.kind === 'present' && await this.args.isRemoteRoot(root.realPath);
    if (!this.isCurrent(folder)) return;
    folder.rescanAt = Date.now() + UNREPORTED_RESCAN_MS;
    folder.identity = root.kind === 'present' ? root.identity : null;
    if (root.kind === 'missing') {
      folder.state = 'absent';
      return;
    }
    try {
      folder.handle = this.args.watch(root.realPath,
        (renamed, relativePath) => this.report(folder, { relativePath, renamed }),
        (error) => { void this.inTurn(folder, () => this.recoverLostWatch(folder, error)); });
      folder.state = remote ? 'remote' : 'watched';
    } catch (error) {
      console.warn(`[external-search] cannot watch ${folder.target.folder_path}`, error);
      folder.state = remote ? 'remote' : 'unwatched';
    }
  }

  private async attachAndScan(folder: WatchedFolder) {
    await this.attach(folder);
    if (this.isCurrent(folder)) this.scan({ folderId: folder.target.id });
  }

  private report(folder: WatchedFolder, report: { relativePath: string | null; renamed: boolean }) {
    if (!this.isCurrent(folder)) return;
    collectWatchReport(folder, report, (changes) => { void this.inTurn(folder, () => this.flush(folder, changes)); });
  }

  private async flush(folder: WatchedFolder, changes: ExternalFolderChange[] | null) {
    if (hasMoved(folder, await this.args.readRoot(folder.target.folder_path))) await this.attachAndScan(folder);
    else if (changes === null) this.scan({ folderId: folder.target.id });
    else if (changes.length > 0) this.scan({ changes, folderId: folder.target.id });
  }

  /** Reports may have been lost, so the folder is watched again and scanned whole. */
  private async recoverLostWatch(folder: WatchedFolder, error: unknown) {
    console.warn(`[external-search] lost the watch on ${folder.target.folder_path}`, error);
    const repeated = folder.lostAt !== null && Date.now() - folder.lostAt < UNREPORTED_RESCAN_MS;
    folder.lostAt = Date.now();
    if (!repeated) return this.attachAndScan(folder);
    closeWatchedFolder(folder);
    folder.state = 'unwatched';
    folder.rescanAt = Date.now() + UNREPORTED_RESCAN_MS;
    this.scan({ folderId: folder.target.id });
  }

  private async needsAttention(folder: WatchedFolder) {
    if (hasMoved(folder, await this.args.readRoot(folder.target.folder_path))) return true;
    return (folder.state === 'remote' || folder.state === 'unwatched') && Date.now() >= folder.rescanAt;
  }

  private checkRoots() {
    for (const folder of this.folders.values()) {
      if (folder.checking) continue;
      folder.checking = true;
      void this.inTurn(folder, async () => {
        if (await this.needsAttention(folder)) await this.attachAndScan(folder);
      }).finally(() => { folder.checking = false; });
    }
  }

  private updateRootTimer() {
    if (this.active && this.folders.size > 0) {
      this.rootTimer ??= setInterval(() => this.checkRoots(), ROOT_CHECK_MS);
    } else if (this.rootTimer) {
      clearInterval(this.rootTimer);
      this.rootTimer = null;
    }
  }

  private dropAll() {
    this.folders.forEach(closeWatchedFolder);
    this.folders.clear();
  }

  private async matchTargets() {
    const targets = new Map((await this.args.loadTargets()).map((target) => [target.id, target]));
    for (const [id, folder] of this.folders) {
      const target = targets.get(id);
      if (target && toWatchTargetKey(target) === folder.key) continue;
      closeWatchedFolder(folder);
      this.folders.delete(id);
    }
    const added = [...targets.values()].filter((target) => !this.folders.has(target.id)).map(createWatchedFolder);
    // Stopping while the targets were read must leave nothing behind.
    if (!this.active) return [];
    added.forEach((folder) => this.folders.set(folder.target.id, folder));
    this.updateRootTimer();
    return added;
  }
}

export function createExternalFolderWatch(args: ExternalFolderWatchArgs) {
  return new ExternalFolderWatch(args);
}
