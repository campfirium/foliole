import {
  compareVersionStrings,
  type UpdateManifest,
  type UpdateRelease,
  type UpdateReleaseNotes,
  type UpdateReleaseNotesCatalog
} from '../updateCheckModel';
import { releaseMatchesTarget, resolveRuntimeUpdateTarget, type UpdateTarget } from '../updateTarget';

export interface PlatformReleaseNotesSection {
  release: UpdateRelease;
  releaseNotes: UpdateReleaseNotes;
}

export interface ReleaseNoteGroup {
  heading: string | null;
  notes: string[];
}

// Display order of change groups. Published catalogs use these fixed English and Simplified Chinese headings.
const RELEASE_NOTE_HEADING_ORDER = new Map([
  ['New', 0], ['新增', 0],
  ['Improved', 1], ['优化', 1], ['改进', 1],
  ['Changed', 2], ['变更', 2],
  ['Fixed', 3], ['修复', 3]
]);

// Shared and platform-limited notes each carry their own headings, so equal headings are merged for display.
export function groupReleaseNotes(notes: string[]): ReleaseNoteGroup[] {
  const groups = new Map<string | null, string[]>();
  let heading: string | null = null;
  for (const note of notes) {
    if (RELEASE_NOTE_HEADING_ORDER.has(note)) {
      heading = note;
      continue;
    }
    const group = groups.get(heading);
    if (group) group.push(note);
    else groups.set(heading, [note]);
  }
  const rank = (value: string | null) => value === null ? -1 : RELEASE_NOTE_HEADING_ORDER.get(value) ?? -1;
  return [...groups]
    .map(([groupHeading, groupNotes]) => ({ heading: groupHeading, notes: groupNotes }))
    .sort((left, right) => rank(left.heading) - rank(right.heading));
}

export function resolvePlatformReleaseNotes(notes: UpdateReleaseNotes | null | undefined, platform: string) {
  if (!notes) return null;
  const combined = [...notes.notes, ...(notes.platformNotes?.[platform] ?? [])];
  if (!combined.length && !notes.summary) return null;
  return { ...notes, notes: combined };
}

export function selectPlatformReleaseNoteSections(
  manifest: UpdateManifest | null,
  catalog: UpdateReleaseNotesCatalog | null | undefined,
  currentVersion: string | null,
  latestVersion: string | null,
  target: UpdateTarget = resolveRuntimeUpdateTarget()
): PlatformReleaseNotesSection[] {
  if (!manifest || !catalog || !currentVersion || !latestVersion) return [];
  return manifest.releases
    .filter((release) =>
      compareVersionStrings(release.version, currentVersion) > 0
        && compareVersionStrings(release.version, latestVersion) <= 0
    )
    .map((release) => ({
      release,
      releaseNotes: resolvePlatformReleaseNotes(catalog[release.version], target.platform)
    }))
    .filter((entry): entry is PlatformReleaseNotesSection => Boolean(entry.releaseNotes))
    .sort((left, right) => compareVersionStrings(right.release.version, left.release.version));
}

/** What the running version brought, for reading after the update is installed. */
export function selectInstalledReleaseNoteSections(
  manifest: UpdateManifest | null,
  catalog: UpdateReleaseNotesCatalog | null | undefined,
  currentVersion: string,
  target: UpdateTarget = resolveRuntimeUpdateTarget()
): PlatformReleaseNotesSection[] {
  const release = manifest?.releases.find((entry) => compareVersionStrings(entry.version, currentVersion) === 0);
  const releaseNotes = release ? resolvePlatformReleaseNotes(catalog?.[release.version], target.platform) : null;
  return release && releaseNotes ? [{ release, releaseNotes }] : [];
}

export function selectSkippedPlatformReleases(
  manifest: UpdateManifest | null,
  currentVersion: string | null,
  latestVersion: string | null,
  target: UpdateTarget = resolveRuntimeUpdateTarget()
) {
  if (!manifest || !currentVersion || !latestVersion) return [];
  return manifest.releases
    .filter((release) =>
      releaseMatchesTarget(release, target)
        && compareVersionStrings(release.version, currentVersion) > 0
        && compareVersionStrings(release.version, latestVersion) <= 0
    )
    .sort((left, right) => compareVersionStrings(right.version, left.version));
}
