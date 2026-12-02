import { assertExactReleaseAssets } from './release-asset-contract.mjs';
import { createPlatformDownloadDirectory, currentPlatformRelease, platformDownloadAddress } from './release-download-directory.mjs';
import { IOS_INVITATION } from './ios/testflight-candidate.mjs';
import { PLAY_PACKAGE } from './android/play-api.mjs';

const IOS_PENDING = '(In Review)';
const PLAY_PENDING = 'Play (In Review)';
const PLAY_LINK = `[Play](https://play.google.com/apps/testing/${PLAY_PACKAGE})`;

const layout = {
  macos: ['macOS', 'Apple Silicon', 'DMG'],
  windows: ['Windows', 'x64', 'EXE'],
  linux: ['Linux (Experimental)', 'x64', 'DEB'],
  ios: ['iPhone', 'TestFlight'],
  android: ['Android', 'Open Testing', 'APK']
};

function platformLinks(platform, entry, release) {
  if (entry.status !== 'available') return [];
  const links = [{ label: layout[platform.id][2], url: entry.url }];
  if (platform.id === 'linux') {
    const asset = platform.managedAssets.find(name => name.endsWith('.AppImage'))?.replaceAll('{version}', entry.version);
    if (!asset || !release.assets?.some(item => item.name === asset)) throw new Error('Linux AppImage download asset is missing');
    links.push({ label: 'AppImage', url: `https://github.com/campfirium/foliole/releases/download/v${entry.version}/${asset}` });
  }
  return links;
}

export function createReleaseDownloadTable({ identity, manifest, candidate, publishedReleases, review = {} }) {
  const { registry, intent } = identity;
  if (candidate?.tag_name !== `v${intent.version}` || candidate.draft !== true || candidate.target_commitish !== identity.sourceSha) {
    throw new Error('Download preview requires the exact unpublished Draft and source');
  }
  assertExactReleaseAssets(identity, (candidate.assets ?? []).map(asset => asset.name));
  const selected = new Set(intent.selectedPlatforms);
  const previous = createPlatformDownloadDirectory({ manifest, publishedReleases,
    registry: { ...registry, platforms: registry.platforms.filter(platform => !selected.has(platform.id)) } });
  const columns = Object.keys(layout).map(id => registry.platforms.find(platform => platform.id === id))
    .filter(platform => platform?.status === 'active').map(platform => {
    const [header, channel] = layout[platform.id];
    if (platform.deliveryChannel === 'testflight') {
      return { header, channel, version: selected.has(platform.id) ? intent.version : undefined,
        links: [{ label: 'TestFlight', url: IOS_INVITATION }],
        // Like a new Play build, a newly selected iPhone build starts as pending; the TestFlight status sync swaps in the
        // plain link once Apple approves it. Pass review.ios === false only when Apple has already approved the build.
        status: selected.has(platform.id) && review.ios !== false ? IOS_PENDING : undefined };
    }
    if (platform.deliveryChannel !== 'github-release') throw new Error('Unsupported release download channel');
    const entry = selected.has(platform.id) ? { ...platformDownloadAddress(platform, intent.version), status: 'available' } : previous.platforms[platform.id];
    const release = selected.has(platform.id) ? candidate : publishedReleases[currentPlatformRelease(manifest, platform.id)?.version];
    // A new Android build starts as pending; the channel status sync swaps in the Play link once it is available.
    // A carried-over build is already on Play.
    const play = platform.id === 'android' && entry?.status === 'available'
      ? (selected.has(platform.id) ? PLAY_PENDING : PLAY_LINK) : undefined;
    return { header, channel, status: play,
      version: entry?.status === 'available' ? entry.version : undefined,
      links: platformLinks(platform, entry, release) };
  });
  return { columns, table: renderTable(columns) };
}

function renderTable(columns) {
  const row = values => `| ${values.join(' | ')} |`;
  const versions = columns.map(column => column.version);
  const rows = ['---', '', row(columns.map(column => `**${column.header}**`)), row(columns.map(() => ':---:')),
    row(columns.map(column => column.channel))];
  if (new Set(versions.filter(Boolean)).size > 1) rows.push(row(versions.map(version => version ?? '—')));
  rows.push(row(columns.map(column => [
    ...column.links.map(link => `[${link.label}](${link.url})`), column.status
  ].filter(Boolean).join(column.header === 'iPhone' ? ' ' : ' · ') || 'Not available')));
  return rows.join('\n');
}

export function assertReleaseDownloadTable(body, expected) {
  const actual = String(body).trim().split('\n').map(line => line.trim());
  const approved = expected.table.split('\n');
  const normalize = line => line.startsWith('|') ? line.split('|').map(cell => cell.trim()).join('|') : line;
  const tail = actual.slice(-approved.length).map(normalize);
  const allowed = approved.map(normalize);
  const android = expected.columns.findIndex(column => column.header === 'Android');
  if (android >= 0 && expected.columns[android].status === PLAY_PENDING) {
    const cells = tail.at(-1).split('|');
    cells[android + 1] = cells[android + 1]?.replace(` · ${PLAY_LINK}`, ` · ${PLAY_PENDING}`);
    tail[tail.length - 1] = cells.join('|');
  }
  const ios = expected.columns.findIndex(column => column.header === 'iPhone');
  if (ios >= 0 && expected.columns[ios].status === IOS_PENDING) {
    // Accept the pending marker or the plain link the status sync leaves once Apple approves the build.
    const cells = tail.at(-1).split('|');
    const link = `[TestFlight](${IOS_INVITATION})`;
    if (cells[ios + 1] === link) cells[ios + 1] = `${link} ${IOS_PENDING}`;
    tail[tail.length - 1] = cells.join('|');
  }
  if (tail.some((line, index) => line !== allowed[index]) || tail.length !== allowed.length) {
    throw new Error('Download table must list every active platform with the verified layout, versions, and links');
  }
  return body;
}
