import { toCycleRow, type CycleStoredRow } from '../../../../lib/core/flow/cycleFlowTypes';
import { cycleStateToSave, type DailyFlowStore } from '../../../../lib/core/flow/dailyFlowStore';
import type { DeepDiveDueRange } from '../../../../lib/core/flow/deepDiveFlow';
import { readDiveNode } from '../../../../lib/core/nodes/dive';
import type { WorkspaceState } from '../../../store/workspaceStoreTypes';
import { resolveDiveFlowMemberIds } from '../../diveMembership';

import { browserDailyFlowFacts } from './browserDailyFlowFacts';
import { emptyBrowserDailyFlow } from './browserDailyFlowState';

export type BrowserFlowWorkspace = Pick<WorkspaceState, 'nodesById' | 'nodeOrder' | 'trashedNodeIds' | 'diveTargets'> & {
  browserDailyFlow?: import('./browserDailyFlowState').BrowserDailyFlowState;
};

function readBrowserDiveMembers(state: BrowserFlowWorkspace, id: string) {
  const dive = state.trashedNodeIds.includes(id) ? null : readDiveNode(state.nodesById[id]);
  return dive ? resolveDiveFlowMemberIds(state, dive) : [];
}

/** The browser reading of `readDeepDiveDueRows`: members' stored due times, in due order. */
function readBrowserDeepDiveDue(state: BrowserFlowWorkspace, memberIds: readonly string[], range: DeepDiveDueRange) {
  const from = Date.parse(range.from);
  const before = range.before ? Date.parse(range.before) : Infinity;
  const reviewedBefore = Date.parse(range.reviewedBefore);
  const rows = memberIds.flatMap(id => {
    const review = state.nodesById[id]?.review;
    if (!review) return [];
    const due = Date.parse(review.due);
    const eligible = due >= from && due < before &&
      (!review.lastReviewAt || Date.parse(review.lastReviewAt) < reviewedBefore);
    return eligible ? [{ node_id: id, due: review.due }] : [];
  }).sort((a, b) => Date.parse(a.due) - Date.parse(b.due) || (a.node_id < b.node_id ? -1 : 1));
  return rows.slice(0, range.limit);
}

export function createBrowserDailyFlowStore(get: () => BrowserFlowWorkspace,
  set: (patch: Partial<BrowserFlowWorkspace>) => void): DailyFlowStore {
  const flow = () => get().browserDailyFlow ?? emptyBrowserDailyFlow();
  const updateFlow = (patch: Partial<ReturnType<typeof flow>>) => set({ browserDailyFlow: { ...flow(), ...patch } });
  const snapshot = async (ids?: readonly string[]) => {
    const state = get();
    const nodeOrder = ids ? [...ids].filter(id => Boolean(state.nodesById[id])) : state.nodeOrder;
    return { nodeOrder, nodesById: Object.fromEntries(nodeOrder.flatMap(id => {
      const node = state.nodesById[id];
      return node ? [[id, { ...node, isTitleManual: Boolean(node.isTitleManual), hideTitleHeading: Boolean(node.hideTitleHeading),
        anchorLink: node.anchorLink ?? null, reading: node.reading ?? null, review: node.review ?? null }]] : [];
    })), trashedNodeIds: state.trashedNodeIds.filter(id => nodeOrder.includes(id)) };
  };
  const stored = () => flow().rows as CycleStoredRow[];
  return {
    readState: async () => structuredClone(flow().state),
    readDiveMembers: async id => readBrowserDiveMembers(get(), id),
    readDiveTarget: async id => get().diveTargets?.[id] ?? null,
    readDeepDiveDue: async (ids, range) => readBrowserDeepDiveDue(get(), ids, range),
    readRows: async ids => flow().rows.filter(row => !ids || ids.includes(row.node_id)).sort((a, b) => a.order_key - b.order_key).map(toCycleRow),
    scanRows: async (after, through, count, filter, nodeIds) => stored().filter(row => row.active && row.order_key > after && row.order_key <= through &&
      (!nodeIds || nodeIds.includes(row.node_id)) &&
      (!filter || ((!row.kind || filter.kinds.includes(row.kind)) && (row.ready_at_ms == null || row.ready_at_ms <= filter.nowMs))))
      .sort((a, b) => a.order_key - b.order_key).slice(0, count).map(row => ({ ...row })),
    timedRows: async (filter, count, nodeIds) => stored().filter(row => row.active && row.kind && filter.kinds.includes(row.kind) &&
      (!nodeIds || nodeIds.includes(row.node_id)) &&
      row.ready_at_ms != null && row.ready_at_ms <= filter.nowMs)
      .sort((a, b) => a.ready_at_ms! - b.ready_at_ms! || a.order_key - b.order_key).slice(0, count).map(row => ({ ...row })),
    readReadiness: async () => stored().filter(row => row.active).map(row => ({ ...row })),
    async writeRows(rows) {
      const replaced = new Set(rows.map(row => row.node_id));
      updateFlow({ rows: [...flow().rows.filter(row => !replaced.has(row.node_id)), ...rows]
        .sort((a, b) => a.order_key - b.order_key) });
    },
    async deleteRows(ids) { updateFlow({ rows: flow().rows.filter(row => !ids.includes(row.node_id)) }); },
    async resetCycle() { updateFlow({ rows: [], operations: {} }); },
    async saveState(args) {
      const state = cycleStateToSave(args);
      updateFlow({ state });
      return state.session;
    },
    readOperation: async id => flow().operations[id] ?? null,
    async saveOperation(id, value) { updateFlow({ operations: { ...flow().operations, [id]: value } }); },
    learningSnapshot: snapshot,
    async scopedLearningSnapshot(ids) {
      const selected = new Set<string>();
      for (const id of ids) {
        let next = id;
        while (next && !selected.has(next)) {
          selected.add(next);
          next = get().nodesById[next]?.parentNodeId;
        }
      }
      return snapshot([...selected]);
    },
    snapshot,
    ...browserDailyFlowFacts(get, set)
  };
}
