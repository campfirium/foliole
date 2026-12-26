import type http from 'node:http';

import { utf8ByteLength } from '../../lib/core/nodes/textBodyBudget.js';
import { scheduleMirrorSync } from '../mirror/mirrorSyncScheduler.js';

import { readAgentControlItemLearningImport, readAgentControlTopicLearningImport } from './agentControlLearningImport.js';
import {
  AGENT_CONTROL_MATERIAL_WRITE_CONTENT_LIMIT,
  AGENT_CONTROL_MATERIAL_WRITE_REVEAL_LIMIT,
  AgentMaterialMutationError
} from './agentControlMaterialMutations.js';
import {
  createAgentControlMaterial,
  moveAgentControlMaterial,
  reorderAgentControlMaterials,
  restoreAgentControlMaterial
} from './agentControlMaterialStructureMutations.js';
import {
  readAuthorizedAgentControlBody,
  recordAgentControlRequest,
  sendAgentControlInvalidRequest,
  sendAgentControlJson
} from './agentControlMutationHandlerSupport.js';
import type { AgentControlRequestHandlerOptions } from './agentControlRequestHandler.js';
import { createAgentControlTextExcerpt } from './agentControlTextExcerpt.js';

export async function handleMaterialCreate(
  request: http.IncomingMessage,
  response: http.ServerResponse,
  options: AgentControlRequestHandlerOptions
) {
  const capability = 'materials.create';
  const body = await readAuthorizedAgentControlBody(request, response, options, capability);
  if (!body) return;
  const title = readString(body.title);
  const kind = body.kind === 'folder' || body.kind === 'topic' || body.kind === 'item' ? body.kind : null;
  const content = body.content === undefined ? undefined : readString(body.content, false);
  const reveal = body.reveal === undefined ? undefined : readString(body.reveal, false);
  const parentId = readNullableId(body.parent_id);
  const requestId = body.request_id;
  if (!isValidRequestId(requestId) || !isValidCreateInput({ body, content, kind, parentId, reveal, title })) {
    sendAgentControlInvalidRequest(request, response, options, capability);
    return;
  }
  let replayed = false;
  sendMutation(request, response, options, capability, () => {
    const reading = readAgentControlTopicLearningImport(kind, body.reading_schedule);
    const reviewSchedule = readAgentControlItemLearningImport(kind, body.review_schedule);
    const result = kind === 'item'
      ? createAgentControlMaterial({
          content: content as string, kind, parentId: parentId as string | null, reveal: reveal as string,
          ...(reviewSchedule ? { reviewSchedule } : {})
        }, requestId)
      : createAgentControlMaterial({
          content: content ?? '',
          ...(reading ? { reading } : {}),
          kind: kind as 'folder' | 'topic', parentId: parentId as string | null, title: title as string
        }, requestId);
    replayed = result.replayed;
    return { material: result.material,
      ...(result.readingNodeIds.length ? { reading_changed_ids: result.readingNodeIds } : {}) };
  });
  return !replayed;
}

export async function handleMaterialCreateTextExcerpt(
  request: http.IncomingMessage,
  response: http.ServerResponse,
  options: AgentControlRequestHandlerOptions
) {
  const capability = 'materials.createTextExcerpt';
  const body = await readAuthorizedAgentControlBody(request, response, options, capability);
  if (!body) return;
  const sourceId = readString(body.source_id);
  const expectedUpdatedAt = readString(body.expected_updated_at);
  const { from, to } = body;
  if (!sourceId || !expectedUpdatedAt || typeof from !== 'number' || typeof to !== 'number' ||
      !Number.isSafeInteger(from) || !Number.isSafeInteger(to)) {
    return sendAgentControlInvalidRequest(request, response, options, capability);
  }
  sendMutation(request, response, options, capability, () => {
    const material = createAgentControlTextExcerpt({ expectedUpdatedAt, from, sourceId, to });
    scheduleMirrorSync([material.id]);
    return { material };
  }, sourceId);
}

function isValidRequestId(value: unknown): value is string | undefined {
  return value === undefined || (typeof value === 'string' && /^[a-zA-Z0-9._:-]{1,128}$/u.test(value));
}

