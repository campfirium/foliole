import type { AttachmentFileEntry } from './attachmentMaintenanceContract.js';

export interface AttachmentMaintenanceHostPlugin {
  maintainAttachmentFiles(args: {
    operation: 'inventory' | 'read-state' | 'write-state' | 'move' | 'remove-trash' | 'generation'
      | 'idle-partials' | 'remove-idle-partial';
    trash?: boolean;
    storageKey?: string;
    state?: string;
    databasePath?: string;
    contentHash?: string;
    idleMs?: number;
  }): Promise<{ available?: boolean; files?: AttachmentFileEntry[]; state?: string | null; generation?: string;
    partials?: string[] }>;
}
