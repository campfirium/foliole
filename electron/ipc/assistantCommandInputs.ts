import type {
  NativeAssistantHelpLabels,
  NativeAssistantModelSelection,
  NativeAssistantProviderId,
  NativeAssistantThreadOpeningLocation
} from '../../lib/platform/nativeAssistantContract.js';

export function readAssistantProvider(value: unknown): NativeAssistantProviderId {
  if (value === 'codex-app-server' || value === 'openai-compatible') return value;
  throw new Error('invalid_assistant_provider');
}

export function readOptionalClientTurnId(value: unknown) {
  if (value === undefined) return undefined;
  if (typeof value !== 'string') throw new Error('invalid_client_turn_id');
  return normalizeRequiredString(value, 'client_turn_id');
}

export function readAssistantAttachmentId(value: unknown) {
  if (typeof value !== 'string') throw new Error('invalid_assistant_attachment_id');
  return normalizeRequiredString(value, 'assistant_attachment_id');
}

export function readAssistantMaterialIds(value: unknown): string[] {
  if (value === undefined) return [];
  if (!Array.isArray(value)) throw new Error('invalid_assistant_material_ids');
  return [...new Set(value.map((id: unknown) => {
    if (typeof id !== 'string') throw new Error('invalid_assistant_material_id');
    return normalizeRequiredString(id, 'assistant_material_id');
  }))];
}

const MAX_HELP_LABEL_CHARS = 200;

/** Labels only fill names into help text, so an unusable one is left out rather than failing the message. */
export function readAssistantHelpLabels(value: unknown): NativeAssistantHelpLabels {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  return Object.fromEntries(Object.entries(value).flatMap(([ref, label]: [string, unknown]) => {
    const { current, english } = (label ?? {}) as Record<string, unknown>;
    if (typeof current !== 'string' || !current || typeof english !== 'string') return [];
    return [[ref, { current: current.slice(0, MAX_HELP_LABEL_CHARS), english: english.slice(0, MAX_HELP_LABEL_CHARS) }]];
  }));
}

export function readOpeningLocation(value: unknown): NativeAssistantThreadOpeningLocation | undefined {
  if (!value || typeof value !== 'object') return undefined;
  const location = value as Record<string, unknown>;
  if (location.type === 'workspace') return { type: 'workspace' };
  if (location.type === 'node' && typeof location.nodeId === 'string') {
    const nodeId = normalizeRequiredString(location.nodeId, 'node_id');
    return { nodeId, type: 'node' };
  }
  throw new Error('invalid_assistant_thread_location');
}

export function readProviderThreadId(args: Record<string, unknown>) {
  if (typeof args.providerThreadId !== 'string') throw new Error('invalid_provider_thread_id');
  return normalizeRequiredString(args.providerThreadId, 'provider_thread_id');
}

export function readOptionalProviderThreadId(value: unknown) {
  if (value === undefined) return undefined;
  if (typeof value !== 'string') throw new Error('invalid_provider_thread_id');
  return normalizeRequiredString(value, 'provider_thread_id');
}

export function readOptionalModelSelection(value: unknown): NativeAssistantModelSelection | undefined {
  if (value === undefined) return undefined;
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new Error('invalid_assistant_model_selection');
  const selection = value as Record<string, unknown>;
  if (selection.serviceTier !== null && typeof selection.serviceTier !== 'string')
    throw new Error('invalid_assistant_model_selection');
  return {
    effort: readSelectionString(selection.effort),
    model: readSelectionString(selection.model),
    serviceTier: selection.serviceTier === null ? null : readSelectionString(selection.serviceTier)
  };
}

function readSelectionString(value: unknown) {
  if (typeof value !== 'string') throw new Error('invalid_assistant_model_selection');
  return normalizeRequiredString(value, 'assistant_model_selection');
}

function normalizeRequiredString(value: string, field: string) {
  const normalized = value.trim();
  if (!normalized) throw new Error(`invalid_${field}`);
  return normalized;
}
