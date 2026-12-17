import { fork, type ChildProcess } from 'node:child_process';
import { promises as fs, existsSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

import { build } from 'vite';

import type { NativeWorkspaceAnchorLink } from '../../lib/platform/nativeWorkspaceNodeContract.js';

export { readDesktopFramedSyncLibraryEvidence } from './desktopFramedSyncTwoProcessEvidence.js';

export type DesktopFramedSyncFixtureSnapshot = Readonly<{
  databasePath: string;
  deviceId: string;
  origin: string;
  pid: number;
  stateRoot: string;
  workspace: unknown;
}>;

import { requestSyncFixtureIdentity } from './desktopRequestSyncFixtureIdentity.js';

type PendingReply = Readonly<{
  reject(error: Error): void;
  resolve(value: unknown): void;
}>;

type FixtureReply = Readonly<{ error?: string; id: number; result?: unknown }>;

export type DesktopFramedSyncFixtureProcess = ReturnType<typeof startFixtureProcess>;

export async function createDesktopFramedSyncTwoProcessFixture(compiledScript?: string, fileStorage = false, requestMembership = false) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'foliole-framed-sync-two-process-'));
  await fs.symlink(
    path.resolve('node_modules'),
    path.join(root, 'node_modules'),
    process.platform === 'win32' ? 'junction' : 'dir'
  );
  const script = path.join(root, 'desktop-framed-sync-fixture.mjs');
  if (compiledScript) {
    await fs.copyFile(compiledScript, script);
    await buildFixtureEntry(path.join(root, 'attachmentReferenceWorker.js'),
      'electron/attachments/attachmentReferenceWorker.ts');
  }
  else await buildDesktopFramedSyncFixture(script);
  const memberId = (name: 'desktop-a' | 'desktop-b' | 'desktop-c') => requestMembership ? requestSyncFixtureIdentity(name).identity_key : name;
  let left = startFixtureProcess({ fileStorage, deviceId: memberId('desktop-a'), root: path.join(root, 'a'), script });
  let right = startFixtureProcess({ fileStorage, deviceId: memberId('desktop-b'), root: path.join(root, 'b'), script });
  try {
    // Separate devices never seed their special roots in the same millisecond; parallel init can, and the
    // byte-identical concurrent roots then converge by random version id instead of a resolution version.
    const leftSnapshot = await left.init();
    const rightSnapshot = await right.init();
    return {
      get left() { return left; },
      leftSnapshot,
      async restartLeft() {
        await left.close();
        left = startFixtureProcess({ fileStorage, deviceId: memberId('desktop-a'), root: path.join(root, 'a'), script });
        return { process: left, snapshot: await left.init() };
      },
      get right() { return right; },
      rightSnapshot,
      root,
      async startThird() {
        const third = startFixtureProcess({ fileStorage, deviceId: memberId('desktop-c'), root: path.join(root, 'c'), script });
        return { process: third, snapshot: await third.init() };
      },
      async restartRight() {
        await right.close();
        right = startFixtureProcess({ fileStorage, deviceId: memberId('desktop-b'), root: path.join(root, 'b'), script });
        return { process: right, snapshot: await right.init() };
      }
    };
  } catch (error) {
    await Promise.allSettled([left.close(), right.close()]);
    throw error;
  }
}

export async function buildDesktopFramedSyncFixture(outputPath: string, activationDns = false) {
  await buildFixtureEntry(outputPath, 'electron/sync/desktopFramedSyncTwoProcess.fixture.ts', activationDns);
  await buildFixtureEntry(path.join(path.dirname(outputPath), 'attachmentReferenceWorker.js'),
    'electron/attachments/attachmentReferenceWorker.ts');
}

async function buildFixtureEntry(outputPath: string, input: string, activationDns = false) {
  await build({
    build: {
      emptyOutDir: false,
      minify: false,
      outDir: path.dirname(outputPath),
      rolldownOptions: {
        external: (id) => !(activationDns && id === '@foliole/desktop-dnssd') &&
          id !== 'electron' && !id.startsWith('.') && !path.isAbsolute(id),
        input,
        output: {
          banner: "import { createRequire as __createRequire } from 'node:module'; const require = __createRequire(import.meta.url);",
          codeSplitting: false,
          entryFileNames: path.basename(outputPath),
          format: 'esm'
        },
        platform: 'node'
      },
      ssr: true
    },
    configFile: false,
    logLevel: 'silent',
    plugins: [{
      enforce: 'pre',
      name: 'desktop-framed-sync-fixture-isolation',
      resolveId(id, importer) {
        if (activationDns && id === '@foliole/desktop-dnssd')
          return path.resolve('electron/sync/desktopSyncGroupActivationDns.fixture.ts');
        if (id === 'electron') {
          return path.resolve('electron/sync/backupRestoreSyncGroup.electron.fixture.ts');
        }
        if (importer && id.startsWith('.') && id.endsWith('.js')) {
          const source = path.resolve(path.dirname(importer), `${id.slice(0, -3)}.ts`);
          if (existsSync(source)) return source;
        }
        return null;
      }
    }],
    ssr: { noExternal: ['electron'] }
  });
}

