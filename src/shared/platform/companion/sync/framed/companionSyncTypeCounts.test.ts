import { expect, it } from 'vitest';

import type { FramedSyncInventoryDifference } from '../../../../../../lib/core/sync/framedSyncInventory.js';

import { createSyncDeliveredObjects } from './companionSyncTypeCounts.js';

function difference(direction: FramedSyncInventoryDifference['direction'], objectType: string,
  globalId: string, permanentlyDeleted?: true) {
  return { direction, objectType, globalId, sourceSnapshot: { permanentlyDeleted } } as unknown as FramedSyncInventoryDifference;
}

it('counts each direction by type once per id and keeps permanent deletion records apart from nodes', () => {
  const delivered = createSyncDeliveredObjects();
  expect(delivered.typeCounts()).toEqual({ receivedByType: {}, sentByType: {} });
  for (const item of [difference('remote_to_local', 'node', 'a'), difference('remote_to_local', 'node', 'a'),
    difference('remote_to_local', 'node', 'b'), difference('remote_to_local', 'node', 'gone', true),
    difference('remote_to_local', 'parent_child_order', 'a'), difference('local_to_remote', 'setting', 'theme')]) {
    delivered.add(item, item.globalId);
  }
  expect(delivered.typeCounts()).toEqual({
    receivedByType: { node: 2, permanent_deletion: 1, parent_child_order: 1 }, sentByType: { setting: 1 } });
  expect([...delivered.received]).toEqual(['a', 'b', 'gone']);
  expect([...delivered.sent]).toEqual(['theme']);
});
