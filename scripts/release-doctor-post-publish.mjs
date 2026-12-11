import { existsSync } from 'node:fs';
import { get } from 'node:https';
import { join } from 'node:path';

import { createCheck } from './release-doctor-core.mjs';
import { assertPublishedReleaseAssets } from './release-public-assets.mjs';
import { DOWNLOADS_URL } from './release-doctor-site.mjs';
import { IOS_INVITATION } from './ios/testflight-candidate.mjs';

export { checkSiteSync } from './release-doctor-site.mjs';

const MANIFEST_URL = 'https://campfirium.github.io/foliole/releases/update-manifest.json';
const MARKETING_ROOT = 'D:\\C\\foliole-marketing';

function parseJsonResult(result) {
  try {
    return JSON.parse(result.stdout);
  } catch {
    return null;
  }
}

function normalizeBody(value) {
  return String(value ?? '').replaceAll('\r\n', '\n').trim();
}

function classifyGhFailure(result) {
  if (result.error?.code === 'ENOENT') {
    return createCheck('SKIPPED', 'GitHub release remote', 'gh is not installed.');
  }
  const output = `${result.stderr ?? ''}\n${result.stdout ?? ''}`.toLowerCase();
  if (output.includes('authentication') || output.includes('not logged') || output.includes('login')) {
    return createCheck('SKIPPED', 'GitHub release remote', 'gh is not authenticated.');
  }
  return createCheck('UNKNOWN', 'GitHub release remote', `gh release check failed: ${(result.stderr || result.stdout || '').trim()}`);
}

function checkRemoteBody(candidateJson, localBody, phase) {
  if (phase !== 'post') {
    return [];
  }
  const remoteBody = normalizeBody(candidateJson?.body);
  const expectedBody = normalizeBody(localBody);
  if (!remoteBody) {
    return [createCheck('FAIL', 'GitHub release body remote', 'GitHub release body is empty.')];
  }
  return [createCheck(
    remoteBody === expectedBody ? 'PASS' : 'FAIL',
    'GitHub release body remote',
    remoteBody === expectedBody ? 'remote body matches reviewed local body.' : 'remote body differs from reviewed local body.'
  )];
}

function checkRemoteAssets(candidateJson, phase, identity) {
  if (phase !== 'post') {
    return [];
  }
  const assetNames = Array.isArray(candidateJson?.assets)
    ? candidateJson.assets.map((asset) => asset?.name ?? '')
    : [];
  try {
    assertPublishedReleaseAssets(identity, assetNames);
    return [createCheck('PASS', 'GitHub release scoped assets', 'remote assets exactly match release intent.')];
  } catch (error) {
    return [createCheck('FAIL', 'GitHub release scoped assets', error.message)];
  }
}

export function checkGithubReleaseSignals({
  commandRunner, identity, localBody, phase, rootDir, version
}) {
  const candidate = commandRunner('gh', ['release', 'view', `v${version}`, '-R', 'campfirium/foliole', '--json', 'body,isDraft,publishedAt,tagName,url,assets'], rootDir);
  if (candidate.error || candidate.status !== 0) {
    const missing = (candidate.stderr ?? '').toLowerCase().includes('not found');
    if (missing) {
      return [createCheck(phase === 'post' ? 'FAIL' : 'WARN', 'GitHub release remote', `v${version} was not found on GitHub; phase=${phase}.`)];
    }
    return [classifyGhFailure(candidate)];
  }
  const candidateJson = parseJsonResult(candidate);
  const isPublished = candidateJson?.isDraft === false && Boolean(candidateJson?.publishedAt);
  const checks = [
    createCheck(candidateJson?.tagName === `v${version}` ? 'PASS' : 'FAIL', 'GitHub release tag', `GitHub release tag is ${candidateJson?.tagName ?? '<unknown>'}.`),
    createCheck(
      phase === 'post' ? (isPublished ? 'PASS' : 'FAIL') : (candidateJson?.isDraft ? 'PASS' : 'WARN'),
      'GitHub release state',
      `GitHub release draft=${String(candidateJson?.isDraft)} publishedAt=${candidateJson?.publishedAt ?? '<none>'}; phase=${phase}.`
    ),
    ...checkRemoteBody(candidateJson, localBody, phase),
    ...checkRemoteAssets(candidateJson, phase, identity)
  ];
  const latest = commandRunner('gh', ['release', 'view', '-R', 'campfirium/foliole', '--json', 'tagName,isDraft,publishedAt,url'], rootDir);
  if (latest.error || latest.status !== 0) {
    checks.push(createCheck('UNKNOWN', 'GitHub latest release', `latest release check failed: ${(latest.stderr || latest.stdout || '').trim()}`));
    return checks;
  }
  const latestJson = parseJsonResult(latest);
  const expectedLatest = version;
  const latestMatches = latestJson?.tagName === `v${expectedLatest}`;
  checks.push(createCheck(latestMatches ? 'PASS' : (phase === 'post' ? 'FAIL' : 'WARN'), 'GitHub latest release', `GitHub latest is ${latestJson?.tagName ?? '<unknown>'}; expected v${expectedLatest}; phase=${phase}.`));
  return checks;
}

