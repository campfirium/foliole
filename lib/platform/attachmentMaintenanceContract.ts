export interface AttachmentMaintenanceSettings {
  automatic: boolean;
  observationThreshold: number;
}

export interface AttachmentFileEntry {
  storageKey: string;
  sizeBytes: number;
}

export interface AttachmentMaintenanceStatus extends AttachmentMaintenanceSettings {
  usedBytes: number;
  eligibleBytes: number;
  trashBytes: number;
  lastObservationDay: string | null;
  observationComplete?: boolean;
  trash: AttachmentFileEntry[];
  /** Only on the unreferenced action: files no topic uses now, with the days of use counted since. */
  unreferenced?: UnreferencedAttachment[];
}

export interface UnreferencedAttachment extends AttachmentFileEntry {
  observedDays: number;
}

export type AttachmentMaintenanceRequest =
  | AttachmentObservationRequest
  | { action: 'status' | 'clean' | 'empty-trash' }
  | { action: 'configure'; settings: AttachmentMaintenanceSettings }
  | { action: 'unreferenced' }
  | { action: 'restore' | 'trash-files' | 'remove-trash-files'; storageKeys: string[] };

export type AttachmentObservationRequest = { action: 'observe' };
export type AttachmentStatusRequest = Exclude<AttachmentMaintenanceRequest, AttachmentObservationRequest>;
export interface AttachmentObservationResult { observationComplete: boolean }
export type AttachmentMaintenanceResult = AttachmentMaintenanceStatus | AttachmentObservationResult;

export interface AttachmentObservationState extends AttachmentMaintenanceSettings {
  databaseGeneration: string;
  lastObservationDay: string | null;
  counts: Record<string, number>;
}

export function parseAttachmentMaintenanceRequest(value: unknown): AttachmentMaintenanceRequest {
  if (!value || typeof value !== 'object') throw new Error('attachment_maintenance_request_invalid');
  const request = value as AttachmentMaintenanceRequest;
  if (['status', 'observe', 'clean', 'empty-trash', 'unreferenced'].includes(request.action)) return request;
  if (['restore', 'trash-files', 'remove-trash-files'].includes(request.action) && 'storageKeys' in request && Array.isArray(request.storageKeys)
      && request.storageKeys.every((key) => typeof key === 'string')) return request;
  if (request.action === 'configure' && request.settings && typeof request.settings.automatic === 'boolean'
      && Number.isSafeInteger(request.settings.observationThreshold) && request.settings.observationThreshold > 0) return request;
  throw new Error('attachment_maintenance_request_invalid');
}
