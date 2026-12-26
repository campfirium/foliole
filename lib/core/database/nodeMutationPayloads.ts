import type { PdfMultiPageAnchorLocator } from '../anchors/pdfAnchorLocator.js';
import type { NodeKind } from '../nodes/nodeKind.js';
import type { VirtualNodeFilter } from '../nodes/virtualNodeFilter.js';

import type { FormulaStoredAnchorLocator } from './anchorLinkFormulaCodec.js';
import type { AnchorImportMarkers } from './anchorLinkImportMarkers.js';
import type { NodeReadingPayload } from './nodeReadingPayload.js';

export interface NodeReviewPayload {
  due: string;
  lastReviewAt: string | null;
  state: 0 | 1 | 2 | 3;
  stability: number;
  stabilityFast?: number | undefined;
  difficulty: number;
  elapsedDays: number;
  scheduledDays: number;
  reps: number;
  lapses: number;
}

export interface NodeAnchorLinkPayload extends AnchorImportMarkers {
  id: string;
  kind: 'highlight' | 'cloze' | 'image-excerpt';
  locator?: PdfMultiPageAnchorLocator | {
    attachmentId?: string;
    from?: number;
    height?: number;
    originalText?: string;
    page?: number;
    to?: number;
    width?: number;
    x: number;
    y: number;
  } | FormulaStoredAnchorLocator | {
    ranges: Array<{
      from: number;
      originalText: string;
      to: number;
    }>;
  } | {
    from: number;
    originalText: string;
    to: number;
  };
}

export interface NodeImageRegionPayload {
  id: string;
  height: number;
  width: number;
  x: number;
  y: number;
}

export interface NodeImageRegionGroupPayload {
  attachmentId: string;
  regions: NodeImageRegionPayload[];
}

export interface UpsertNodeSnapshotInput {
  nodeId: string;
  hostName?: string;
  parentNodeId: string | null;
  kind: NodeKind;
  priority?: number | null;
  enforcePriority?: boolean | null;
  desiredRetention?: number | null;
  enableShortTerm?: boolean | null;
  sequentialReadingEnabled?: boolean | null;
  shelvedAt?: string | null;
  manualChildOrder?: string[] | null;
  title: string;
  isTitleManual: boolean;
  hideTitleHeading?: boolean;
  content: string;
  /** Leading YAML block kept apart from `content`; `undefined` leaves the stored field alone, `null` clears it. */
  frontmatter?: string | null;
  openingText?: string | null;
  virtualFilter?: VirtualNodeFilter | null;
  reveal: string | null;
  anchorLink: NodeAnchorLinkPayload | null;
  imageRegions?: NodeImageRegionGroupPayload[] | null;
  imageSources?: Record<string, string> | null;
  reading?: NodeReadingPayload | null;
  review?: NodeReviewPayload | null;
  position: number | null;
  createdAt: string;
  updatedAt: string;
}