export async function fetchJson(url = MANIFEST_URL) {
  return new Promise((resolve, reject) => {
    get(url, (response) => {
      let body = '';
      response.setEncoding('utf8');
      response.on('data', (chunk) => { body += chunk; });
      response.on('end', () => {
        if ((response.statusCode ?? 500) >= 400) {
          reject(new Error(`HTTP ${response.statusCode}`));
          return;
        }
        resolve(JSON.parse(body));
      });
    }).on('error', reject);
  });
}

export async function checkOnlineManifest(version, identity, fetcher = fetchJson) {
  try {
    const manifest = await fetcher(MANIFEST_URL);
    const release = Array.isArray(manifest.releases) ? manifest.releases.find((entry) => entry?.version === version) : null;
    return [
      createCheck(manifest.latest === version ? 'PASS' : 'FAIL', 'Pages manifest latest', `online latest is ${manifest.latest ?? '<missing>'}.`),
      createCheck(release?.url === `https://github.com/campfirium/foliole/releases/tag/v${version}` ? 'PASS' : 'FAIL', 'Pages manifest release url', `online release URL is ${release?.url ?? '<missing>'}.`),
      createCheck(JSON.stringify([...(release?.platforms ?? [])].sort()) === JSON.stringify([...identity.intent.selectedPlatforms].sort()) ? 'PASS' : 'FAIL', 'Pages manifest release platforms', `online release platforms are ${(release?.platforms ?? []).join(',') || '<missing>'}.`)
    ];
  } catch (error) {
    return [createCheck('UNKNOWN', 'Pages manifest', `online manifest unavailable: ${error.message}`)];
  }
}

// GitHub installers are listed under `platforms`; TestFlight is listed under `storeChannels`.
function downloadDirectoryKeys(registry) {
  const ids = (matches) => registry.platforms.filter(matches).map(({ id }) => id).sort();
  return {
    installers: ids((platform) => platform.deliveryChannel === 'github-release'),
    stores: ids((platform) => platform.deliveryChannel === 'testflight' && platform.status === 'active')
  };
}

function isCurrentDownload(directory, platform, version) {
  if (platform?.deliveryChannel === 'testflight') {
    const channel = directory?.storeChannels?.[platform.id];
    return channel?.status === 'available' && channel.version === version && Boolean(channel.build) &&
      channel.url === IOS_INVITATION;
  }
  const entry = directory?.platforms?.[platform?.id];
  return entry?.status === 'available' && entry.version === version && entry.tag === `v${version}` &&
    entry.url === `https://github.com/campfirium/foliole/releases/download/v${version}/${entry.asset}`;
}

function isStoreReviewPending(directory, platform) {
  if (platform?.deliveryChannel !== 'testflight') return false;
  return ['in-review', 'verifying', 'update-in-review'].includes(directory?.storeChannels?.[platform.id]?.status);
}

export async function checkOnlineDownloadDirectory(version, identity, fetcher = fetchJson) {
  try {
    const directory = await fetcher(DOWNLOADS_URL);
    const platformIds = Object.keys(directory?.platforms ?? {}).sort();
    const storeIds = Object.keys(directory?.storeChannels ?? {}).sort();
    const expected = downloadDirectoryKeys(identity.registry);
    const exactPlatforms = JSON.stringify(platformIds) === JSON.stringify(expected.installers) &&
      expected.stores.every((id) => storeIds.includes(id));
    const notCurrent = identity.intent.selectedPlatforms.filter((id) => !isCurrentDownload(
      directory, identity.registry.platforms.find((platform) => platform.id === id), version
    ));
    // A Release published after the review window keeps a store build in review; the store sync links it once approved.
    const inReview = notCurrent.filter((id) => isStoreReviewPending(directory,
      identity.registry.platforms.find((platform) => platform.id === id)));
    const stale = notCurrent.filter((id) => !inReview.includes(id));
    return [
      createCheck(exactPlatforms ? 'PASS' : 'FAIL', 'Pages download platforms',
        `online platform keys are ${platformIds.join(',') || '<missing>'}; store channels are ${storeIds.join(',') || '<missing>'}.`),
      createCheck(stale.length ? 'FAIL' : (inReview.length ? 'WARN' : 'PASS'), 'Pages selected downloads', stale.length
        ? `selected platforms do not point to exact v${version} downloads: ${stale.join(',')}.`
        : (inReview.length ? `still in store review: ${inReview.join(',')}; other selected platforms point to exact v${version} downloads.`
          : `selected platforms point to exact v${version} downloads.`))
    ];
  } catch (error) {
    return [createCheck('UNKNOWN', 'Pages download directory', `online downloads unavailable: ${error.message}`)];
  }
}

export function checkMarketingPosting(version, marketingRoot = MARKETING_ROOT) {
  if (!existsSync(marketingRoot)) {
    return createCheck('SKIPPED', 'marketing posting file', `marketing checkout is unavailable at ${marketingRoot}.`);
  }
  const postingPath = join(marketingRoot, 'change', `${version}.md`);
  if (!existsSync(postingPath)) {
    return createCheck('WARN', 'marketing posting file', `external posting todo: ${postingPath} is missing.`);
  }
  return createCheck('PASS', 'marketing posting file', `${postingPath} exists.`);
}

export async function collectPostPublishChecks({ fetcher, identity, marketingRoot, phase, version }) {
  if (phase !== 'post') {
    return [];
  }
  return [
    ...(await checkOnlineManifest(version, identity, fetcher)),
    ...(await checkOnlineDownloadDirectory(version, identity, fetcher)),
    checkMarketingPosting(version, marketingRoot)
  ];
}
