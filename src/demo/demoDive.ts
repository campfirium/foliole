import { DIVE_NODE_FILTER } from '../../lib/core/nodes/dive';
import type { Node } from '../features/nodes/model/nodeTypes';

import { DEMO_TOPICS_BY_LOCALE, getDemoTopicNodeId, type DemoTopic } from './demoContent';

export const DEMO_DIVE_NODE_ID = 'demo-dive-welcome';
const SOURCE_TOPIC_ID = 'welcome-to-foliole';

/** The Demo's one Dive: the existing welcome guide, under its own title. Absent without that guide. */
export function createDemoDiveNode(topics: readonly DemoTopic[], timestamp: string): Node | null {
  const source = topics.find(topic => topic.id === SOURCE_TOPIC_ID);
  if (!source) return null;
  return {
    id: DEMO_DIVE_NODE_ID,
    parentNodeId: null,
    kind: 'folder',
    title: source.title,
    isTitleManual: true,
    virtualFilter: DIVE_NODE_FILTER,
    manualChildOrder: [getDemoTopicNodeId(source)],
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

/** Follows the locale as long as the visitor has not renamed the Dive. */
export function localizeDemoDiveTitle(node: Node, topics: readonly DemoTopic[]): Node {
  const title = topics.find(topic => topic.id === SOURCE_TOPIC_ID)?.title;
  const untouched = Object.values(DEMO_TOPICS_BY_LOCALE)
    .some(items => items.some(item => item.id === SOURCE_TOPIC_ID && item.title === node.title));
  return title && untouched && title !== node.title ? { ...node, title } : node;
}
