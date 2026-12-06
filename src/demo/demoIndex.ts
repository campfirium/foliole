import { createKeywordVirtualNodeFilter, type VirtualNodeFilter } from '../../lib/core/nodes/virtualNodeFilter';
import type { Node } from '../features/nodes/model/nodeTypes';
import { VIRTUAL_ROOT_NODE_ID } from '../features/nodes/model/specialNodes';

export const DEMO_INDEX_NODE_ID = 'demo-index-sample';

/** One word each locale's cloze guide uses, so the sample index has results to open. */
const KEYWORD_BY_LOCALE: Record<string, string> = {
  de: 'Lücke',
  en: 'Cloze',
  es: 'Cloze',
  fr: 'Cloze',
  hi: 'रिक्त स्थान',
  it: 'Cloze',
  ja: 'クローズ',
  ko: '클로즈',
  pl: 'Sprawdz',
  pt: 'Cloze',
  ru: 'Клоуз',
  'zh-hans': '挖空',
  'zh-hant': '填空'
};

export function getDemoIndexKeyword(locale: string) {
  return KEYWORD_BY_LOCALE[locale] ?? KEYWORD_BY_LOCALE.en!;
}

export function createDemoIndexNode(locale: string, timestamp: string): Node {
  const keyword = getDemoIndexKeyword(locale);
  return {
    id: DEMO_INDEX_NODE_ID,
    parentNodeId: VIRTUAL_ROOT_NODE_ID,
    kind: 'folder',
    specialKind: 'virtual',
    title: keyword,
    isTitleManual: true,
    virtualFilter: createKeywordVirtualNodeFilter(keyword),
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

function isUntouchedKeyword(filter: VirtualNodeFilter | null | undefined, title: string) {
  const condition = filter?.conditions[0];
  return filter?.conditions.length === 1 && condition?.field === 'text' && condition.value === title &&
    Object.values(KEYWORD_BY_LOCALE).includes(title);
}

/** Follows the locale as long as the visitor has neither renamed the index nor changed what it matches. */
export function localizeDemoIndex(node: Node, locale: string): Node {
  const keyword = getDemoIndexKeyword(locale);
  if (node.title === keyword || !isUntouchedKeyword(node.virtualFilter, node.title)) return node;
  return { ...node, title: keyword, virtualFilter: createKeywordVirtualNodeFilter(keyword) };
}
