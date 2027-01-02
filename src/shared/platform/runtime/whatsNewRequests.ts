import { getChangelogRepository } from '../desktop/changelogRepository';
import { openFolioleReleaseLink } from '../releaseLinks';

const OPEN_WHATS_NEW_EVENT = 'foliole:open-whats-new';

/** Shows What's New in the workspace, or the releases page on hosts that cannot read the changelog. */
export async function requestWhatsNew() {
  if (getChangelogRepository()) window.dispatchEvent(new Event(OPEN_WHATS_NEW_EVENT));
  else await openFolioleReleaseLink('releases');
}

export function subscribeWhatsNewRequests(listener: () => void) {
  window.addEventListener(OPEN_WHATS_NEW_EVENT, listener);
  return () => window.removeEventListener(OPEN_WHATS_NEW_EVENT, listener);
}
