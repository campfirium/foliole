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
