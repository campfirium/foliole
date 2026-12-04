import fs from 'node:fs';
import path from 'node:path';

export interface RestartIntentFileSystem {
  deleteIntentFile(filePath: string): void;
  readIntentFile(filePath: string): string;
  unwatchIntentFile(filePath: string, listener: () => void): void;
  watchIntentFile(filePath: string, listener: () => void): void;
  writeDeliveryFile(filePath: string, content: string): void;
}

interface IntentWatchLogger {
  error(message: string, meta?: unknown): void;
}

/** Watches the parent directory so creation and rename-into-place are both observed. */
function watchIntentDirectory(filePath: string, listener: () => void, logger: IntentWatchLogger) {
  const reportError = (error: unknown) => {
    logger.error('[electron-main] failed to watch dev intent directory', { error, intentPath: filePath });
  };
  try {
    const directory = path.dirname(filePath);
    fs.mkdirSync(directory, { recursive: true });
    const watcher = fs.watch(directory, (_event, fileName) => {
      if (!fileName || fileName.toString() === path.basename(filePath)) listener();
    });
    watcher.on('error', reportError);
    return watcher;
  } catch (error) {
    reportError(error);
    return null;
  }
}

export function createNodeFileSystem(logger: IntentWatchLogger = console): RestartIntentFileSystem {
  const watchers = new Map<() => void, fs.FSWatcher>();
  return {
    deleteIntentFile(filePath) {
      fs.unlinkSync(filePath);
    },
    readIntentFile(filePath) {
      return fs.readFileSync(filePath, 'utf8');
    },
    unwatchIntentFile(_filePath, listener) {
      watchers.get(listener)?.close();
      watchers.delete(listener);
    },
    watchIntentFile(filePath, listener) {
      const watcher = watchIntentDirectory(filePath, listener, logger);
      if (watcher) watchers.set(listener, watcher);
    },
    writeDeliveryFile(filePath, content) {
      fs.writeFileSync(filePath, content, 'utf8');
    }
  };
}

export function isMissingFileError(error: unknown) {
  return Boolean(error && typeof error === 'object' && 'code' in error && error.code === 'ENOENT');
}

/** Runs one check at a time; calls made while one is in flight cause a single follow-up check. */
export function createRecheckingCheck(startCheck: () => Promise<unknown> | null) {
  let inFlight = false;
  let recheckRequested = false;
  let closed = false;
  const settle = () => {
    inFlight = false;
    if (!recheckRequested || closed) return;
    recheckRequested = false;
    checkNow();
  };
  const checkNow = () => {
    if (inFlight) {
      recheckRequested = true;
      return;
    }
    const check = startCheck();
    if (!check) return;
    inFlight = true;
    void check.then(settle, settle);
  };
  return {
    checkNow,
    close() {
      closed = true;
    }
  };
}
