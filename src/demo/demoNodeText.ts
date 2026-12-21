import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex } from '@noble/hashes/utils.js';

import type { DemoPack } from './demoPack.ts';

export interface DemoNodeText {
  content: string;
  nodeId: string;
  openingText: string;
  reveal: string | null;
  title: string;
}

export function renderDemoTopicMarkdown(topic: { blocks: { kind: string; text: string }[]; title: string }) {
  return [
    `# ${topic.title}`,
    ...topic.blocks.map((block) => (block.kind === 'heading' ? `## ${block.text}` : block.text))
  ].join('\n\n');
}

/** The text each seeded guide and test item carries in one language pack. */
export function listDemoNodeTexts(pack: Pick<DemoPack, 'topics'>): DemoNodeText[] {
  return pack.topics.flatMap((topic) => [
    {
      nodeId: `demo-${topic.id}`,
      title: topic.title,
      content: renderDemoTopicMarkdown(topic),
      openingText: topic.summary,
      reveal: null
    },
    ...topic.reviewItems.map((item) => ({
      nodeId: `demo-${item.id}`,
      title: item.title,
      content: item.prompt,
      openingText: item.prompt,
      reveal: item.answer
    }))
  ]);
}

export function hashDemoText(text: string) {
  return bytesToHex(sha256(new TextEncoder().encode(text))).slice(0, 16);
}

/** Adds every text in `packs` to the record of texts the Demo has ever shipped, keyed by node. */
export function addDemoPublishedText(history: Record<string, string[]>, packs: Pick<DemoPack, 'topics'>[]) {
  const merged = new Map(Object.entries(history).map(([nodeId, hashes]) => [nodeId, new Set(hashes)]));
  for (const text of packs.flatMap(listDemoNodeTexts)) {
    const hashes = merged.get(text.nodeId) ?? new Set<string>();
    for (const value of [text.title, text.content, text.openingText, text.reveal]) {
      if (value !== null) hashes.add(hashDemoText(value));
    }
    merged.set(text.nodeId, hashes);
  }
  return Object.fromEntries([...merged.keys()].sort().map((nodeId) => [nodeId, [...merged.get(nodeId)!].sort()]));
}

export function renderDemoPublishedTextModule(history: Record<string, string[]>) {
  // One line per node keeps the record short however many versions it collects.
  const rows = Object.entries(history).map(([nodeId, hashes]) => `  ${JSON.stringify(nodeId)}: ${JSON.stringify(hashes)}`);
  return `// Every guide text the web Demo has shipped. Append only: saved visitor libraries are matched against it.\nexport const DEMO_PUBLISHED_TEXT: Record<string, string[]> = {\n${rows.join(',\n')}\n};\n`;
}