type FixtureProcessInput = Readonly<{ deviceId: string; root: string; script: string; fileStorage: boolean }>;

function startFixtureProcess(input: FixtureProcessInput) {
  const child = fork(input.script, [], {
    env: fixtureEnvironment(input),
    execPath: process.execPath,
    serialization: 'advanced',
    stdio: ['ignore', 'pipe', 'pipe', 'ipc']
  });
  let diagnostics = '';
  let sequence = 0;
  const pending = new Map<number, PendingReply>();
  child.stdout?.on('data', (data) => { diagnostics += String(data); });
  child.stderr?.on('data', (data) => {
    diagnostics += String(data);
    if (fixtureEnvironment(input).FOLIOLE_REQUEST_SYNC_DIAGNOSTICS === '1') process.stderr.write(data);
  });
  child.on('message', (value: FixtureReply) => {
    const reply = pending.get(value.id);
    if (!reply) return;
    pending.delete(value.id);
    if (value.error) reply.reject(new Error(value.error));
    else reply.resolve(value.result);
  });
  child.on('exit', (code, signal) => {
    for (const reply of pending.values()) {
      reply.reject(new Error(`fixture_exited:${code ?? signal}\n${diagnostics}`));
    }
    pending.clear();
  });
  const send = (action: string, args: Readonly<Record<string, unknown>> = {}) =>
    new Promise<unknown>((resolve, reject) => {
      if (!child.connected) { reject(new Error(`fixture_unavailable\n${diagnostics}`)); return; }
      const id = ++sequence;
      pending.set(id, { reject, resolve });
      child.send({ action, args, id }, (error) => {
        if (!error) return;
        pending.delete(id);
        reject(error);
      });
    });
  return {
    child,
    diagnostics: () => diagnostics, invoke: send,
    init: async () => parseSnapshot(await send('init')),
    seed: async (args: Readonly<{
      anchorLink?: NativeWorkspaceAnchorLink; content: string; frontmatter?: string; kind?: 'folder' | 'item' | 'topic'; nodeId: string;
      parentNodeId?: string; title: string; updatedAt?: string
    }>) =>
      parseSnapshot(await send('seed', args)),
    seedResource: (args: Readonly<{ bytes: Uint8Array; includeImageInBody?: boolean; mimeType?: string; nodeId: string }>) => seedResource(send, args),
    seedRelationReview: async (role: 'receiver' | 'receiver_conflict' | 'sender') =>
      parseSnapshot(await send('seed_relation_review', { role })),
    snapshot: async () => parseSnapshot(await send('snapshot')),
    synchronize: (peerOrigin: string, nodeId?: string) => send('sync', { nodeId, peerOrigin }),
    synchronizeBatch: (peerOrigin: string, nodeIds: readonly string[]) =>
      send('syncBatch', { nodeIds, peerOrigin }),
    async close() {
      try { if (child.connected) await send('close'); } finally { await terminate(child); }
    }
  };
}

function fixtureEnvironment(input: FixtureProcessInput) {
  return {
    ...process.env,
    FOLIOLE_REQUEST_SYNC_DIAGNOSTICS: process.env.FOLIOLE_REQUEST_SYNC_DIAGNOSTICS ?? (process.env.CI ? '1' : '0'),
    ELECTRON_RUN_AS_NODE: '1',
    FOLIOLE_TEST_FRAMED_FILE_STORAGE: input.fileStorage ? '1' : '0',
    FOLIOLE_ELECTRON_TEST_STATE_ROOT: input.root,
    FOLIOLE_FRAMED_SYNC_DEVICE_ID: input.deviceId,
    FOLIOLE_DESKTOP_FRAMED_SYNC_PROCESS_MODULE: pathToFileURL(input.script).href
  };
}

async function seedResource(send: (action: string, args?: Readonly<Record<string, unknown>>) => Promise<unknown>,
  args: Readonly<{ bytes: Uint8Array; includeImageInBody?: boolean; nodeId: string }>) {
  const value = await send('seed_resource', args);
  if (!isRecord(value) || typeof value.hash !== 'string' || typeof value.storageKey !== 'string') {
    throw new Error('fixture_resource_seed_invalid');
  }
  return { hash: value.hash, storageKey: value.storageKey };
}

function parseSnapshot(value: unknown): DesktopFramedSyncFixtureSnapshot {
  if (!isRecord(value) || typeof value.databasePath !== 'string' ||
      typeof value.deviceId !== 'string' || typeof value.origin !== 'string' ||
      typeof value.pid !== 'number' || typeof value.stateRoot !== 'string') {
    throw new Error('fixture_snapshot_invalid');
  }
  return { databasePath: value.databasePath, deviceId: value.deviceId, origin: value.origin,
    pid: value.pid, stateRoot: value.stateRoot, workspace: value.workspace };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function terminate(child: ChildProcess) {
  return new Promise<void>((resolve) => {
    if (child.exitCode !== null || child.signalCode !== null) { resolve(); return; }
    child.once('exit', () => resolve());
    child.kill();
  });
}
