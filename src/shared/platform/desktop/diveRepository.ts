import type { DiveTarget } from '../../../../lib/core/nodes/diveTarget';
import { NATIVE_COMMANDS } from '../../../../lib/platform/nativeCommands';
import { getRuntimeInvoke } from '../runtimeInvoke';

import { rememberDiveTarget } from './diveTargetStore';

export function getDiveRepository() {
  const invoke = getRuntimeInvoke();
  if (!invoke) return null;
  return {
    list: () => invoke(NATIVE_COMMANDS.listDives),
    loadTarget: (diveId: string) => invoke(NATIVE_COMMANDS.loadDiveTarget, { diveId }),
    saveTarget: async (diveId: string, target: DiveTarget | null) => {
      const saved = await invoke(NATIVE_COMMANDS.saveDiveTarget, { diveId, target });
      rememberDiveTarget(diveId, saved);
      return saved;
    },
    create: (title: string) => invoke(NATIVE_COMMANDS.createDive, { title, sourceIds: [] }),
    rename: (diveId: string, title: string) => invoke(NATIVE_COMMANDS.renameDive, { diveId, title }),
    convert: (nodeId: string, target: 'dive' | 'index', matchedTopics?: { filter: string; ids: readonly string[] }) =>
      invoke(NATIVE_COMMANDS.convertDiveDirectory, { nodeId, target, ...(matchedTopics ? { matchedTopics } : {}) }),
    add: (diveId: string, sourceIds: readonly string[]) => invoke(NATIVE_COMMANDS.addDiveSources, { diveId, sourceIds }),
    remove: (diveId: string, sourceId: string) => invoke(NATIVE_COMMANDS.removeDiveSource, { diveId, sourceId })
  };
}
