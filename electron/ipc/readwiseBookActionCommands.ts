import type { BrowserWindow } from 'electron';

import { NATIVE_COMMANDS } from '../../lib/platform/nativeCommands.js';
import {
  loadReadwiseOriginalEpubActionState,
  useReadwiseOriginalEpub
} from '../import/readwiseOriginalEpubAction.js';
import { exportReadwiseOriginalEpub } from '../import/readwiseOriginalEpubExport.js';
import { getReadwisePdfOriginal, loadReadwisePdfOriginalActionState } from '../import/readwisePdfOriginalAction.js';
import {
  loadReadwiseSourceResyncActionState,
  resyncReadwiseSource
} from '../import/readwiseSourceResyncAction.js';

import { asString } from './commandParsers.js';
import type { InvokeRequest } from './contracts.js';
import { notifyWorkspaceContentChanged } from './workspaceContentChangedEvents.js';

export async function handleReadwiseBookActionCommand(
  request: InvokeRequest,
  args: Record<string, unknown>,
  window: BrowserWindow | null
) {
  const nodeId = () => asString(args.node_id, 'node_id');
  if (request.command === NATIVE_COMMANDS.loadReadwiseOriginalEpubActionState) {
    return loadReadwiseOriginalEpubActionState(nodeId());
  }
  if (request.command === NATIVE_COMMANDS.useReadwiseOriginalEpub) {
    const result = await useReadwiseOriginalEpub(nodeId(), window);
    if (result.status === 'completed') notifyWorkspaceContentChanged();
    return result;
  }
  if (request.command === NATIVE_COMMANDS.exportReadwiseOriginalEpub) {
    return exportReadwiseOriginalEpub(nodeId(), window);
  }
  if (request.command === NATIVE_COMMANDS.loadReadwiseSourceResyncActionState) {
    return loadReadwiseSourceResyncActionState(nodeId());
  }
  if (request.command === NATIVE_COMMANDS.resyncReadwiseSource) {
    const result = await resyncReadwiseSource(nodeId());
    if (result.status === 'completed') notifyWorkspaceContentChanged();
    return result;
  }
  if (request.command === NATIVE_COMMANDS.loadReadwisePdfOriginalActionState) {
    return loadReadwisePdfOriginalActionState(nodeId());
  }
  if (request.command === NATIVE_COMMANDS.getReadwisePdfOriginal) {
    const result = await getReadwisePdfOriginal(nodeId());
    // The original PDF attaches to this one Book; EPUB and resync can rebuild its highlights, so stay full.
    if (result.status === 'completed') {
      notifyWorkspaceContentChanged(null, { workspaceScope: { kind: 'nodes', nodeIds: [result.node_id], structure: true } });
    }
    return result;
  }
  return undefined;
}
