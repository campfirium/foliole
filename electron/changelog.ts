import { promises as fs } from 'node:fs';
import path from 'node:path';

import { app, net } from 'electron';

import { APP_LOCALES, appLocaleRouteSegment, type RegisteredAppLocale } from '../lib/core/localization/appLocaleRegistry.js';
import type { ChangelogRelease } from '../lib/platform/nativeChangelogContract.js';

import { requestFeed, type FeedFetch } from './feed/feedHttp.js';
import { processFeedResponseOffMainThread } from './feed/feedParseWorkerClient.js';
import { fetchWithManualRedirect } from './manualRedirectFetch.js';

const CHANGELOG_FILE = 'changelog.json';

export interface ChangelogDeps {
  cachePath: () => string;
  fetch: FeedFetch;
}

const runtimeDeps: ChangelogDeps = {
  cachePath: () => path.join(app.getPath('userData'), CHANGELOG_FILE),
  fetch: (url, init) => fetchWithManualRedirect(net, url, init)
};

export function resolveChangelogUrl(locale: RegisteredAppLocale) {
  return locale === 'en'
    ? 'https://foliole.app/changelog.xml'
    : `https://foliole.app/${appLocaleRouteSegment(locale)}/changelog.xml`;
}

function parseLocale(value: unknown) {
  const locale = APP_LOCALES.find((candidate) => candidate === value);
  if (!locale) throw new Error('Unknown changelog locale.');
  return locale;
}

async function readSavedChangelog(deps: ChangelogDeps, locale: RegisteredAppLocale): Promise<ChangelogRelease[] | null> {
  try {
    const saved = JSON.parse(await fs.readFile(deps.cachePath(), 'utf8')) as { locale?: unknown; releases?: unknown };
    return saved.locale === locale && Array.isArray(saved.releases) ? saved.releases as ChangelogRelease[] : null;
  } catch {
    return null;
  }
}

/** The website's summary runs the first group heading into its first change. */
function withoutLeadingHeading(summary: string | null, content: string) {
  const heading = content.match(/^#+ (.+)/u)?.[1]?.trim();
  return summary && heading && summary.startsWith(`${heading} `) ? summary.slice(heading.length).trimStart() : summary;
}

async function fetchChangelog(deps: ChangelogDeps, locale: RegisteredAppLocale): Promise<ChangelogRelease[]> {
  const url = resolveChangelogUrl(locale);
  const response = await requestFeed(deps.fetch, { allowPrivateNetwork: false, url });
  if (response.kind !== 'ok') throw new Error('The changelog could not be loaded.');
  const feed = await processFeedResponseOffMainThread({ bytes: response.bytes, contentType: response.contentType, url: response.finalUrl });
  const releases = feed.kind === 'feed' ? feed.items.flatMap((item) => {
    const version = item.title.match(/\d+\.\d+\.\d+\S*/u)?.[0];
    return version ? [{
      // The website separates list items with blank lines, which the reader would draw as paragraph spacing.
      content: item.content.replace(/\n{2,}(?=[ \t]*- )/gu, (gap, offset: number, text: string) =>
        /(?:^|\n)[ \t]*- [^\n]*$/u.test(text.slice(0, offset)) ? '\n' : gap),
      publishedAt: item.publishedAt,
      summary: withoutLeadingHeading(item.summary, item.content),
      version
    }] : [];
  }) : [];
  if (releases.length === 0) throw new Error('The changelog has no releases.');
  // The saved copy only serves offline reading, so a full disk must not hide what was just fetched.
  await fs.writeFile(deps.cachePath(), JSON.stringify({ locale, releases })).catch(() => undefined);
  return releases;
}

export async function loadChangelog(args: Record<string, unknown>, deps: ChangelogDeps = runtimeDeps) {
  const locale = parseLocale(args.locale);
  return args.source === 'saved' ? readSavedChangelog(deps, locale) : fetchChangelog(deps, locale);
}
