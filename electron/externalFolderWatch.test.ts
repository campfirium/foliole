// @vitest-environment node

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { createExternalFolderWatch, type ExternalFolderWatchArgs, type ExternalFolderWatchTarget } from './externalFolderWatch.js';
import type { ExternalFolderRoot, ExternalFolderWatchListener } from './externalFolderWatchRoot.js';

const MINUTE = 60_000;

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

interface OpenWatch {
  closed: boolean;
  fail: (error: unknown) => void;
  report: ExternalFolderWatchListener;
  root: string;
}

function target(id: string, overrides: Partial<ExternalFolderWatchTarget> = {}): ExternalFolderWatchTarget {
  return { excluded_dirs: ['private'], folder_path: `/${id}`, id, ...overrides };
}

const present = (root: string, identity = '1'): ExternalFolderRoot => ({ identity, kind: 'present', realPath: root });

function setup(initial = [target('a')]) {
  let targets = initial;
  const roots = new Map<string, ExternalFolderRoot>(initial.map((item) => [item.folder_path, present(item.folder_path)]));
  const watches: OpenWatch[] = [];
  const scans: Parameters<ExternalFolderWatchArgs['scan']>[0][] = [];
  const refusal = { error: null as Error | null };
  const silent = new Set<string>();
  const remote = new Set<string>();
  const watch = createExternalFolderWatch({
    isRemoteRoot: async (root) => remote.has(root),
    loadTargets: async () => targets,
    readRoot: (folderPath) => silent.has(folderPath)
      ? new Promise<ExternalFolderRoot>(() => undefined)
      : Promise.resolve(roots.get(folderPath) ?? { kind: 'missing' }),
    scan: async (request) => { scans.push(request); },
    watch: (root, report, fail) => {
      if (refusal.error) throw refusal.error;
      const open: OpenWatch = { closed: false, fail, report, root };
      watches.push(open);
      return { close: () => { open.closed = true; } };
    }
  });
  return {
    openWatches: () => watches.filter((item) => !item.closed),
    refusal, remote, roots, scans, silent,
    setTargets: (next: ExternalFolderWatchTarget[]) => { targets = next; },
    watch, watches
  };
}

const settle = (ms = 0) => vi.advanceTimersByTimeAsync(ms);

async function started(initial?: ExternalFolderWatchTarget[]) {
  const fixture = setup(initial);
  await fixture.watch.reconcile();
  fixture.scans.length = 0;
  return fixture;
}

it('watches a folder before its first scan and then never scans an idle folder again', async () => {
  const fixture = setup();
  await fixture.watch.reconcile();

  expect(fixture.openWatches().map((item) => item.root)).toEqual(['/a']);
  expect(fixture.scans).toEqual([{ folderId: 'a' }]);
  await settle(24 * 60 * MINUTE);
  expect(fixture.scans).toEqual([{ folderId: 'a' }]);
  // The one timer left only reads the roots.
  expect(vi.getTimerCount()).toBe(1);
});

it('gathers a burst of reports into one look at the reported paths', async () => {
  const fixture = await started();
  const [open] = fixture.openWatches();

  open!.report(false, 'note.md');
  open!.report(true, 'sub');
  open!.report(true, 'note.md');
  await settle(1000);
  expect(fixture.scans).toEqual([]);
  await settle(1000);

  expect(fixture.scans).toEqual([{
    changes: [{ relativePath: 'note.md', renamed: true }, { relativePath: 'sub', renamed: true }], folderId: 'a'
  }]);
});

it('does not wait for quiet forever while writes keep coming', async () => {
  const fixture = await started();
  const [open] = fixture.openWatches();

  for (let second = 0; second < 20; second += 1) {
    open!.report(false, 'journal.md');
    await settle(1000);
  }

  expect(fixture.scans.length).toBe(1);
});

it('ignores reports that cannot change a stored document', async () => {
  const fixture = await started();
  const [open] = fixture.openWatches();

  open!.report(true, '.git/objects/ab');
  open!.report(true, '.obsidian/workspace.json');
  open!.report(true, 'private/secret.md');
  open!.report(true, 'sub/.DS_Store');
  open!.report(false, 'picture.png');
  open!.report(false, 'sub');
  await settle(MINUTE);

  expect(fixture.scans).toEqual([]);
});

it('scans the whole folder when a report carries no path or there are too many paths', async () => {
  const fixture = await started();
  const [open] = fixture.openWatches();

  open!.report(false, null);
  open!.report(false, 'note.md');
  await settle(2000);
  expect(fixture.scans).toEqual([{ folderId: 'a' }]);

  for (let index = 0; index <= 500; index += 1) open!.report(true, `note-${index}.md`);
  await settle(2000);
  expect(fixture.scans).toEqual([{ folderId: 'a' }, { folderId: 'a' }]);
});

it('watches again and scans the folder after the watch reports an error', async () => {
  const fixture = await started();
  const [first] = fixture.openWatches();

  first!.fail(new Error('EPERM'));
  await settle();

  expect(first!.closed).toBe(true);
  expect(fixture.openWatches()).toHaveLength(1);
  expect(fixture.scans).toEqual([{ folderId: 'a' }]);
});

