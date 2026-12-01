// @vitest-environment node
import { afterEach, expect, it } from 'vitest';

import { createCompanionRequestFixture } from '../../../../../test/companionRequestSync.testSupport.js';
import type { CompanionDesktopSyncProgress } from '../../../companionDesktopSyncTypes.js';

const NODES = 60;
let host: Awaited<ReturnType<typeof createCompanionRequestFixture>> | undefined;
afterEach(async () => { await host?.close(); host = undefined; });

it('reports received and pending objects during an ordinary pull', { meta: { calibratedMs: 20000 } }, async () => {
  host = await createCompanionRequestFixture();
  await host.fixture.right.invoke('seed_complete_inventory', { count: NODES, bodyBytes: 400 });
  const events: CompanionDesktopSyncProgress[] = [];

  expect(await host.sync({ onProgress: progress => { events.push(progress); } }))
    .toMatchObject({ remainingStructureChangeCount: 0 });

  const counted = events.filter(event => event.phase === 'structure' && event.total !== null && event.mode !== 'remaining');
  expect(counted.length).toBeGreaterThan(1);
  expect(counted[0]!.completed).toBe(0);
  expect(counted[0]!.total).toBeGreaterThanOrEqual(NODES);
  counted.slice(1).forEach((event, index) => expect(event.completed).toBeGreaterThanOrEqual(counted[index]!.completed));
  expect(counted.at(-1)!.completed).toBe(counted.at(-1)!.total);
});
