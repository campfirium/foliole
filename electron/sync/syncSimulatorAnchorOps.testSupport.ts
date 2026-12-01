// Work on a topic that highlights and clozes were made from: a change before an anchor moves it, and a phone
// keeps a topic open across syncs and then saves from the version it opened.
import { loadCurrentSyncNodeRecord } from '../../lib/core/sync/syncNodeGraph.js';
import {
  readCompanionContentSource, releaseCompanionContentBase, saveCompanionContentEditWithDb
} from '../../src/shared/platform/companion/editing/companionContentEditing.js';

import { actionsFor, liveNodes, type SimStep } from './syncSimulatorActions.testSupport.js';
import { usePhone } from './syncSimulatorMembers.testSupport.js';
import { type SimDevice, type SimNode, simNodes, type SimWorld } from './syncSimulatorWorld.testSupport.js';

const HOLD = 'sim-editor';

/** Live topics that still have a highlight or cloze of their own under them. */
function anchoredTopics(nodes: SimNode[]) {
  const live = liveNodes(nodes);
  const parents = new Set(live.filter(node => node.anchor_link).map(node => node.parent_id));
  return live.filter(node => parents.has(node.id) && node.kind !== 'folder' && node.current_version_id);
}

const editBeforeAnchor: SimStep = async (world, device, nodes) => {
  const candidates = anchoredTopics(nodes);
  if (!candidates.length) return false;
  const node = world.random.pick(candidates);
  const marker = `«e${world.next()}»`;
  const at = world.at(device);
  world.log(device, `edit ${node.id} ${marker} before its anchors`);
  await actionsFor(device).edit(node, `${marker}\n${node.content}`, at);
  world.record(device, { nodeId: node.id, kind: 'content', marker,
    versionId: simNodes(device).find(entry => entry.id === node.id)!.current_version_id! });
  return true;
};

/**
 * Saves what was typed into an open topic. Only a topic that is gone or trashed, or was once permanently deleted, may
 * go unsaved; otherwise the opened version must still be there, or the save fails.
 */
export async function closeTopic(world: SimWorld, device: SimDevice) {
  const opened = device.opened;
  if (!opened) return false;
  delete device.opened;
  usePhone(device);
  const { nodeId, versionId, content } = opened;
  // A permanent deletion drops the hold, even if the topic comes back later.
  const editable = liveNodes(simNodes(device)).some(node => node.id === nodeId)
    && (!world.writes.some(write => write.kind === 'purge' && write.nodeId === nodeId)
      || device.peer.sqlite.prepare('SELECT 1 FROM node_sync_versions WHERE version_id = ?').get(versionId));
  if (editable) {
    const marker = `«e${world.next()}»`;
    const at = world.at(device);
    world.log(device, `save open ${nodeId} ${marker}`);
    const current = await loadCurrentSyncNodeRecord(device.peer.db, nodeId, false);
    const saved = await device.peer.db.transaction(db => saveCompanionContentEditWithDb(db, { nodeId,
      baseVersionId: versionId, versionId: `sim-open-${nodeId}-${at}`, content: `${content}\n${marker}`,
      updatedAt: at }, false));
    world.record(device, { nodeId, kind: 'content', marker, versionId: saved.submittedVersionId });
    if (current!.version_id !== versionId) world.log(device, `  ${nodeId} had changed while it was open`);
  } else {
    world.log(device, `close ${nodeId} without saving`);
  }
  await releaseCompanionContentBase(nodeId, HOLD);
  return true;
}

/** Closes the editor without saving, as the app does when it leaves the page; the held version is let go. */
export async function dropTopic(device: SimDevice) {
  const opened = device.opened;
  if (!opened) return;
  delete device.opened;
  usePhone(device);
  await releaseCompanionContentBase(opened.nodeId, HOLD);
}

const openTopic: SimStep = async (world, device, nodes) => {
  if (device.desktop) return false;
  if (await closeTopic(world, device)) return true;
  const candidates = anchoredTopics(nodes);
  if (!candidates.length) return false;
  const nodeId = world.random.pick(candidates).id;
  usePhone(device);
  world.at(device);
  world.log(device, `open ${nodeId}`);
  const source = await readCompanionContentSource(nodeId, HOLD);
  device.opened = { nodeId, versionId: source.versionId, content: source.content };
  return true;
};

export const anchorSteps = { editBeforeAnchor, openTopic };
