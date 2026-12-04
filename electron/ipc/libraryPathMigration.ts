import path from 'node:path';

import type { LibraryPathOverrides, ResolvedLibraryPaths } from '../../lib/platform/libraryPaths.js';
import { closeDatabaseConnection, runWithDatabaseConnectionMaintenance } from '../database/connection.js';
import { desktopTaskScheduler } from '../desktopTaskScheduler.js';

import {
  hasVisibleEntries,
  moveDirectoryContents,
  moveDirectoryContentsKeepingTargetHidden,
  pathExists
} from './libraryPathFileMove.js';
import { markLibraryHomeDatabaseMoved } from './libraryPathMigrationRuntime.js';

let libraryHomeTaskPause: { active: number; resume: Promise<() => void> } | null = null;

function releaseLibraryMigrationDatabaseHandles() {
  closeDatabaseConnection();
}

async function pauseExternalSearchRefresh() {
  const runtime = await import('../externalSearchBackgroundRefreshRuntime.js');
  await runtime.pauseExternalSearchBackgroundRefresh();
  return runtime.resumeExternalSearchBackgroundRefresh;
}

export async function runLibraryHomeMigration<T>(execute: () => Promise<T>) {
  const pause = libraryHomeTaskPause ?? {
    active: 0,
    resume: desktopTaskScheduler.pauseResource('library')
  };
  libraryHomeTaskPause = pause;
  pause.active += 1;
  let resumeExternalSearch: (() => void) | null = null;
  try {
    await pause.resume;
    resumeExternalSearch = await pauseExternalSearchRefresh();
    return await runWithDatabaseConnectionMaintenance(execute);
  } finally {
    pause.active -= 1;
    if (pause.active === 0) {
      libraryHomeTaskPause = null;
      (await pause.resume)();
      resumeExternalSearch?.();
    }
  }
}

function isPathInside(parentPath: string, candidatePath: string) {
  const relative = path.relative(parentPath, candidatePath);
  return relative.length > 0 && !relative.startsWith('..') && !path.isAbsolute(relative);
}

function shouldMoveDefaultScopedPath(currentValue: string | null, nextValue: string | null) {
  return currentValue === null && nextValue === null;
}

async function shouldAdoptExistingLibrary(args: {
  confirmExistingLibraryHome: boolean;
  location: keyof LibraryPathOverrides;
  nextPaths: ResolvedLibraryPaths;
}) {
  return (
    args.confirmExistingLibraryHome === true &&
    args.location === 'library_home' &&
    (await pathExists(args.nextPaths.database_path))
  );
}

async function assertExistingLibraryConfirmed(args: {
  confirmExistingLibraryHome: boolean;
  location: keyof LibraryPathOverrides;
  nextPaths: ResolvedLibraryPaths;
}) {
  if (
    args.confirmExistingLibraryHome !== true &&
    args.location === 'library_home' &&
    (await pathExists(args.nextPaths.database_path))
  ) {
    throw new Error('existing_library_home_requires_confirmation');
  }
}

async function migrateLibraryHome(args: {
  confirmExistingLibraryHome: boolean;
  currentOverrides: LibraryPathOverrides;
  currentPaths: ResolvedLibraryPaths;
  nextOverrides: LibraryPathOverrides;
  nextPaths: ResolvedLibraryPaths;
}) {
  releaseLibraryMigrationDatabaseHandles();
  await assertExistingLibraryConfirmed({ ...args, location: 'library_home' });
  if (await shouldAdoptExistingLibrary({ ...args, location: 'library_home' })) {
    return;
  }

  await moveDirectoryContents(args.currentPaths.data_dir, args.nextPaths.data_dir, releaseLibraryMigrationDatabaseHandles);
  markLibraryHomeDatabaseMoved(args.currentPaths.database_path);

  if (shouldMoveDefaultScopedPath(args.currentOverrides.assets_dir, args.nextOverrides.assets_dir)) {
    await moveDirectoryContents(args.currentPaths.assets_dir, args.nextPaths.assets_dir, releaseLibraryMigrationDatabaseHandles);
  }
  if (shouldMoveDefaultScopedPath(args.currentOverrides.inbox, args.nextOverrides.inbox)) {
    await moveDirectoryContents(args.currentPaths.inbox, args.nextPaths.inbox, releaseLibraryMigrationDatabaseHandles);
  }
  if (shouldMoveDefaultScopedPath(args.currentOverrides.mirror, args.nextOverrides.mirror)) {
    await moveDirectoryContents(args.currentPaths.mirror, args.nextPaths.mirror, releaseLibraryMigrationDatabaseHandles);
  }
}

export async function migrateLibraryPathChange(args: {
  currentOverrides: LibraryPathOverrides;
  currentPaths: ResolvedLibraryPaths;
  confirmExistingLibraryHome?: boolean;
  location: keyof LibraryPathOverrides;
  nextOverrides: LibraryPathOverrides;
  nextPaths: ResolvedLibraryPaths;
}) {
  const { confirmExistingLibraryHome, currentOverrides, currentPaths, location, nextOverrides, nextPaths } = args;
  const shouldConfirmExistingLibraryHome = confirmExistingLibraryHome === true;

  if (location === 'assets_dir') {
    if (isPathInside(currentPaths.assets_dir, nextPaths.assets_dir)) {
      throw new Error('Target Assets folder cannot be inside the current Assets folder.');
    }
    await moveDirectoryContents(currentPaths.assets_dir, nextPaths.assets_dir);
    return;
  }

  if (location === 'inbox') {
    if (isPathInside(currentPaths.inbox, nextPaths.inbox)) {
      throw new Error('Target Inbox folder cannot be inside the current Inbox folder.');
    }
    await moveDirectoryContents(currentPaths.inbox, nextPaths.inbox);
    return;
  }

  if (location === 'mirror') {
    if (isPathInside(currentPaths.mirror, nextPaths.mirror)) {
      throw new Error('Target Mirror folder cannot be inside the current Mirror folder.');
    }
    // A mirror rebuild clears its folder, so a user-picked folder must start empty.
    const isNewUserFolder = nextOverrides.mirror !== null &&
      path.resolve(nextPaths.mirror) !== path.resolve(currentPaths.mirror);
    if (isNewUserFolder && (await hasVisibleEntries(nextPaths.mirror))) {
      throw new Error('mirror_folder_not_empty');
    }
    await moveDirectoryContentsKeepingTargetHidden(currentPaths.mirror, nextPaths.mirror);
    return;
  }

  if (location !== 'library_home') {
    return;
  }

  await migrateLibraryHome({
    confirmExistingLibraryHome: shouldConfirmExistingLibraryHome,
    currentOverrides,
    currentPaths,
    nextOverrides,
    nextPaths
  });
}
