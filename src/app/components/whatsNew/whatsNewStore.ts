import { useEffect, useMemo } from 'react';
import { create } from 'zustand';

import type { ChangelogRelease } from '../../../../lib/platform/nativeChangelogContract';
import type { AppLocale } from '../../../shared/localization/appLanguage';
import { useLocalization } from '../../../shared/localization/LocalizationProvider';
import { useAppVersion } from '../../../shared/platform/appVersion';
import { getChangelogRepository } from '../../../shared/platform/desktop/changelogRepository';
import { getActiveFeedReaderAdapter, useWhatsNewViewOpen } from '../feed/feedViewStore';

interface WhatsNewState {
  /** The running version, shown first: the website can already list a newer one. */
  installedVersion: string | null;
  locale: AppLocale | null;
  releases: readonly ChangelogRelease[];
  /** Major line the list is narrowed to, such as "0.9"; null lists every version. */
  series: string | null;
  status: 'failed' | 'loading' | 'ready';
  /** The version picked by the reader; null stays on the running version, or the newest one listed. */
  version: string | null;
}

const CLOSED_STATE: WhatsNewState = { installedVersion: null, locale: null, releases: [], series: null, status: 'loading', version: null };

export const useWhatsNewStore = create<WhatsNewState>(() => CLOSED_STATE);

export function releaseSeries(version: string) {
  return version.split('.').slice(0, 2).join('.');
}

export function listWhatsNewSeries(releases: readonly ChangelogRelease[]) {
  const counts = new Map<string, number>();
  releases.forEach(({ version }) => counts.set(releaseSeries(version), (counts.get(releaseSeries(version)) ?? 0) + 1));
  return [...counts].map(([series, count]) => ({ count, series }));
}

export function selectWhatsNewReleases({ releases, series }: Pick<WhatsNewState, 'releases' | 'series'>) {
  return series === null ? releases : releases.filter(({ version }) => releaseSeries(version) === series);
}

export function selectCurrentWhatsNewRelease(state: Pick<WhatsNewState, 'installedVersion' | 'releases' | 'series' | 'version'>) {
  const listed = selectWhatsNewReleases(state);
  return listed.find(({ version }) => version === state.version)
    ?? listed.find(({ version }) => version === state.installedVersion)
    ?? listed[0]
    ?? null;
}

export function showWhatsNewSeries(series: string | null) {
  useWhatsNewStore.setState({ series, version: null });
}

export function showWhatsNewVersion(version: string) {
  useWhatsNewStore.setState({ version });
}

/** Shows the saved copy at once, then what the website has now. */
export async function loadWhatsNew(locale: AppLocale) {
  const repository = getChangelogRepository();
  useWhatsNewStore.setState({ locale, releases: [], status: 'loading' });
  const show = (releases: readonly ChangelogRelease[]) => {
    // A slow answer for a language the reader has left since must not replace the current one.
    if (useWhatsNewStore.getState().locale === locale) useWhatsNewStore.setState({ releases, status: 'ready' });
  };
  const saved = await repository?.loadSaved(locale).catch(() => null);
  if (saved) show(saved);
  const fresh = await repository?.fetch(locale).catch(() => null);
  if (fresh) show(fresh);
  else if (!saved && useWhatsNewStore.getState().locale === locale) useWhatsNewStore.setState({ status: 'failed' });
}

/** Loads the changelog in the interface language while What's New is showing, and forgets the place on leaving. */
export function useWhatsNewSession() {
  const { locale } = useLocalization();
  const installedVersion = useAppVersion();
  useEffect(() => useWhatsNewStore.setState({ installedVersion }), [installedVersion]);
  useEffect(() => void loadWhatsNew(locale), [locale]);
  useEffect(() => () => useWhatsNewStore.setState(CLOSED_STATE), []);
}

export function formatWhatsNewDate(publishedAt: string, locale: AppLocale) {
  return new Intl.DateTimeFormat(locale, { dateStyle: 'medium' }).format(new Date(publishedAt));
}

export function formatWhatsNewMarkdown(release: ChangelogRelease, locale: AppLocale) {
  return [
    `# Foliole ${release.version}`,
    ...(release.publishedAt ? [formatWhatsNewDate(release.publishedAt, locale)] : []),
    release.content
  ].join('\n\n');
}

/** The open release's outline for the right sidebar, in place of the hidden library Topic's. */
export function useWhatsNewOutlineDocument() {
  const { locale, t } = useLocalization();
  const open = useWhatsNewViewOpen();
  const release = useWhatsNewStore(selectCurrentWhatsNewRelease);
  return useMemo(() => open ? {
    activePosition: 0,
    content: release ? formatWhatsNewMarkdown(release, locale) : '',
    contextId: `whats-new:${release?.version ?? ''}`,
    emptyDescription: t('desktop.workspace.whatsNew'),
    onRevealPosition: (position: number) => getActiveFeedReaderAdapter()?.revealPosition(position)
  } : undefined, [locale, open, release, t]);
}
