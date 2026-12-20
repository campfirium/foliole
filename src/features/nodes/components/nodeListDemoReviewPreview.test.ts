// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';

import { subscribeDemoReviewPreviewRequests } from '../../../shared/platform/runtime/demoReviewPreviewRequest';
import * as demoRuntime from '../../../shared/platform/runtime/demoRuntime';
import type { WorkspaceListNodesById } from '../model/workspaceListNode';

import { createDemoReviewPreviewMenuProps } from './nodeListDemoReviewPreview';

const nodes = {
  item: { id: 'item', kind: 'item', hasContent: true, hasReveal: true },
  blank: { id: 'blank', kind: 'item', hasContent: false, hasReveal: false },
  topic: { id: 'topic', kind: 'topic', hasContent: true, hasReveal: false },
  folder: { id: 'folder', kind: 'folder', hasContent: false, hasReveal: false }
} as unknown as WorkspaceListNodesById;
const setDemo = (isDemo: boolean) =>
  vi.spyOn(demoRuntime, 'getDemoRuntimeState').mockReturnValue({ ...demoRuntime.getDemoRuntimeState(), isDemo });
const menu = (ids: string[], close = () => undefined) => createDemoReviewPreviewMenuProps(ids, nodes, close);
afterEach(() => vi.restoreAllMocks());

it('is offered for a single Item in the demo only', () => {
  setDemo(true);
  expect(menu(['item']).onPreviewReview).toBeTypeOf('function');
  for (const ids of [['topic'], ['folder'], ['blank'], ['item', 'blank'], []]) expect(menu(ids)).toEqual({});
  vi.restoreAllMocks();
  setDemo(false);
  expect(menu(['item'])).toEqual({});
});

it('asks for the Item and closes the menu', () => {
  setDemo(true);
  const requested = vi.fn();
  const close = vi.fn();
  const stop = subscribeDemoReviewPreviewRequests(requested);
  menu(['item'], close).onPreviewReview?.();
  stop();
  expect(requested).toHaveBeenCalledWith('item');
  expect(close).toHaveBeenCalledOnce();
});
