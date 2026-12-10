import { loadCompanionNodeDocument } from '../../lib/core/database/companionNodeDocumentRead';
import { locateFeedSelectionInTopicText } from '../../lib/core/feed/feedSelectionLocate';
import { saveCompanionFeedItem } from '../shared/platform/companion/runtime/companionFeed';
import { getIosCompanionDatabaseOwner } from '../shared/platform/companion/runtime/iosCompanionDatabaseBootstrap';
import { getSelectionCommandPayloadForContentRanges, type SelectionCommandPayload } from '../shared/selectionCommandPayload';

import type { CompanionFeedWorkspaceSync } from './CompanionFeedTopicReader';
import { createCompanionSelectionAnnotationHandler } from './companionSelectionAnnotationController';
import type { CompanionSelectionAnnotationKind } from './CompanionSelectionAnnotationToolbar';

/** The saved Topic could not be matched to the passage selected on the unsaved post. */
export class FeedAnnotationLocateError extends Error {
  constructor() {
    super('feed_annotation_locate_failed');
  }
}

/**
 * The first annotation on a post not in the library yet: its text is saved as a Topic (a trashed post comes back
 * first), the selected passage is found again in that Topic, and the annotation lands on it. The post's own text
 * is what the reader showed, so the reader body starts at 0.
 */
export async function annotateFeedPostFirst(args: {
  kind: CompanionSelectionAnnotationKind;
  note?: string;
  payload: SelectionCommandPayload;
  postContent: string;
  postId: string;
  workspaceSync: CompanionFeedWorkspaceSync;
}) {
  const saved = await saveCompanionFeedItem(args.postId);
  const nodeId = saved.nodeId;
  const document = await getIosCompanionDatabaseOwner().readInteractiveSnapshot((db) => loadCompanionNodeDocument(db, nodeId));
  if (!document) throw new FeedAnnotationLocateError();
  const topic = document.content;
  const ranges = args.payload.entries.map((entry) => locateFeedSelectionInTopicText(args.postContent, entry.range, topic, 0));
  if (ranges.some((range) => range === null)) throw new FeedAnnotationLocateError();
  const payload = getSelectionCommandPayloadForContentRanges(nodeId, topic, ranges as Array<{ from: number; to: number }>);
  if (!payload) throw new FeedAnnotationLocateError();
  // The Topic has to be in the workspace before the annotation can hang under it.
  await args.workspaceSync.refreshAfterMutation();
  return createCompanionSelectionAnnotationHandler(args.workspaceSync)(args.kind, payload, args.note);
}
