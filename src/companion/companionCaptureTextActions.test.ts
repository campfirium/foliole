import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { WorkspaceSnapshot } from '../../lib/core/database/workspaceSnapshot';
import { INBOX_NODE_ID } from '../features/nodes/model/specialNodes';

const syncObjectsMock = vi.hoisted(() => ({
  applyCompanionLocalNodeVersions: vi.fn(async () => ['node-created'])
}));

vi.mock('../shared/platform/companionSyncObjects', () => syncObjectsMock);

function createSnapshot(): WorkspaceSnapshot {
  return {
    activeNodeId: INBOX_NODE_ID,
    nodeOrder: [INBOX_NODE_ID],
    nodesById: {
      [INBOX_NODE_ID]: {
        anchorLink: null,
        content: '',
        createdAt: '2026-05-03T00:00:00.000Z',
        hideTitleHeading: false,
        id: INBOX_NODE_ID,
        isTitleManual: false,
        kind: 'folder',
        openingText: null,
        parentNodeId: null,
        reading: null,
        reveal: null,
        review: null,
        title: 'Inbox',
        updatedAt: '2026-05-03T00:00:00.000Z'
      }
    },
    trashedNodeIds: [],
    untitledSequenceByParent: {}
  };
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.spyOn(crypto, 'randomUUID')
    .mockReturnValueOnce('00000000-0000-4000-8000-000000000010')
    .mockReturnValueOnce('00000000-0000-4000-8000-000000000011');
});

describe('companion capture text actions', () => {
  it('persists captured text as an Inbox topic node version', async () => {
    const { persistCompanionCapturedText } = await import('./companionCaptureTextActions');

    const result = await persistCompanionCapturedText({
      deviceId: 'android-device',
      snapshot: createSnapshot(),
      text: '  Quick note\nsecond line  '
    });

    const node = result.snapshot.nodesById[result.nodeId]!;
    expect(node).toMatchObject({
      content: 'Quick note\nsecond line',
      kind: 'topic',
      parentNodeId: INBOX_NODE_ID,
      title: 'Quick note'
    });
    expect(result.snapshot.nodeOrder).toEqual([INBOX_NODE_ID, result.nodeId]);
    expect(syncObjectsMock.applyCompanionLocalNodeVersions).toHaveBeenCalledWith([
      expect.objectContaining({
        host_name: 'android-device',
        object_id: result.nodeId,
        version_id: 'ver_00000000-0000-4000-8000-000000000011'
      })
    ]);
  });
});

describe('companion capture with leading YAML', () => {
  it('keeps the YAML in the properties field and titles the topic from its body', async () => {
    const { persistCompanionCapturedText } = await import('./companionCaptureTextActions');

    const result = await persistCompanionCapturedText({
      deviceId: 'android-device',
      snapshot: createSnapshot(),
      text: '---\nauthor: Lin Test\n---\nQuartz alpha'
    });

    expect(result.snapshot.nodesById[result.nodeId]).toMatchObject({
      content: 'Quartz alpha',
      frontmatter: '---\nauthor: Lin Test\n---\n',
      title: 'Quartz alpha'
    });
  });
});

describe('companion shared text delivery', () => {
  it('preserves shared boundary whitespace and reuses a stable delivery node', async () => {
    const { persistCompanionCapturedText } = await import('./companionCaptureTextActions');
    const snapshot = createSnapshot();
    const first = await persistCompanionCapturedText({
      deviceId: 'android-device', nodeId: 'node-share-delivery', preserveBoundaryWhitespace: true,
      snapshot, text: '  indented text\n', versionId: 'ver_share_delivery'
    });
    const second = await persistCompanionCapturedText({
      deviceId: 'android-device', nodeId: 'node-share-delivery', preserveBoundaryWhitespace: true,
      snapshot: first.snapshot, text: '  indented text\n', versionId: 'ver_share_delivery'
    });

    expect(second.nodeId).toBe(first.nodeId);
    expect(second.snapshot.nodeOrder).toEqual([INBOX_NODE_ID, 'node-share-delivery']);
    expect(second.snapshot.nodesById[second.nodeId]?.content).toBe('  indented text\n');
    expect(syncObjectsMock.applyCompanionLocalNodeVersions).toHaveBeenCalledTimes(2);
  });

  it('rejects a stable delivery id collision without writing', async () => {
    const { persistCompanionCapturedText } = await import('./companionCaptureTextActions');
    const snapshot = createSnapshot();
    snapshot.nodesById['node-share-delivery'] = {
      ...snapshot.nodesById[INBOX_NODE_ID]!, id: 'node-share-delivery', kind: 'topic',
      parentNodeId: INBOX_NODE_ID, content: 'different', title: 'different'
    };
    await expect(persistCompanionCapturedText({
      deviceId: 'android-device', nodeId: 'node-share-delivery', preserveBoundaryWhitespace: true,
      snapshot, text: 'incoming', versionId: 'ver_share_delivery'
    })).rejects.toThrow('share_delivery_collision');
    expect(syncObjectsMock.applyCompanionLocalNodeVersions).not.toHaveBeenCalled();
  });
});

describe('companion capture validation', () => {
  it('rejects blank captured text before writing a node version', async () => {
    const { persistCompanionCapturedText } = await import('./companionCaptureTextActions');

    await expect(persistCompanionCapturedText({
      deviceId: 'android-device',
      snapshot: createSnapshot(),
      text: '   '
    })).rejects.toMatchObject({ code: 'empty' });
    expect(syncObjectsMock.applyCompanionLocalNodeVersions).not.toHaveBeenCalled();
  });

  it('rejects capture when Inbox is unavailable', async () => {
    const { persistCompanionCapturedText } = await import('./companionCaptureTextActions');
    const snapshot = createSnapshot();
    delete snapshot.nodesById[INBOX_NODE_ID];

    await expect(persistCompanionCapturedText({
      deviceId: 'android-device',
      snapshot,
      text: 'Quick note'
    })).rejects.toMatchObject({ code: 'inbox-unavailable' });
    expect(syncObjectsMock.applyCompanionLocalNodeVersions).not.toHaveBeenCalled();
  });

  it('rejects capture when Inbox is trashed', async () => {
    const { persistCompanionCapturedText } = await import('./companionCaptureTextActions');

    await expect(persistCompanionCapturedText({
      deviceId: 'android-device',
      snapshot: { ...createSnapshot(), trashedNodeIds: [INBOX_NODE_ID] },
      text: 'Quick note'
    })).rejects.toMatchObject({ code: 'inbox-unavailable' });
    expect(syncObjectsMock.applyCompanionLocalNodeVersions).not.toHaveBeenCalled();
  });
});
