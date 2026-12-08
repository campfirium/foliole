import type { Node } from '../features/nodes/model/nodeTypes';
import { HOME_NODE_ID, INBOX_NODE_ID } from '../features/nodes/model/specialNodes';
import type { WorkspacePersistedState } from '../store/workspaceStore';

import { DEMO_SAMPLES_NODE_ID } from './demoPdf';

export const DEMO_GUIDES_NODE_ID = 'demo-guides';
export const DEMO_GUIDES_TITLE = 'Guides';

const GUIDES_TITLE_BY_LOCALE: Record<string, string> = {
  de: 'Anleitungen',
  en: 'Guides',
  es: 'Guías',
  fr: 'Guides',
  hi: 'गाइड',
  it: 'Guide',
  ja: 'ガイド',
  ko: '가이드',
  pl: 'Przewodniki',
  pt: 'Guias',
  ru: 'Руководства',
  'zh-hans': '指南',
  'zh-hant': '指南'
};

export function getDemoGuidesTitle(locale = 'en') {
  return GUIDES_TITLE_BY_LOCALE[locale] ?? DEMO_GUIDES_TITLE;
}

export function localizeDemoGuidesTitle(node: Node, locale: string): Node {
  const title = getDemoGuidesTitle(locale);
  const untouched = Object.values(GUIDES_TITLE_BY_LOCALE).includes(node.title);
  return untouched && title !== node.title ? { ...node, title } : node;
}

export function getDemoGuidesRequiredNodeIds(pathname: string) {
  void pathname;
  return [DEMO_GUIDES_NODE_ID];
}

export function moveDemoGuidesBeforeInbox<T extends WorkspacePersistedState>(snapshot: T): T {
  const hasSamples = snapshot.nodeOrder.includes(DEMO_SAMPLES_NODE_ID);
  const leading = [
    HOME_NODE_ID,
    DEMO_GUIDES_NODE_ID,
    ...(hasSamples ? [DEMO_SAMPLES_NODE_ID] : []),
    INBOX_NODE_ID
  ];
  return {
    ...snapshot,
    nodeOrder: [
      ...leading,
      ...snapshot.nodeOrder.filter((nodeId) => !leading.includes(nodeId))
    ]
  };
}

export function createDemoGuidesNode(childNodeIds: string[], timestamp: string, locale = 'en'): Node {
  return {
    id: DEMO_GUIDES_NODE_ID,
    parentNodeId: null,
    kind: 'folder',
    title: getDemoGuidesTitle(locale),
    isTitleManual: true,
    manualChildOrder: childNodeIds,
    content: '',
    openingText: null,
    reveal: null,
    review: null,
    reading: null,
    bodyStatus: 'empty',
    hasContent: false,
    createdAt: timestamp,
    updatedAt: timestamp
  };
}
