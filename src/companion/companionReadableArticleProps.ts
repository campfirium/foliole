import type { ReactNode } from 'react';

import type { StoredAnchorLink } from '../../lib/core/database/anchorLinkCodec';
import type { WorkspaceSnapshot } from '../../lib/core/database/workspaceSnapshot';
import type { TrashRestorePlacement } from '../features/nodes/model/trashRestorePlan';
import type { CompanionContentSaveHandler } from '../shared/platform/companion/editing/companionContentEditContract';
import type { CompanionHighlightReadGuard } from '../shared/platform/companion/reading/companionHighlightRead';
import type { CompanionPdfPageUpdate } from '../shared/platform/companion/reading/saveCompanionPdfTextPosition';

import type { CompanionEditHistoryActionsProps } from './CompanionEditHistoryActions';
import type { CompanionHighlightRangeHandler } from './companionHighlightRangePersistence';
import type { CompanionReadingActivity } from './companionReadingActivity';
import type { CompanionSearchMatch } from './companionSearchMatch';
import type { CompanionSelectionAnnotationKind } from './CompanionSelectionAnnotationToolbar';
import type { useCompanionArticleSurface } from './useCompanionArticleSurface';
import type { CompanionImmersiveScrollOptions } from './useCompanionImmersiveScrollPosition';
import type { CompanionReadingNavigationControls } from './useCompanionReadingNavigation';

import type { SelectionCommandPayload } from '@/shared/selectionCommandPayload';

export type ReadableArticle = NonNullable<ReturnType<typeof useCompanionArticleSurface>['readableArticle']>;

export interface CompanionPageChromeControls {
  visible: boolean;
  openAppearance(): void;
  openSearch(): void;
}

/** A page that reads with this reader's text and annotations but its own top bar and article header. */
export interface CompanionReadingPageChrome {
  leading: ReactNode;
  render(controls: CompanionPageChromeControls): ReactNode;
}

export interface ImmersiveReadableArticleProps extends CompanionImmersiveScrollOptions {
  editHistory?: CompanionEditHistoryActionsProps;
  navigation?: CompanionReadingNavigationControls | undefined;
  activity?: CompanionReadingActivity;
  flow?: boolean;
  answer?: string | null;
  /** The question's own image or formula shows the answer, so the answer area follows right below it without a copy. */
  answerInPlace?: boolean;
  isReviewItem?: boolean;
  footer?: ReactNode;
  collapsibleFooter?: boolean;
  pageChrome?: CompanionReadingPageChrome | undefined;
  /** An unsaved Feed post, annotatable without a library node. */
  annotationDraft?: boolean;
  endOfArticleAction?: ReactNode;
  header?: ReactNode;
  breadcrumbAnchor?: StoredAnchorLink | null;
  searchMatch?: CompanionSearchMatch | null | undefined;
  onAttachmentResourceSynced?: () => void;
  onCreateSelectionAnnotation?: (
    kind: CompanionSelectionAnnotationKind,
    payload: SelectionCommandPayload,
    note?: string
  ) => Promise<string | null> | string | null;
  onAddExistingHighlightNote?: (
    nodeId: string,
    originalText: string,
    note: string,
    guard?: CompanionHighlightReadGuard
  ) => Promise<string | null> | string | null;
  onAdjustExistingHighlightRange?: CompanionHighlightRangeHandler;
  onDeleteExistingHighlight?: (nodeId: string, guard?: CompanionHighlightReadGuard) => Promise<string | null> | string | null;
  onOpenBacklinkNode?: ((nodeId: string) => void) | undefined;
  onReturnFromBacklink?: (() => void) | undefined;
  onOpenExistingHighlight?: ((nodeId: string) => void) | undefined;
  onBack?: () => void;
  onExit(): void;
  onRestoreFromTrash?: (nodeId: string, placement?: TrashRestorePlacement) => Promise<void> | void;
  onSaveArticleContent?: CompanionContentSaveHandler;
  onScrollTopChange?: (scrollTop: number, pdf?: CompanionPdfPageUpdate) => void;
  readableArticle: ReadableArticle;
  snapshot: WorkspaceSnapshot | null;
  syncEndpointUrl?: string | null;
}
