import { createContext } from 'react';

/** What the surface around an editor can do with highlights made in its table preview. */
export interface MarkdownTableHighlightHost {
  /** Resolves false when nothing was saved. */
  createHighlight: (range: { from: number; to: number }, content: string) => Promise<boolean>;
  nodeId: string;
  removeHighlight: (nodeId: string) => Promise<boolean>;
}

export const MarkdownTableHighlightHostContext = createContext<MarkdownTableHighlightHost | null>(null);
