import { expect, it } from 'vitest';

import type { AttachmentObservationState } from '../../platform/attachmentMaintenanceContract.js';

import { maintainAttachments, type AttachmentMaintenancePort } from './attachmentMaintenance.js';

function fixture() {
  let state: AttachmentObservationState | null = null;
  const values = { generation: 'db-1', revision: 'r1', scanRevision: 'r1', references: [] as string[],
    files: ['a.png'], trash: [] as string[], unreadable: false, failMove: false, failRemove: [] as string[],
    partials: [] as string[], failPartial: '' };
  const port: AttachmentMaintenancePort = {
    generation: async () => values.generation,
    references: async () => {
      if (values.unreadable) throw new Error('unreadable');
      return { revision: values.scanRevision, storageKeys: values.references };
    },
    inventory: async (trash) => (trash ? values.trash : values.files).map((storageKey) => ({ storageKey, sizeBytes: 10 })),
    readState: async () => state && structuredClone(state),
    writeState: async (next) => { state = structuredClone(next); },
    withStableRevision: async (revision, action) => {
      if (revision !== values.revision) throw new Error('changed');
      return action();
    },
    move: async (key, trash) => {
      if (values.failMove) throw new Error('rename failed');
      const from = trash ? values.files : values.trash;
      const to = trash ? values.trash : values.files;
      from.splice(from.indexOf(key), 1); to.push(key);
    },
    recordObservation: (revision, next) => port.withStableRevision(revision, async () => {
      if (await port.generation() !== next.databaseGeneration) throw new Error('attachment_scan_database_replaced');
      await port.writeState(next);
    }),
    removeTrash: async (key) => {
      if (values.failRemove.includes(key)) throw new Error('attachment_send_busy');
      values.trash.splice(values.trash.indexOf(key), 1);
    },
    idlePartials: async () => [...values.partials],
    removeIdlePartial: async (hash) => {
      if (values.failPartial === hash) throw new Error('attachment_receive_busy');
      values.partials.splice(values.partials.indexOf(hash), 1);
    }
  };
  return { port, values, state: () => state };
}

it('counts at most once per use day and resets re-referenced files', async () => {
  const f = fixture();
  await maintainAttachments(f.port, { action: 'configure', settings: { automatic: false, observationThreshold: 2 } }, 'day-1');
  await maintainAttachments(f.port, { action: 'observe' }, 'day-1');
  await maintainAttachments(f.port, { action: 'observe' }, 'day-1');
  expect(f.state()?.counts['a.png']).toBe(1);
  f.values.references = ['a.png'];
  await maintainAttachments(f.port, { action: 'observe' }, 'day-2');
  expect(f.state()?.counts['a.png']).toBe(0);
  f.values.references = [];
  await maintainAttachments(f.port, { action: 'observe' }, 'day-3');
  await maintainAttachments(f.port, { action: 'observe' }, 'day-4');
  expect(f.state()?.counts['a.png']).toBe(2);
  // Without automatic cleanup nothing is deleted, however long a file stays unused.
  expect(f.values.files).toEqual(['a.png']);
});

it('does not count interrupted, unreadable, or changed scans', async () => {
  const f = fixture();
  f.values.unreadable = true;
  await expect(maintainAttachments(f.port, { action: 'observe' }, 'day-1')).rejects.toThrow('unreadable');
  f.values.unreadable = false; f.values.revision = 'r2';
  await expect(maintainAttachments(f.port, { action: 'observe' }, 'day-1')).rejects.toThrow('changed');
  f.values.revision = 'r1';
  await expect(maintainAttachments(f.port, { action: 'observe' }, 'day-1', AbortSignal.abort())).rejects.toThrow();
  expect(f.state()).toBeNull();
});

it('deletes due files permanently after a new valid observation when automatic cleanup is on', async () => {
  const f = fixture();
  f.values.files = ['a.png', 'used.png'];
  f.values.references = ['used.png'];
  await maintainAttachments(f.port, { action: 'configure', settings: { automatic: true, observationThreshold: 2 } }, 'day-1');
  await maintainAttachments(f.port, { action: 'observe' }, 'day-1');
  expect(f.values.files).toEqual(['a.png', 'used.png']);
  await maintainAttachments(f.port, { action: 'observe' }, 'day-2');
  expect(f.values.files).toEqual(['used.png']);
  expect(f.values.trash).toEqual([]);
  expect(f.state()?.counts).toEqual({ 'used.png': 0 });
});

it('requires thirty complete observations by default and rejects corrupt persisted counts', async () => {
  const f = fixture();
  for (let day = 1; day <= 29; day++) await maintainAttachments(f.port, { action: 'observe' }, `day-${day}`);
  expect((await maintainAttachments(f.port, { action: 'status' }, 'day-29')).eligibleBytes).toBe(0);
  await maintainAttachments(f.port, { action: 'observe' }, 'day-30');
  expect((await maintainAttachments(f.port, { action: 'status' }, 'day-30')).eligibleBytes).toBe(10);
  await f.port.writeState({ ...f.state()!, observationThreshold: 0 });
  await expect(maintainAttachments(f.port, { action: 'status' }, 'day-30')).rejects.toThrow('state_invalid');
  expect(f.values.files).toEqual(['a.png']);
});

