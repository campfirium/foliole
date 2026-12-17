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
  /** Unreferenced files whose days of use reached the threshold: automatic cleanup deletes them. */
  eligibleBytes: number;
  lastObservationDay: string | null;
  /** Only on the unreferenced action: files no topic uses now, with the days of use counted since. */
  unreferenced?: UnreferencedAttachment[];
}

/** Chosen files deleted permanently, and chosen files kept because a topic uses them again. */
export interface AttachmentDeleteResult {
  deleted: string[];
  kept: string[];
}

export interface UnreferencedAttachment extends AttachmentFileEntry {
  observedDays: number;
}

export type AttachmentMaintenanceRequest =
  | AttachmentObservationRequest
  | AttachmentDeleteRequest
  | { action: 'status' }
  | { action: 'configure'; settings: AttachmentMaintenanceSettings }
  | { action: 'unreferenced' };

export type AttachmentObservationRequest = { action: 'observe' };
/** Files deleted under one reference check; callers with more files send several requests. */
export const ATTACHMENT_DELETE_BATCH = 100;

/** At most ATTACHMENT_DELETE_BATCH keys per request. */
export type AttachmentDeleteRequest = { action: 'delete-files'; storageKeys: string[] };
export type AttachmentStatusRequest = Exclude<AttachmentMaintenanceRequest, AttachmentObservationRequest | AttachmentDeleteRequest>;
export interface AttachmentObservationResult { observationComplete: boolean }
export type AttachmentMaintenanceResult = AttachmentMaintenanceStatus | AttachmentObservationResult | AttachmentDeleteResult;

export interface AttachmentObservationState extends AttachmentMaintenanceSettings {
  databaseGeneration: string;
  lastObservationDay: string | null;
  counts: Record<string, number>;
}

export function parseAttachmentMaintenanceRequest(value: unknown): AttachmentMaintenanceRequest {
  if (!value || typeof value !== 'object') throw new Error('attachment_maintenance_request_invalid');
  const request = value as AttachmentMaintenanceRequest;
  if (['status', 'observe', 'unreferenced'].includes(request.action)) return request;
  if (request.action === 'delete-files' && 'storageKeys' in request && Array.isArray(request.storageKeys)
      && request.storageKeys.every((key) => typeof key === 'string')) return request;
  if (request.action === 'configure' && request.settings && typeof request.settings.automatic === 'boolean'
      && Number.isSafeInteger(request.settings.observationThreshold) && request.settings.observationThreshold > 0) return request;
  throw new Error('attachment_maintenance_request_invalid');
}
