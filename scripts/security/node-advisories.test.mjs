// @vitest-environment node
/* global Response */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { NODE_SEA_RELEASE } from '../macos/node-sea-runtime.mjs';
import { collectNodeAdvisories, parseVulnerabilityFeed } from './node-advisories.mjs';

const item = (slug, date) => `<item><title><![CDATA[${slug}]]></title>
  <link>https://nodejs.org/en/blog/vulnerability/${slug}</link><pubDate>${new Date(date).toUTCString()}</pubDate></item>`;
const feed = `<rss><channel>${item('after', '2030-02-01')}${item('same-day', '2030-01-01')}</channel></rss>`;
const releases = JSON.stringify([...new Set(['1.0.0', NODE_SEA_RELEASE.version])]
  .map(version => ({ version: `v${version}`, date: '2030-01-01' })));
const request = async url => new Response(url.endsWith('.json') ? releases : feed);
let root;

beforeAll(() => {
  const base = path.resolve('.tmp/artifacts/node-advisories-tests');
  mkdirSync(base, { recursive: true });
  root = mkdtempSync(path.join(base, 'repo-'));
  writeFileSync(path.join(root, '.node-version'), '1.0.0\n');
});
afterAll(() => rmSync(root, { recursive: true, force: true }));

describe('Node vulnerability notices', () => {
  it('raises a high finding only for notices published after the pinned release', async () => {
    const result = await collectNodeAdvisories({ root, request });
    expect(result.status).toBe('findings');
    expect(result.findings).toMatchObject([{ advisory: 'after', package: 'node', severity: 'high' }]);
    expect(result.findings[0].versions).toContain('1.0.0');
  });
  it('reports an unreadable or unavailable source as an error, never as clean', async () => {
    const failed = await collectNodeAdvisories({ root, request: async () => new Response('', { status: 503 }) });
    expect(failed).toMatchObject({ status: 'error', findings: [] });
    expect(() => parseVulnerabilityFeed('<html></html>')).toThrow('no items');
  });
});
