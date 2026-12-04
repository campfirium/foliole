import { readDeltaText, readNestedString, type JsonRpcRecord } from './codexAppServerProtocol.js';

/** One agent message of a turn. A turn may narrate its work in several messages before it answers. */
export interface TurnMessageSegment {
  id: string;
  phase: string | null;
  text: string;
}

export interface TurnReply {
  progress: string[];
  text: string;
}

export function appendAgentMessageDelta(segments: TurnMessageSegment[], params: JsonRpcRecord | undefined) {
  findSegment(segments, readNestedString(params, ['itemId']) ?? '').text += readDeltaText(params);
}

/** Applies `item/started` and `item/completed`: the phase, and on completion the full message text. */
export function applyAgentMessageItem(segments: TurnMessageSegment[], params: JsonRpcRecord | undefined) {
  if (readNestedString(params, ['item', 'type']) !== 'agentMessage') return;
  const id = readNestedString(params, ['item', 'id']);
  if (!id) return;
  const segment = findSegment(segments, id);
  segment.phase = readNestedString(params, ['item', 'phase']) ?? segment.phase;
  const text = readNestedString(params, ['item', 'text']);
  if (text) segment.text = text;
}

/** Only commentary is process narration; answers and messages of unknown phase belong to the reply. */
export function readTurnReply(segments: TurnMessageSegment[]): TurnReply {
  const written = segments.filter((segment) => segment.text.trim());
  return {
    progress: written.filter(isCommentary).map((segment) => segment.text),
    text: written.filter((segment) => !isCommentary(segment)).map((segment) => segment.text).join('\n\n')
  };
}

/** A turn that completes with narration only still answered: its last message is the reply. */
export function readCompletedTurnReply(segments: TurnMessageSegment[]): TurnReply {
  const reply = readTurnReply(segments);
  if (reply.text) return reply;
  return { progress: reply.progress.slice(0, -1), text: reply.progress.at(-1) ?? '' };
}

export function toReplyFields(reply: TurnReply) {
  return {
    ...(reply.progress.length ? { progress: reply.progress } : {}),
    text: reply.text
  };
}

function isCommentary(segment: TurnMessageSegment) {
  return segment.phase === 'commentary';
}

function findSegment(segments: TurnMessageSegment[], id: string) {
  const existing = segments.find((segment) => segment.id === id);
  if (existing) return existing;
  const segment: TurnMessageSegment = { id, phase: null, text: '' };
  segments.push(segment);
  return segment;
}
