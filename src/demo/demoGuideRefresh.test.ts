import { describe, expect, it } from 'vitest';

import type { Node } from '../features/nodes/model/nodeTypes';

import { refreshDemoGuideText } from './demoGuideRefresh';
import { hashDemoText, listDemoNodeTexts } from './demoNodeText';
import { createDemoWorkspaceSnapshot } from './demoWorkspaceSnapshot';
import { GENERATED_DEMO_PACKS } from './generated/demoPacks';
import { DEMO_PUBLISHED_TEXT } from './generated/demoPublishedText';

const WELCOME = 'demo-welcome-to-foliole';
// The welcome text the Demo shipped before the web note was added to it.
const EARLIER_ZH_WELCOME = '# 欢迎使用 Foliole\n\n请先点击底部动作条里的 Read，或按 3 或 F。';

function savedNodes(content: string): Record<string, Node> {
  const nodes = createDemoWorkspaceSnapshot('/en/demo/').nodesById;
  return { ...nodes, [WELCOME]: { ...nodes[WELCOME]!, content } };
}

describe('refreshDemoGuideText', () => {
  it('records every text of the current packs as published', () => {
    for (const text of Object.values(GENERATED_DEMO_PACKS).flatMap(listDemoNodeTexts)) {
      expect(DEMO_PUBLISHED_TEXT[text.nodeId]).toContain(hashDemoText(text.content));
    }
  });

  it('replaces a saved guide still holding an earlier published text', () => {
    const current = createDemoWorkspaceSnapshot('/en/demo/').nodesById[WELCOME]!.content;

    expect(refreshDemoGuideText(savedNodes(EARLIER_ZH_WELCOME), 'en')[WELCOME]?.content).toBe(current);
  });

  it('keeps a guide the visitor rewrote', () => {
    const nodes = savedNodes('# My own notes');

    expect(refreshDemoGuideText(nodes, 'en')).toBe(nodes);
  });

  it('keeps the body of a guide the visitor highlighted or split', () => {
    const nodes = savedNodes(EARLIER_ZH_WELCOME);
    nodes['node-highlight'] = { ...nodes[WELCOME]!, id: 'node-highlight', parentNodeId: WELCOME, content: 'Read' };

    expect(refreshDemoGuideText(nodes, 'en')[WELCOME]?.content).toBe(EARLIER_ZH_WELCOME);
  });
});
