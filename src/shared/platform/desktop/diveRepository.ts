import type { DiveTarget } from '../../../../lib/core/nodes/diveTarget';
import { NATIVE_COMMANDS } from '../../../../lib/platform/nativeCommands';
import { getRuntimeInvoke } from '../runtimeInvoke';

import { rememberDiveTarget } from './diveTargetStore';

type Invoke = NonNullable<ReturnType<typeof getRuntimeInvoke>>;

/** Hosts may support only some operations; the interface offers an entry only when its operation exists. */
export type DiveRepository = Partial<ReturnType<typeof createRuntimeDiveRepository>>;

let browserRepository: DiveRepository | null = null;

export function installBrowserDiveRepository(repository: DiveRepository | null) {
  browserRepository = repository;
}

export function getDiveRepository(): DiveRepository | null {
  const invoke = getRuntimeInvoke();
  return invoke ? createRuntimeDiveRepository(invoke) : browserRepository;
}

function createRuntimeDiveRepository(invoke: Invoke) {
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