it('falls back to scheduled scans when a watch keeps failing', async () => {
  const fixture = await started();

  fixture.openWatches()[0]!.fail(new Error('EPERM'));
  await settle();
  fixture.openWatches()[0]!.fail(new Error('EPERM'));
  await settle();
  expect(fixture.openWatches()).toHaveLength(0);
  fixture.scans.length = 0;

  await settle(14 * MINUTE);
  expect(fixture.scans).toEqual([]);
  await settle(MINUTE);
  expect(fixture.scans).toEqual([{ folderId: 'a' }]);
  expect(fixture.openWatches()).toHaveLength(1);
});

it('scans a folder that cannot be watched on a schedule until a watch can be set up', async () => {
  const fixture = setup();
  fixture.refusal.error = new Error('EMFILE');
  await fixture.watch.reconcile();
  fixture.scans.length = 0;

  await settle(15 * MINUTE);
  expect(fixture.scans).toEqual([{ folderId: 'a' }]);
  fixture.refusal.error = null;
  await settle(15 * MINUTE);
  expect(fixture.scans).toHaveLength(2);
  await settle(60 * MINUTE);
  expect(fixture.scans).toHaveLength(2);
});

it('keeps scanning a network folder on a schedule beside its watch', async () => {
  const fixture = setup();
  fixture.remote.add('/a');
  await fixture.watch.reconcile();
  fixture.scans.length = 0;

  expect(fixture.openWatches()).toHaveLength(1);
  await settle(30 * MINUTE);
  expect(fixture.scans).toEqual([{ folderId: 'a' }, { folderId: 'a' }]);
});

it('looks for an absent folder and scans it once it is back', async () => {
  const fixture = setup();
  fixture.roots.delete('/a');
  await fixture.watch.reconcile();
  fixture.scans.length = 0;

  await settle(30 * MINUTE);
  expect(fixture.scans).toEqual([]);
  fixture.roots.set('/a', present('/a'));
  await settle(MINUTE);

  expect(fixture.scans).toEqual([{ folderId: 'a' }]);
  expect(fixture.openWatches()).toHaveLength(1);
});

it('notices a disk that leaves and returns without a single report', async () => {
  const fixture = await started();

  fixture.roots.delete('/a');
  await settle(MINUTE);
  expect(fixture.openWatches()).toHaveLength(0);
  expect(fixture.scans).toEqual([{ folderId: 'a' }]);
  await settle(30 * MINUTE);
  expect(fixture.scans).toHaveLength(1);

  fixture.roots.set('/a', present('/a'));
  await settle(MINUTE);
  expect(fixture.openWatches()).toHaveLength(1);
  expect(fixture.scans).toEqual([{ folderId: 'a' }, { folderId: 'a' }]);
});

it('lets go of a folder that went away or was replaced and scans it whole', async () => {
  const fixture = await started();

  fixture.openWatches()[0]!.report(true, 'a');
  fixture.roots.delete('/a');
  await settle(2000);
  expect(fixture.openWatches()).toHaveLength(0);
  expect(fixture.scans).toEqual([{ folderId: 'a' }]);

  fixture.roots.set('/a', present('/a', '2'));
  await settle(MINUTE);
  fixture.scans.length = 0;
  fixture.openWatches()[0]!.report(true, 'note.md');
  fixture.roots.set('/a', present('/a', '3'));
  await settle(2000);
  expect(fixture.scans).toEqual([{ folderId: 'a' }]);
  expect(fixture.openWatches()).toHaveLength(1);
});

it('follows added, removed and reconfigured folders without scanning them itself', async () => {
  const fixture = await started([target('a'), target('b')]);
  const [a] = fixture.openWatches();
  fixture.roots.set('/moved', present('/moved'));

  fixture.setTargets([target('a'), target('b', { folder_path: '/moved' })]);
  await fixture.watch.sync();

  expect(a!.closed).toBe(false);
  expect(fixture.openWatches().map((item) => item.root)).toEqual(['/a', '/moved']);
  fixture.setTargets([]);
  await fixture.watch.sync();
  expect(fixture.openWatches()).toHaveLength(0);
  expect(fixture.scans).toEqual([]);
});

it('keeps following the other folders while one drive does not answer', async () => {
  const fixture = await started([target('a'), target('b')]);
  fixture.silent.add('/a');
  fixture.openWatches()[0]!.report(true, 'note.md');
  await settle(5 * MINUTE);

  fixture.openWatches()[1]!.report(true, 'note.md');
  await settle(2000);
  fixture.roots.delete('/b');
  await settle(MINUTE);

  expect(fixture.scans).toEqual([
    { changes: [{ relativePath: 'note.md', renamed: true }], folderId: 'b' }, { folderId: 'b' }
  ]);
  await fixture.watch.stop();
});

it('releases every folder when stopped, including reports still waiting', async () => {
  const fixture = await started();
  fixture.openWatches()[0]!.report(true, 'note.md');

  await fixture.watch.stop();
  await settle(60 * MINUTE);

  expect(fixture.openWatches()).toHaveLength(0);
  expect(fixture.scans).toEqual([]);
  expect(vi.getTimerCount()).toBe(0);
});
