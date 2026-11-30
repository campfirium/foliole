// Builds the edge sample library through production desktop write paths.
// Run only through scripts/database/generate-sync-edge-library.mjs; tests reuse the frozen output.
import { createHash } from 'node:crypto';

import { importImageAttachmentBytes } from '../attachments/importImageAttachmentBytes.js';

import { openDatabaseConnection } from './connection.js';
import { deleteNodesPermanently, flushAllDirtyNodeSyncVersions } from './nodeMutations.js';
import { saveNodeReadingState } from './nodeReadingState.js';
import { softDeleteNodesWithParents, restoreNodesWithParents } from './nodeTrashTransitions.js';
import { createVersionedNodeSnapshot, upsertVersionedNodeSnapshot } from './nodeVersionedMutations.js';
import { partitionEditedBody } from './partitionEditedBody.js';
import { applyReviewGrade } from './reviewMutations.js';
import { seedSourceMaterials } from './syncEdgeLibrarySourceSeed.testSupport.js';

/** Shape knobs; the manifest records them so a regenerated library can be compared. */
export const SYNC_EDGE_SHAPE = {
  deepLevels: 40,
  wideChildren: 500,
  longBodyBytes: 1_000_000,
  oversizedBodyBytes: 2_600_000,
  highlights: 60,
  clozes: 40,
  images: 6,
  gradedItems: 20
} as const;

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aV1cAAAAASUVORK5CYII=', 'base64');
const at = (minute: number) => new Date(Date.UTC(2026, 10, 1, 0, minute)).toISOString();
let clock = 0;
const tick = () => at(++clock);

/** Strings that tend to break text handling: CJK, emoji with joiners, RTL, combining marks, NUL, zero-width. */
export const AWKWARD_TEXT = [
  '中文段落，包含全角标点：「引号」、《书名》。',
  'Emoji 👩‍👩‍👧‍👦 🏳️‍🌈 🇨🇳 skin 👍🏽',
  'עברית ומילים בערבית: مرحبا بالعالم',
  'Combining: é ä 가',
  'Zero​width‍join nbsp',
  'NUL here:\u0000end',
  'Markdown edge: **bold *nested*** `code` [link](asset://missing) $$x^2$$ <script>x</script>'
].join('\n\n');

function node(input: { id: string; parent: string | null; kind?: 'topic' | 'folder' | 'item'; title?: string; content?: string;
  reveal?: string | null; anchorLink?: unknown; review?: unknown; imageRegions?: unknown }, newImageReferences?: unknown[]) {
  const time = tick();
  createVersionedNodeSnapshot({
    nodeId: input.id, parentNodeId: input.parent, kind: input.kind ?? 'topic', title: input.title ?? input.id,
    isTitleManual: true, content: input.content ?? '', reveal: input.reveal ?? null,
    anchorLink: (input.anchorLink ?? null) as never, position: null, createdAt: time, updatedAt: time,
    ...(input.review ? { review: input.review as never } : {}),
    ...(input.imageRegions ? { imageRegions: input.imageRegions as never } : {})
  }, newImageReferences ? { newImageReferences: newImageReferences as never } : {});
}

function longBody(bytes: number) {
  const paragraphs: string[] = [];
  let size = 0;
  for (let index = 0; size < bytes; index++) {
    const paragraph = `第${index}段 Paragraph ${index}：${'长文测试 long text 🌊 '.repeat(20)}`;
    size += Buffer.byteLength(paragraph, 'utf8') + 2;
    paragraphs.push(paragraph);
  }
  paragraphs.pop();
  return paragraphs.join('\n\n');
}

interface SeedCard { due: string; last_review: string | null; state: 0 | 1 | 2 | 3; stability: number; difficulty: number;
  elapsed_days: number; scheduled_days: number; reps: number; lapses: number }
const newCard = (due: string): SeedCard => ({ due, last_review: null, state: 0, stability: 0, difficulty: 0,
  elapsed_days: 0, scheduled_days: 0, reps: 0, lapses: 0 });
const initialReview = (due: string) => ({ due, lastReviewAt: null, state: 0, stability: 0, difficulty: 0,
  elapsedDays: 0, scheduledDays: 0, reps: 0, lapses: 0 });

