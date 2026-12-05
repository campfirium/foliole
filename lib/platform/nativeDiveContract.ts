import type { Dive } from '../core/nodes/dive.js';
import type { DiveTarget } from '../core/nodes/diveTarget.js';

import { NATIVE_COMMANDS } from './nativeCommands.js';

export interface NativeDiveCommandMap {
  [NATIVE_COMMANDS.listDives]: { args: undefined; result: Dive[] };
  [NATIVE_COMMANDS.loadDiveTarget]: { args: { diveId: string }; result: DiveTarget | null };
  [NATIVE_COMMANDS.listDiveTargets]: { args: undefined; result: Record<string, DiveTarget> };
  [NATIVE_COMMANDS.saveDiveTarget]: { args: { diveId: string; target: DiveTarget | null }; result: DiveTarget | null };
  [NATIVE_COMMANDS.createDive]: { args: { title: string; sourceIds: readonly string[] }; result: Dive };
  [NATIVE_COMMANDS.renameDive]: { args: { diveId: string; title: string }; result: Dive };
  [NATIVE_COMMANDS.addDiveSources]: { args: { diveId: string; sourceIds: readonly string[] }; result: Dive };
  [NATIVE_COMMANDS.removeDiveSource]: { args: { diveId: string; sourceId: string }; result: Dive };
  [NATIVE_COMMANDS.convertDiveDirectory]: {
    args: { nodeId: string; target: 'dive' | 'index'; matchedTopics?: { filter: string; ids: readonly string[] } };
    result: string;
  };
}
