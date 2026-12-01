// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { afterMerge, apply, before, mergeFixture, STARTERS, version } from './syncGroupMerge.testSupport.js';

let fixture: Awaited<ReturnType<typeof mergeFixture>>;
beforeEach(async () => { fixture = await mergeFixture(); });
afterEach(() => fixture.close());

describe.each(STARTERS)('content trashed before the merge, rounds started by the %s', (starter) => {
  it('brings back an item the group had trashed', async () => {
    const base = version('topic', 'base');
    await fixture.share(base);
    await apply(fixture.group, version('topic', 'g-trash', base, { trashedAt: before(1) }));
    fixture.merge();

    expect(await fixture.sync(starter)).toEqual({ topic: 'Body topic' });
  });

  it('keeps the joining edit of an item the group had trashed', async () => {
    const base = version('topic', 'base');
    await fixture.share(base);
    await apply(fixture.joiner, version('topic', 'j-edit', base, { body: 'Joiner edit' }));
    await apply(fixture.group, version('topic', 'g-trash', base, { trashedAt: before(1) }));
    fixture.merge();

    expect(await fixture.sync(starter)).toEqual({ topic: 'Joiner edit' });
  });

  it('keeps the group edit of an item the joining device had trashed', async () => {
    const base = version('topic', 'base');
    await fixture.share(base);
    await apply(fixture.joiner, version('topic', 'j-trash', base, { trashedAt: before(1) }));
    await apply(fixture.group, version('topic', 'g-edit', base, { body: 'Group edit' }));
    fixture.merge();

    expect(await fixture.sync(starter)).toEqual({ topic: 'Group edit' });
  });

  it('brings the trashed folder back with the item the group still used', async () => {
    const folder = version('folder', 'folder-base', undefined, { folder: true, body: '' });
    const child = version('child', 'child-base', undefined, { parentId: 'folder' });
    await fixture.share(folder, child);
    await apply(fixture.joiner, version('folder', 'folder-trash', folder, { trashedAt: before(1) }),
      version('child', 'child-trash', child, { trashedAt: before(1) }));
    await apply(fixture.group, version('child', 'child-edit', child, { body: 'Group edit' }));
    fixture.merge();

    expect(await fixture.sync(starter)).toEqual({ child: 'Group edit', folder: '' });
  });

  it('brings back only the part of a trashed subtree the joining device held', async () => {
    const folder = version('folder', 'folder-base', undefined, { folder: true, body: '' });
    const child = version('child', 'child-base', undefined, { parentId: 'folder' });
    await fixture.share(folder, child);
    const groupOnly = version('group-only', 'only-base', undefined, { parentId: 'folder' });
    await apply(fixture.group, groupOnly);
    await apply(fixture.group, version('folder', 'folder-trash', folder, { trashedAt: before(1) }),
      version('child', 'child-trash', child, { trashedAt: before(1) }),
      version('group-only', 'only-trash', groupOnly, { trashedAt: before(1) }));
    fixture.merge();

    expect(await fixture.sync(starter)).toEqual({ child: 'Body child', folder: '', 'group-only': 'trashed' });
  });
});

describe.each(STARTERS)('group content under a folder trashed before the merge, rounds started by the %s', (starter) => {
  const folder = version('folder', 'folder-base', undefined, { folder: true, body: '' });
  const trash = (record: typeof folder) =>
    version(record.object_id, `${record.object_id}-trash`, record, { trashedAt: before(1) });

  it('brings back every folder above a note the joining device never had', async () => {
    const inner = version('inner', 'inner-base', undefined, { folder: true, body: '', parentId: 'folder' });
    const sibling = version('sibling', 'sibling-base', undefined, { parentId: 'folder' });
    await fixture.share(folder, inner, sibling);
    await apply(fixture.joiner, trash(folder), trash(inner), trash(sibling));
    await apply(fixture.group, version('group-only', 'only-base', undefined, { parentId: 'inner' }));
    fixture.merge();

    expect(await fixture.sync(starter))
      .toEqual({ folder: '', 'group-only': 'Body group-only', inner: '', sibling: 'trashed' });
  });

  it('brings back the folder of an item the group edited', async () => {
    const item = version('item', 'item-base', undefined, { parentId: 'folder' });
    item.snapshot.kind = 'item';
    await fixture.share(folder, item);
    await apply(fixture.joiner, trash(folder), trash(item));
    await apply(fixture.group, version('item', 'item-edit', item, { body: 'Group edit' }));
    fixture.merge();

    expect(await fixture.sync(starter)).toEqual({ folder: '', item: 'Group edit' });
  });

  it('leaves a folder the group trashed around a card it still holds', async () => {
    const child = version('child', 'child-base', undefined, { parentId: 'folder' });
    await apply(fixture.group, folder, child);
    await apply(fixture.group, trash(folder));
    fixture.merge();

    expect(await fixture.sync(starter)).toEqual({ child: 'Body child', folder: 'trashed' });
  });

  it('leaves a folder trashed when the group moved its content elsewhere', async () => {
    const child = version('child', 'child-base', undefined, { parentId: 'folder' });
    const other = version('other', 'other-base', undefined, { folder: true, body: '' });
    await fixture.share(folder, other, child);
    await apply(fixture.joiner, trash(folder), trash(child));
    await apply(fixture.group, version('child', 'child-move', child, { parentId: 'other' }));
    fixture.merge();

    expect((await fixture.sync(starter)).folder).toBe('trashed');
  });
});

describe.each(STARTERS)('deletions that stay, rounds started by the %s', (starter) => {
  it('leaves an item trashed when both sides had trashed it', async () => {
    const base = version('topic', 'base');
    await fixture.share(base);
    await apply(fixture.joiner, version('topic', 'j-trash', base, { trashedAt: before(1) }));
    const edit = version('topic', 'g-edit', base, { body: 'Group edit' });
    await apply(fixture.group, edit);
    await apply(fixture.group, version('topic', 'g-trash', edit, { trashedAt: before(3) }));
    fixture.merge();

    expect(await fixture.sync(starter)).toEqual({ topic: 'trashed' });
  });

  it('keeps a deletion made after the join', async () => {
    const base = version('topic', 'base');
    await fixture.share(base);
    fixture.merge();
    await apply(fixture.group, version('topic', 'g-trash', base, { trashedAt: afterMerge() }));

    expect(await fixture.sync(starter)).toEqual({ topic: 'trashed' });
  });

  it('does not bring the built-in sample back', async () => {
    const base = version('welcome-to-foliole', 'base');
    await fixture.share(base);
    await apply(fixture.group, version('welcome-to-foliole', 'g-trash', base, { trashedAt: before(1) }));
    fixture.merge();

    expect(await fixture.sync(starter)).toEqual({ 'welcome-to-foliole': 'trashed' });
  });

  it('keeps daily deletion behaviour without a merge', async () => {
    const base = version('topic', 'base');
    await fixture.share(base);
    await apply(fixture.group, version('topic', 'g-trash', base, { trashedAt: before(1) }));

    expect(await fixture.sync(starter)).toEqual({ topic: 'trashed' });
  });
});