const shape = SYNC_EDGE_SHAPE;

function seedShapes() {
  node({ id: 'edge-root', parent: null, kind: 'folder', title: 'Edge library' });

  // Deep nesting.
  let parent = 'edge-root';
  for (let level = 0; level < shape.deepLevels; level++) {
    const id = `edge-deep-${String(level).padStart(3, '0')}`;
    node({ id, parent, kind: level % 2 ? 'topic' : 'folder', content: `Level ${level}` });
    parent = id;
  }

  // One wide folder.
  node({ id: 'edge-wide', parent: 'edge-root', kind: 'folder', title: 'Wide folder' });
  for (let index = 0; index < shape.wideChildren; index++) {
    node({ id: `edge-wide-${String(index).padStart(5, '0')}`, parent: 'edge-wide', content: `Short ${index}` });
  }
}

function seedBodies() {
  // Bodies at the edges: near the 1 MiB body limit, empty, awkward characters.
  const long = longBody(shape.longBodyBytes);
  node({ id: 'edge-long', parent: 'edge-root', title: '超长文章 Long article', content: long });
  // Past the body limit: the desktop editor stores it as an article split into parts.
  node({ id: 'edge-oversized', parent: 'edge-root', title: '超限文章 Oversized article', content: 'draft' });
  partitionEditedBody({ disposition: 'partition-body', sourceNodeId: 'edge-oversized', expectedContent: 'draft',
    content: longBody(shape.oversizedBodyBytes) });
  node({ id: 'edge-empty', parent: 'edge-root', title: '', content: '' });
  node({ id: 'edge-awkward', parent: 'edge-root', title: '标题 👩‍👩‍👧 עברית', content: AWKWARD_TEXT });

  // Highlights and text clozes anchored into the long article.
  const step = Math.floor(long.length / (shape.highlights + shape.clozes + 1));
  for (let index = 0; index < shape.highlights; index++) {
    const from = step * (index + 1);
    const text = long.slice(from, from + 24);
    node({ id: `edge-highlight-${index}`, parent: 'edge-long', content: text,
      anchorLink: { id: `edge-highlight-anchor-${index}`, kind: 'highlight', locator: { from, to: from + text.length, originalText: text } } });
  }
  for (let index = 0; index < shape.clozes; index++) {
    const from = step * (shape.highlights + index + 1);
    const text = long.slice(from, from + 12);
    node({ id: `edge-cloze-${index}`, parent: 'edge-long', kind: 'item', content: `${long.slice(from - 30, from)}[...]`,
      reveal: text, review: initialReview(at(0)),
      anchorLink: { id: `edge-cloze-anchor-${index}`, kind: 'cloze', locator: { from, to: from + text.length, originalText: text } } });
  }
}

async function seedImages() {
  const references: { storage_key: string; original_name: string; role: 'image' }[] = [];
  let firstAttachment = '';
  for (let index = 0; index < shape.images; index++) {
    const filler = createHash('sha256').update(`edge-image-${index}`).digest();
    const result = await importImageAttachmentBytes({ bytes: Buffer.concat([PNG, filler]), errorSource: 'seed',
      mimeType: 'image/png', originalName: `edge-${index}.png` });
    if (result.status !== 'imported') throw new Error(`edge image ${index}: ${result.status}`);
    references.push({ storage_key: result.storage_key, original_name: `edge-${index}.png`, role: 'image' });
    firstAttachment ||= result.attachment_id;
  }
  node({ id: 'edge-images', parent: 'edge-root', title: 'Images',
    content: references.map((reference, index) => `![figure ${index}](asset://${reference.storage_key})`).join('\n\n') }, references);
  node({ id: 'edge-image-cloze', parent: 'edge-images', kind: 'item', content: 'What is here?', reveal: 'A pixel',
    review: initialReview(at(0)),
    anchorLink: { id: 'edge-image-cloze-anchor', kind: 'cloze', locator: { attachmentId: firstAttachment, x: 0, y: 0, width: 1, height: 1 } },
    imageRegions: [{ attachmentId: firstAttachment, regions: [{ id: 'edge-image-cloze-region', x: 0, y: 0, width: 1, height: 1 }] }] });
}

