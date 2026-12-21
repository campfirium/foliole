import type { Node } from '../features/nodes/model/nodeTypes';

import { hashDemoText, listDemoNodeTexts } from './demoNodeText';
import { GENERATED_DEMO_PACKS } from './generated/demoPacks';
import { DEMO_PUBLISHED_TEXT } from './generated/demoPublishedText';

/**
 * Brings saved guides and test items up to the current text of `locale`. Only fields still holding
 * text the Demo once shipped are replaced, so anything the visitor wrote stays.
 */
export function refreshDemoGuideText(nodesById: Record<string, Node>, locale: string) {
  const pack = GENERATED_DEMO_PACKS[locale] ?? GENERATED_DEMO_PACKS.en;
  if (!pack) return nodesById;
  // Highlights and splits point into the body text, so a body the visitor worked on is left alone.
  const workedOn = new Set(
    Object.values(nodesById).filter((node) => !node.id.startsWith('demo-')).map((node) => node.parentNodeId)
  );
  const next = { ...nodesById };
  let changed = false;
  for (const text of listDemoNodeTexts(pack)) {
    const node = next[text.nodeId];
    if (!node) continue;
    const shipped = new Set(DEMO_PUBLISHED_TEXT[text.nodeId]);
    const latest = (saved: string, current: string) => (shipped.has(hashDemoText(saved)) ? current : saved);
    const title = latest(node.title, text.title);
    const content = workedOn.has(node.id) ? node.content : latest(node.content, text.content);
    const openingText = typeof node.openingText === 'string' ? latest(node.openingText, text.openingText) : node.openingText;
    const reveal = typeof node.reveal === 'string' && text.reveal !== null ? latest(node.reveal, text.reveal) : node.reveal;
    if (title === node.title && content === node.content && openingText === node.openingText && reveal === node.reveal) continue;
    next[node.id] = { ...node, title, content, reveal, ...(openingText === undefined ? {} : { openingText }) };
    changed = true;
  }
  return changed ? next : nodesById;
}
