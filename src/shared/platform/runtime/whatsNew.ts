import { APP_SETTINGS_STORAGE_KEYS } from '../../config/appSettings';
import { getWhitelistedLocalStorageItem, setWhitelistedLocalStorageItem } from '../storage';
import { compareVersionStrings, type UpdateManifest } from '../updateCheckModel';
import { releaseMatchesTarget, resolveRuntimeUpdateTarget, type UpdateTarget } from '../updateTarget';

/** Installations older than this record have never been told about the features that arrived in 0.9.3. */
const REVIEWED_BEFORE_TRACKING = '0.9.2';

/** Starts the record on first use. A fresh installation has nothing to catch up on. */
export function readWhatsNewReviewedVersion(currentVersion: string, usedBefore: boolean) {
  const stored = getWhitelistedLocalStorageItem(APP_SETTINGS_STORAGE_KEYS.whatsNewReviewedVersion);
  if (stored) return stored;
  const initial = usedBefore ? REVIEWED_BEFORE_TRACKING : currentVersion;
  writeWhatsNewReviewedVersion(initial);
  return initial;
}

export function writeWhatsNewReviewedVersion(version: string) {
  setWhitelistedLocalStorageItem(APP_SETTINGS_STORAGE_KEYS.whatsNewReviewedVersion, version);
}

/** Releases marked `whatsNew` that arrived after the reviewed version, up to the running one. */
export function selectUnseenWhatsNewReleases(
  manifest: UpdateManifest | null,
  reviewedVersion: string,
  currentVersion: string,
  target: UpdateTarget = resolveRuntimeUpdateTarget()
) {
  return (manifest?.releases ?? []).filter((release) =>
    release.whatsNew === true
      && releaseMatchesTarget(release, target)
      && compareVersionStrings(release.version, reviewedVersion) > 0
      && compareVersionStrings(release.version, currentVersion) <= 0
  );
}