function seedReviewsAndReading() {
  // Review history on graded items.
  for (let index = 0; index < shape.gradedItems; index++) {
    const id = `edge-graded-${index}`;
    node({ id, parent: 'edge-root', kind: 'item', content: `Question ${index}`, reveal: `Answer ${index}`, review: initialReview(at(0)) });
    let card = newCard(at(0));
    for (let round = 0; round < 3; round++) {
      const reviewedAt = tick();
      const after: SeedCard = { ...card, due: at(clock + 60 * 24 * (round + 1)), last_review: reviewedAt, state: 2,
        stability: 1 + round, difficulty: 5, scheduled_days: round + 1, reps: card.reps + 1 };
      applyReviewGrade({ nodeId: id, grade: ((index + round) % 4 + 1) as 1 | 2 | 3 | 4, reviewedAt,
        schedulerVersion: 'sync-edge-seed', cardBefore: card, cardAfter: after });
      card = after;
    }
  }

  // Reading progress in each state, including an undo stamped with history order.
  const reading = (state: 'active' | 'done' | 'dismissed', nextAt: string) => ({ intervalDurationMs: 86_400_000,
    intervalGrowthFactor: 1.3, lastHandledAt: tick(), nextAt, priority: 3, readingPosition: 0.5, repetitionCount: 1, state });
  const readingTopics = ['active', 'done', 'dismissed', 'postponed', 'undone'] as const;
  for (const kind of readingTopics) {
    const id = `edge-reading-${kind}`;
    node({ id, parent: 'edge-root', content: `Reading ${kind}` });
    const state = kind === 'postponed' || kind === 'undone' ? 'active' : kind;
    const first = reading(state, at(kind === 'postponed' ? 60 * 24 * 30 : 60 * 24));
    saveNodeReadingState({ nodeId: id, reading: first, updatedAt: tick() });
    if (kind === 'undone') {
      saveNodeReadingState({ nodeId: id, reading: reading('dismissed', at(60 * 24)), updatedAt: tick() });
      saveNodeReadingState({ nodeId: id, reading: first, historyOrder: true, updatedAt: tick() } as never);
    }
  }
}

function seedHistoryAndTrash() {
  // Edited history: several versions of one topic.
  node({ id: 'edge-edited', parent: 'edge-root', content: 'Version 0' });
  for (let version = 1; version <= 5; version++) {
    const time = tick();
    upsertVersionedNodeSnapshot({ nodeId: 'edge-edited', parentNodeId: 'edge-root', kind: 'topic', title: 'edge-edited',
      isTitleManual: true, content: `Version ${version} ${AWKWARD_TEXT.slice(0, version * 10)}`, reveal: null,
      anchorLink: null, position: null, createdAt: at(1), updatedAt: time });
  }

  // Trash: one stays trashed, one is restored, one subtree is deleted for good.
  for (const id of ['edge-trashed', 'edge-restored', 'edge-purged']) node({ id, parent: 'edge-root', content: id });
  node({ id: 'edge-purged-child', parent: 'edge-purged', content: 'gone with parent' });
  softDeleteNodesWithParents({ nodeIds: ['edge-trashed', 'edge-restored', 'edge-purged'], deletedAt: tick() } as never);
  flushAllDirtyNodeSyncVersions();
  restoreNodesWithParents({ nodeIds: ['edge-restored'] } as never);
  flushAllDirtyNodeSyncVersions();
  deleteNodesPermanently({ nodeIds: ['edge-purged', 'edge-purged-child'] } as never);
  flushAllDirtyNodeSyncVersions();
}

/** Seeds in a fixed order: the clock stamps every write, so the order is part of the frozen library. */
export async function seedSyncEdgeLibrary() {
  seedShapes();
  seedBodies();
  await seedImages();
  seedReviewsAndReading();
  seedHistoryAndTrash();
  await seedSourceMaterials();

  const sqlite = openDatabaseConnection().sqlite;
  sqlite.pragma('wal_checkpoint(TRUNCATE)');
  return {
    nodes: Number(sqlite.prepare('SELECT COUNT(*) FROM nodes').pluck().get()),
    reviewLogs: Number(sqlite.prepare('SELECT COUNT(*) FROM review_log').pluck().get())
  };
}
