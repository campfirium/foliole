/* global AbortSignal, fetch */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { NODE_SEA_RELEASE } from '../macos/node-sea-runtime.mjs';

const FEED_URL = 'https://nodejs.org/en/feed/vulnerability.xml';
const RELEASES_URL = 'https://nodejs.org/dist/index.json';

export function pinnedNodeVersions(root) {
  const declared = readFileSync(path.join(root, '.node-version'), 'utf8').trim().replace(/^v/u, '');
  return [...new Set([declared, NODE_SEA_RELEASE.version])].sort();
}

export function parseVulnerabilityFeed(xml) {
  const items = [...xml.matchAll(/<item>([\s\S]*?)<\/item>/gu)].map(([, item]) => {
    const link = /<link>(https:\/\/nodejs\.org\/en\/blog\/vulnerability\/([A-Za-z0-9._-]+))<\/link>/u.exec(item);
    const published = Date.parse(/<pubDate>([^<]+)<\/pubDate>/u.exec(item)?.[1] ?? '');
    if (!link || !Number.isFinite(published)) throw new Error('Unreadable Node vulnerability feed item');
    const title = /<title>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/title>/u.exec(item)?.[1] ?? '';
    return { url: link[1], slug: link[2], title, date: new Date(published).toISOString().slice(0, 10) };
  });
  if (!items.length) throw new Error('Node vulnerability feed has no items');
  return items;
}

// A notice published after a pinned release cannot be covered by it, including one that
// reclassifies an ordinary release later; the release index does not flag those.
export function uncoveredNodeNotices({ versions, releases, notices }) {
  const dates = versions.map(version => {
    const date = releases.find(release => release.version === `v${version}`)?.date;
    if (!date) throw new Error(`Pinned Node ${version} is not in the release index`);
    return { version, date };
  });
  return notices.flatMap(notice => {
    const affected = dates.filter(pinned => notice.date > pinned.date).map(pinned => pinned.version);
    return affected.length ? [{ platform: 'toolchain', package: 'node', advisory: notice.slug, versions: affected,
      severity: 'high', source: notice.url,
      assessment: `${notice.title} — published ${notice.date}, after the pinned release; confirm applicability.` }] : [];
  });
}

export async function collectNodeAdvisories({ root, now = Date.now(), request = fetch }) {
  const base = { checkedAt: new Date(now).toISOString(), source: FEED_URL, findings: [] };
  try {
    const versions = pinnedNodeVersions(root);
    const [releases, feed] = await Promise.all([RELEASES_URL, FEED_URL].map(async url => {
      const response = await request(url, { signal: AbortSignal.timeout(30_000) });
      if (!response.ok) throw new Error(`Node advisory source failed with HTTP ${response.status}: ${url}`);
      return response.text();
    }));
    const notices = parseVulnerabilityFeed(feed);
    const findings = uncoveredNodeNotices({ versions, releases: JSON.parse(releases), notices });
    return { ...base, status: findings.length ? 'findings' : 'clean', findings,
      evidence: { versions: { node: versions }, newestNotice: notices.map(notice => notice.date).sort().at(-1) } };
  } catch (error) {
    return { ...base, status: 'error', reason: error.message };
  }
}
