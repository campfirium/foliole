import type { Text } from '@codemirror/state';

import { extractDocumentOutline, type DocumentOutlineItem } from './documentOutline';

export interface EditorOutlineItem extends DocumentOutlineItem { id: string }
export interface EditorOutlineSnapshot {
  nodeId: string | null;
  items: readonly EditorOutlineItem[];
}
export interface EditorOutlineSource {
  getSnapshot(): EditorOutlineSnapshot;
  /** Catches up with typing still waiting for its pause, so the next snapshot matches the text exactly. */
  settle(): void;
  subscribe(listener: () => void): () => void;
}

export interface EditorOutlineChange {
  external: boolean;
  /** One keystroke of continuous typing: more are likely to follow at once. */
  typing: boolean;
}

export const OUTLINE_TYPING_PAUSE_MS = 300;

let nextIdentity = 0;
type HeadingAnchor = { id: string; position: number };

export class EditorOutlineTracker implements EditorOutlineSource {
  private anchors: HeadingAnchor[] = [];
  private snapshot: EditorOutlineSnapshot | null = null;
  private listeners = new Set<() => void>();
  private typingPause: ReturnType<typeof setTimeout> | null = null;

  constructor(private doc: Text, private nodeId: string | null) {}

  getSnapshot = (): EditorOutlineSnapshot => {
    if (this.snapshot) return this.snapshot;
    const anchorsByLine = this.indexAnchors();
    const items = extractDocumentOutline(this.doc.toString()).map(item => {
      const lineFrom = this.doc.lineAt(item.from).from;
      const matches = (anchorsByLine.get(lineFrom) ?? []).filter(anchor => anchor.position <= item.from);
      return { ...item, id: matches.length === 1 ? matches[0]!.id : `heading-${++nextIdentity}` };
    });
    this.anchors = items.map(item => ({ id: item.id, position: this.doc.lineAt(item.from).from }));
    this.snapshot = { nodeId: this.nodeId, items };
    return this.snapshot;
  };

  settle = () => {
    if (this.typingPause === null) return;
    this.cancelTypingPause();
    this.publish();
  };

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  };

  update(doc: Text, mapPosition: (position: number) => number | null, nodeId: string | null, change: EditorOutlineChange) {
    if (doc === this.doc && nodeId === this.nodeId) return;
    const sameNode = nodeId === this.nodeId;
    this.anchors = change.external || !sameNode ? [] : this.anchors.flatMap(anchor => {
      const position = mapPosition(anchor.position);
      return position === null ? [] : [{ id: anchor.id, position }];
    });
    this.doc = doc;
    this.nodeId = nodeId;
    this.cancelTypingPause();
    // Reading the outline parses the whole text, so a shown outline catches up when typing pauses, not on every key.
    if (change.typing && !change.external && sameNode && this.snapshot && this.listeners.size > 0) {
      this.typingPause = setTimeout(() => { this.typingPause = null; this.publish(); }, OUTLINE_TYPING_PAUSE_MS);
      return;
    }
    this.publish();
  }

  destroy() {
    this.cancelTypingPause();
    this.listeners.clear();
  }

  private publish() {
    this.snapshot = null;
    for (const listener of this.listeners) listener();
  }

  private cancelTypingPause() {
    if (this.typingPause !== null) clearTimeout(this.typingPause);
    this.typingPause = null;
  }

  private indexAnchors() {
    const byLine = new Map<number, HeadingAnchor[]>();
    for (const anchor of this.anchors) {
      const line = this.doc.lineAt(anchor.position).from;
      const anchors = byLine.get(line) ?? [];
      anchors.push(anchor);
      byLine.set(line, anchors);
    }
    return byLine;
  }
}
