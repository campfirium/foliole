// @vitest-environment node
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { loadChangelog, type ChangelogDeps } from './changelog.js';

vi.mock('electron', () => ({ app: {}, net: {} }));

const ATOM = `<?xml version="1.0"?><feed xmlns="http://www.w3.org/2005/Atom"><title>Foliole</title>
<entry><id>a</id><title>Foliole v0.9.3</title><published>2027-01-01T11:25:31Z</published>
<content type="html">&lt;h3&gt;New&lt;/h3&gt;&lt;ul&gt;&lt;li&gt;First&lt;/li&gt;&lt;li&gt;Second&lt;/li&gt;&lt;/ul&gt;&lt;h3&gt;Fixed&lt;/h3&gt;&lt;ul&gt;&lt;li&gt;Third&lt;/li&gt;&lt;/ul&gt;</content></entry>
<entry><id>b</id><title>Foliole v0.9.2</title><published>2026-12-01T00:00:00Z</published><content type="html">&lt;p&gt;Older&lt;/p&gt;</content></entry></feed>`;

let directory: string;
let fetchImpl: ReturnType<typeof vi.fn>;
let deps: ChangelogDeps;

beforeEach(async () => {
  directory = await mkdtemp(path.join(os.tmpdir(), 'foliole-changelog-'));
  fetchImpl = vi.fn(async () => new Response(ATOM, { headers: { 'content-type': 'application/xml' } }));
  deps = { cachePath: () => path.join(directory, 'changelog.json'), fetch: fetchImpl as unknown as ChangelogDeps['fetch'] };
});

afterEach(() => rm(directory, { force: true, recursive: true }));

it('reads the website changelog in the chosen language and keeps it for reading offline', async () => {
  await expect(loadChangelog({ locale: 'pt-BR', source: 'saved' }, deps)).resolves.toBeNull();

  const releases = await loadChangelog({ locale: 'pt-BR', source: 'network' }, deps);
  expect(fetchImpl.mock.calls[0]?.[0]).toBe('https://foliole.app/pt/changelog.xml');
  expect(releases?.map(({ version }) => version)).toEqual(['0.9.3', '0.9.2']);
  expect(releases?.[0]?.content).toBe('### New\n\n- First\n- Second\n\n### Fixed\n\n- Third');

  expect(releases?.[0]?.summary).toMatch(/^First/u);

  await expect(loadChangelog({ locale: 'pt-BR', source: 'saved' }, deps)).resolves.toEqual(releases);
  await expect(loadChangelog({ locale: 'de', source: 'saved' }, deps)).resolves.toBeNull();
});

it('keeps the saved copy when the website does not answer', async () => {
  const releases = await loadChangelog({ locale: 'en', source: 'network' }, deps);
  fetchImpl.mockResolvedValue(new Response('', { status: 503 }));
  await expect(loadChangelog({ locale: 'en', source: 'network' }, deps)).rejects.toThrow();
  await expect(loadChangelog({ locale: 'en', source: 'saved' }, deps)).resolves.toEqual(releases);
});

it('rejects a locale Foliole does not have', async () => {
  await expect(loadChangelog({ locale: '../x', source: 'network' }, deps)).rejects.toThrow('Unknown changelog locale.');
  expect(fetchImpl).not.toHaveBeenCalled();
});
