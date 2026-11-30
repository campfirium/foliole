// A desktop turns nodes it changed while applying (a child moved to Inbox, say) into versions before every sync
// read and write. The phone has no such step, so none is taken for it here.
import { flushAllDirtyNodeSyncVersions } from '../database/nodeMutations.js';

import { asDesktop } from './syncDesktopSwitch.testSupport.js';
import type { SimDevice } from './syncSimulatorWorld.testSupport.js';

export async function publishPending(...devices: SimDevice[]) {
  for (const device of devices) {
    if (device.desktop && device.peer.sqlite.prepare('SELECT 1 FROM nodes WHERE sync_dirty = 1').get()) {
      await asDesktop(device.peer, () => { flushAllDirtyNodeSyncVersions(); });
    }
  }
}
