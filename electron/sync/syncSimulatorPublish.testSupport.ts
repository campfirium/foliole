// What each device turns into versions before every sync read and write: a desktop every node it changed while
// applying (a child moved to Inbox, say), the phone those whose place changed.
import { flushAllDirtyNodeSyncVersions } from '../database/nodeMutations.js';

import { asDesktop } from './syncDesktopSwitch.testSupport.js';
import type { SimDevice } from './syncSimulatorWorld.testSupport.js';

export async function publishPending(...devices: SimDevice[]) {
  for (const device of devices) {
    if (!device.desktop) {
      const { publishCompanionNodePlacements } = await import(
        '../../src/shared/platform/companion/runtime/companionNodePlacementPublication.js');
      await publishCompanionNodePlacements(device.peer.db);
    } else if (device.peer.sqlite.prepare('SELECT 1 FROM nodes WHERE sync_dirty = 1').get()) {
      await asDesktop(device.peer, () => { flushAllDirtyNodeSyncVersions(); });
    }
  }
}
