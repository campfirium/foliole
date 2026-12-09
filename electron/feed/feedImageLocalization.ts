import { loadNodeBodyResolution } from '../../lib/core/database/nodeBodyResolution.js';
import { isNodeBeingEdited } from '../attachments/imageAddressMigrationNode.js';
import { openDatabaseConnection } from '../database/connection.js';
import { loadOrCreateDesktopHostName } from '../database/hostProfile.js';
import { ImageLocalizationContext, type ImageLocalizationResult } from '../import/imageLocalizationContext.js';
import { notifyWorkspaceContentChanged } from '../ipc/workspaceContentChangedEvents.js';
import { scheduleMirrorSync } from '../mirror/mirrorSyncScheduler.js';

import { applyLocalizedFeedBody, type LocalizedFeedBodyOutcome } from './feedImageLocalizationApply.js';

const BACKGROUND_IMAGE_BUDGET_MS = 120_000;

type Localize = (markdown: string) => Promise<Pick<ImageLocalizationResult, 'imageSources' | 'resourceReferences' | 'text'>>;

const downloadImages: Localize = (markdown) =>
  new ImageLocalizationContext({ deadlineAt: Date.now() + BACKGROUND_IMAGE_BUDGET_MS }).localizeMarkdown(markdown);

/**
 * Runs once after a text-only Feed save: downloads the post's remote images, then swaps them into the saved Topic.
 * It never retries. A Topic held open in an editor, or whose text moved while the images downloaded, keeps its
 * remote links, and so does every image that fails to download.
 */
export async function localizeSavedFeedTopicImages(nodeId: string, localize: Localize = downloadImages): Promise<LocalizedFeedBodyOutcome> {
  const driver = openDatabaseConnection().driver;
  if (isNodeBeingEdited(driver, nodeId)) return { status: 'skipped_editing' };
  const body = loadNodeBodyResolution(driver, nodeId);
  if (!body || body.status !== 'resolved') return { status: 'skipped_missing' };
  const localized = await localize(body.content);
  const outcome = applyLocalizedFeedBody(openDatabaseConnection().driver, nodeId, body.content, localized, loadOrCreateDesktopHostName());
  if (outcome.status === 'applied') {
    scheduleMirrorSync(outcome.changedIds);
    notifyWorkspaceContentChanged(null, { workspaceScope: { kind: 'nodes', nodeIds: outcome.changedIds } });
  }
  return outcome;
}