function isValidCreateInput(args: {
  body: Record<string, unknown>;
  content: string | null | undefined;
  kind: 'folder' | 'item' | 'topic' | null;
  parentId: string | null | undefined;
  reveal: string | null | undefined;
  title: string | null;
}) {
  if (!args.kind || args.parentId === undefined || args.content === null || args.reveal === null) return false;
  if (utf8ByteLength(args.content ?? '') > AGENT_CONTROL_MATERIAL_WRITE_CONTENT_LIMIT) return false;
  if ((args.reveal?.length ?? 0) > AGENT_CONTROL_MATERIAL_WRITE_REVEAL_LIMIT) return false;
  if (args.kind === 'item') {
    return args.body.title === undefined && Boolean(args.content?.trim()) && Boolean(args.reveal?.trim());
  }
  return Boolean(args.title) && args.body.reveal === undefined;
}

export async function handleMaterialMove(
  request: http.IncomingMessage,
  response: http.ServerResponse,
  options: AgentControlRequestHandlerOptions
) {
  const capability = 'materials.move';
  const body = await readAuthorizedAgentControlBody(request, response, options, capability);
  if (!body) return;
  const id = readString(body.id);
  const expectedUpdatedAt = readString(body.expected_updated_at);
  const parentId = readNullableId(body.parent_id);
  if (!id || !expectedUpdatedAt || parentId === undefined) return sendAgentControlInvalidRequest(request, response, options, capability);
  sendMutation(request, response, options, capability, () => ({
    material: moveAgentControlMaterial({ expectedUpdatedAt, id, parentId })
  }), id);
}

export async function handleMaterialReorder(
  request: http.IncomingMessage,
  response: http.ServerResponse,
  options: AgentControlRequestHandlerOptions
) {
  const capability = 'materials.reorder';
  const body = await readAuthorizedAgentControlBody(request, response, options, capability);
  if (!body) return;
  const parentId = readNullableId(body.parent_id);
  const materialIds = readIds(body.material_ids);
  if (parentId === undefined || !materialIds) return sendAgentControlInvalidRequest(request, response, options, capability);
  sendMutation(request, response, options, capability, () => reorderAgentControlMaterials({ materialIds, parentId }), parentId ?? undefined);
}

export async function handleMaterialRestore(
  request: http.IncomingMessage,
  response: http.ServerResponse,
  options: AgentControlRequestHandlerOptions
) {
  const capability = 'materials.restore';
  const body = await readAuthorizedAgentControlBody(request, response, options, capability);
  if (!body) return;
  const id = readString(body.id);
  const expectedUpdatedAt = readString(body.expected_updated_at);
  if (!id || !expectedUpdatedAt) return sendAgentControlInvalidRequest(request, response, options, capability);
  sendMutation(request, response, options, capability, () => restoreAgentControlMaterial(id, expectedUpdatedAt), id);
}

function sendMutation(
  request: http.IncomingMessage,
  response: http.ServerResponse,
  options: AgentControlRequestHandlerOptions,
  capability: string,
  mutate: () => Record<string, unknown>,
  targetId?: string
) {
  try {
    const payload = mutate();
    recordAgentControlRequest({ capability, options, request, result: 'success', ...(targetId ? { targetId } : {}) });
    sendAgentControlJson(response, 200, payload);
  } catch (error) {
    if (!(error instanceof AgentMaterialMutationError)) throw error;
    recordAgentControlRequest({ capability, errorCategory: error.category, options, request, result: 'failed', ...(targetId ? { targetId } : {}) });
    sendAgentControlJson(response, error.statusCode, { error: error.category });
  }
}

function readString(value: unknown, trim = true) {
  if (typeof value !== 'string') return null;
  return trim ? value.trim() || null : value;
}

function readNullableId(value: unknown): string | null | undefined {
  if (value === null) return null;
  return readString(value) ?? undefined;
}

function readIds(value: unknown) {
  if (!Array.isArray(value)) return null;
  const ids = value.map((item) => readString(item));
  return ids.length > 0 && ids.every(Boolean) && new Set(ids).size === ids.length ? ids as string[] : null;
}