it('invalidates conclusions after database replacement', async () => {
  const f = fixture();
  await maintainAttachments(f.port, { action: 'configure', settings: { automatic: false, observationThreshold: 1 } }, 'day-1');
  await maintainAttachments(f.port, { action: 'observe' }, 'day-1');
  expect((await maintainAttachments(f.port, { action: 'status' }, 'day-1')).eligibleBytes).toBe(10);
  f.values.generation = 'restored';
  expect((await maintainAttachments(f.port, { action: 'status' }, 'day-1')).eligibleBytes).toBe(0);
});

it('keeps incomplete incremental scans from advancing observations or starting automatic cleanup', async () => {
  const f = fixture();
  await maintainAttachments(f.port, { action: 'configure', settings: { automatic: true, observationThreshold: 1 } }, 'day-1');
  f.port.references = async () => null;
  expect(await maintainAttachments(f.port, { action: 'observe' }, 'day-1')).toMatchObject({ observationComplete: false });
  expect(f.state()).toMatchObject({ counts: {}, lastObservationDay: null });
  expect(f.values.files).toEqual(['a.png']);
});

it('lists unreferenced files with their days and deletes only chosen files still unreferenced now', async () => {
  const f = fixture();
  f.values.files = ['a.png', 'b.pdf', 'c.jpg', 'used.png'];
  f.values.references = ['used.png'];
  await maintainAttachments(f.port, { action: 'configure', settings: { automatic: false, observationThreshold: 2 } }, 'day-1');
  await maintainAttachments(f.port, { action: 'observe' }, 'day-1');
  await maintainAttachments(f.port, { action: 'observe' }, 'day-2');
  f.values.references = ['used.png', 'c.jpg'];
  await maintainAttachments(f.port, { action: 'observe' }, 'day-2');
  f.values.references = ['used.png'];

  const listed = await maintainAttachments(f.port, { action: 'unreferenced' }, 'day-2');
  expect('unreferenced' in listed && listed.unreferenced?.map((file) => [file.storageKey, file.observedDays]))
    .toEqual([['a.png', 2], ['b.pdf', 2], ['c.jpg', 0]]);

  // A topic started using b.pdf after the list was shown.
  f.values.references = ['used.png', 'b.pdf'];
  expect(await maintainAttachments(f.port, { action: 'delete-files', storageKeys: ['a.png', 'b.pdf', 'c.jpg', 'used.png'] }, 'day-2'))
    .toEqual({ deleted: ['a.png', 'c.jpg'], kept: ['b.pdf', 'used.png'] });
  expect(f.values.files).toEqual(['b.pdf', 'used.png']);
  expect(f.values.trash).toEqual([]);
});

it('moves nothing when another writer committed between reading references and the check', async () => {
  const f = fixture();
  f.values.scanRevision = 'r0';
  await expect(maintainAttachments(f.port, { action: 'delete-files', storageKeys: ['a.png'] }, 'day-1')).rejects.toThrow('changed');
  expect(f.values.files).toEqual(['a.png']);
  expect(f.values.trash).toEqual([]);
});

it('keeps a file it cannot remove now and returns it to the attachment folder on the next run', async () => {
  const f = fixture();
  f.values.files = ['a.png', 'b.png'];
  f.values.failRemove = ['b.png'];
  expect(await maintainAttachments(f.port, { action: 'delete-files', storageKeys: ['a.png', 'b.png'] }, 'day-1'))
    .toEqual({ deleted: ['a.png'], kept: ['b.png'] });
  expect(f.values.trash).toEqual(['b.png']);
  await maintainAttachments(f.port, { action: 'status' }, 'day-1');
  expect(f.values.files).toEqual(['b.png']);
  expect(f.values.trash).toEqual([]);
});

it('returns files left aside by an earlier version or an interrupted run, with their days reset', async () => {
  const f = fixture();
  await maintainAttachments(f.port, { action: 'observe' }, 'day-1');
  await f.port.writeState({ ...f.state()!, counts: { 'a.png': 1, 'old.pdf': 40 } });
  f.values.trash = ['old.pdf'];
  const status = await maintainAttachments(f.port, { action: 'status' }, 'day-1');
  expect(f.values.files).toEqual(['a.png', 'old.pdf']);
  expect(f.state()?.counts).toEqual({ 'a.png': 1 });
  expect(status.usedBytes).toBe(20);
});

it('refuses a batch larger than one reference check covers', async () => {
  const f = fixture();
  const keys = Array.from({ length: 101 }, (_, index) => `${index}.png`);
  await expect(maintainAttachments(f.port, { action: 'delete-files', storageKeys: keys }, 'day-1')).rejects.toThrow('batch_too_large');
});

it('removes idle partial downloads that no missing attachment still needs, with automatic cleanup off', async () => {
  const f = fixture();
  const [unused, present, wanted, busy] = ['1', '2', '3', '4'].map((digit) => digit.repeat(64)) as [string, string, string, string];
  f.values.files = [`${present}.png`];
  f.values.references = [`${present}.png`, `${wanted}.pdf`];
  f.values.partials = [busy, unused, present, wanted];
  f.values.failPartial = busy;
  expect(await maintainAttachments(f.port, { action: 'observe' }, 'day-1')).toEqual({ observationComplete: true });
  expect(f.values.partials).toEqual([busy, wanted]);
  f.values.failPartial = '';
  f.values.references = [];
  await maintainAttachments(f.port, { action: 'observe' }, 'day-2');
  expect(f.values.partials).toEqual([]);
});
