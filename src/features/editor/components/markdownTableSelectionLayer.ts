import { createContext, type ComponentType, type MutableRefObject } from 'react';

import type { EditorAdapter } from '../adapters/EditorAdapter';

export interface MarkdownTableSelectionLayerProps {
  /** Reads and paints selections on the previewed table as an editor would. */
  adapter: EditorAdapter;
  /** Set by the layer; returns true when it had something open to dismiss. */
  dismissRef: MutableRefObject<(() => boolean) | null>;
  onClosePreview: () => void;
  scrollSurface: HTMLElement;
  surface: HTMLElement;
}

/** A surrounding surface that brings its own selection toolbar to the full-screen table preview. */
export interface MarkdownTableSelectionLayerHost {
  Layer: ComponentType<MarkdownTableSelectionLayerProps>;
  nodeId: string;
}

export const MarkdownTableSelectionLayerContext = createContext<MarkdownTableSelectionLayerHost | null>(null);
