// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { mutateTopicText } from '../../lib/core/sync/topicTextMutation.js';

import type { RestorePeer } from './requestSyncRestoreRecovery.testSupport.js';
import { afterMerge, apply, before, mergeFixture, STARTERS, version } from './syncGroupMerge.testSupport.js';

let fixture: Awaited<ReturnType<typeof mergeFixture>>;
beforeEach(async () => { fixture = await mergeFixture(); });
afterEach(() => fixture.close());

interface Other { alternative_id: string; body_text: string; status: string }

function others(peer: RestorePeer) {
  return peer.sqlite.prepare('SELECT alternative_id, body_text, status FROM node_text_alternatives').all() as Other[];
}

type Side = 'edited' | 'edited then trashed' | 'trashed';

/** Both libraries start from one topic, change it apart, then merge. */
async function diverge(joiner: Side, group: Side) {
  const base = version('topic', 'base');
  await fixture.share(base);
  for (const [peer, side, name] of [[fixture.joiner, joiner, 'j'], [fixture.group, group, 'g']] as const) {
    const body = name === 'j' ? 'Joiner edit' : 'The longer group edit';
    const edit = side === 'trashed' ? base : version('topic', `${name}-edit`, base, { body });
    if (side !== 'trashed') await apply(peer, edit);
    if (side !== 'edited') await apply(peer, version('topic', `${name}-trash`, edit, { trashedAt: before(1) }));
  }
  fixture.merge();
}

/** The shown body and the one still waiting for the user, equal on both sides. */
async function outcome(starter: string) {
  const { topic } = await fixture.sync(starter);
  await fixture.sync(starter);
  expect(others(fixture.group)).toEqual(others(fixture.joiner));
  return { topic, waiting: others(fixture.joiner).map((row) => `${row.status}: ${row.body_text}`) };
}

describe.each(STARTERS)('bodies edited on both sides, rounds started by the %s', (starter) => {
  it.each([
    ['edited', 'edited then trashed'], ['edited then trashed', 'edited'], ['edited', 'edited']
  ] as const)('keeps the other body waiting when the joiner %s and the group %s', async (joiner, group) => {
    await diverge(joiner, group);

    const { topic, waiting } = await outcome(starter);

    const rest = ['Joiner edit', 'The longer group edit'].filter((body) => body !== topic);
    expect(rest).toHaveLength(1);
    expect(waiting).toEqual([`available: ${rest[0]}`]);
  });

  it.each([
    ['edited', 'trashed', 'Joiner edit'], ['trashed', 'edited', 'The longer group edit']
  ] as const)('keeps nothing waiting when the joiner %s and the group %s', async (joiner, group, body) => {
    await diverge(joiner, group);

    expect(await outcome(starter)).toEqual({ topic: body, waiting: [] });
  });

  it('keeps nothing waiting for a topic both sides trashed', async () => {
    await diverge('edited then trashed', 'edited then trashed');

    expect(await outcome(starter)).toEqual({ topic: 'trashed', waiting: [] });
  });

  it('does not bring a dismissed body back', async () => {
    await diverge('edited', 'edited then trashed');
    await fixture.sync(starter);
    await mutateTopicText(fixture.joiner.db, { nodeId: 'topic', alternativeId: others(fixture.joiner)[0]!.alternative_id,
      action: 'dismissed', now: afterMerge(), versionId: 'dismissed-version', hostName: 'source' });

    await fixture.sync(starter);

    expect(others(fixture.joiner).map((row) => row.status)).toEqual(['dismissed']);
  });
});
