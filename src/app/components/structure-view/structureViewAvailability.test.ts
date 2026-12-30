import { afterEach, expect, it, vi } from 'vitest';

import type { Node } from '../../../features/nodes/model/nodeTypes';
import { isFeaturePreviewVisible } from '../../../shared/config/featurePreviews';

import { canOpenStructureView } from './structureViewAvailability';

const eligible = {
  activeNode: { id: 'topic-1', kind: 'topic', title: 'Draft', content: '# One' } as Node,
  isEditorReadOnly: false,
  isExternalViewOpen: false,
  isFeedViewOpen: false,
  isImmersiveMode: false,
  isReviewing: false,
  isTrashViewOpen: false,
  isVirtualViewOpen: false
};

afterEach(() => vi.unstubAllEnvs());

it('stays out of a released build until the experimental feature is turned on', () => {
  vi.stubEnv('MODE', 'production');
  const canOpen = (preferences: string) =>
    canOpenStructureView({ ...eligible, isFeatureVisible: isFeaturePreviewVisible('structureView', preferences) });

  expect(canOpen('[]')).toBe(false);
  expect(canOpen('["structureView"]')).toBe(true);
});
