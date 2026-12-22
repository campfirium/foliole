import { bootstrapCompanionDatabase } from '../../../../../lib/core/database/companionDatabaseLifecycle';
import type { CompanionBackupRestorePort } from '../../../../../lib/platform/companionBackupRestoreContract';

import type { CompanionBackupRestoreContext } from './companionBackupRestore';

export interface CompanionLibrarySetAsideContext extends Pick<CompanionBackupRestoreContext, 'openCandidate'> {
  /** Drops the backup folder the native host still holds, so the empty library never backs up over the old one's. */
  forgetBackupFolder(): Promise<unknown>;
  hostName: string;
  now?: () => string;
  port: Pick<CompanionBackupRestorePort, 'commit' | 'discard' | 'previous' | 'stageEmpty'>;
  reload(): void;
  /** The user agreed to lose the library already in the previous slot; without it that library is never replaced. */
  replacePrevious?: boolean;
}

/**
 * For a library that cannot be opened: start with an empty one and keep the old files, unread and unchanged, as the
 * previous library, so a later app version can still open them. The new library is complete before anything moves.
 */
export async function setAsideCompanionLibrary(context: CompanionLibrarySetAsideContext) {
  if (!context.replacePrevious && (await context.port.previous()).exists) throw new Error('set_aside_previous_exists');
  const staged = await context.port.stageEmpty();
  try {
    await context.openCandidate(staged.database, db => bootstrapCompanionDatabase(db, {
      allowCreate: true, expectedHostName: context.hostName, now: context.now?.() ?? new Date().toISOString()
    }));
  } catch (error) {
    await context.port.discard().catch(() => undefined);
    throw error;
  }
  await context.port.commit();
  await context.forgetBackupFolder().catch(() => undefined);
  context.reload();
}
