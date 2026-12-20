import type { MouseEvent as ReactMouseEvent, ReactNode } from 'react';

import type { EditorAdapter, EditorContentChangeMeta, EditorDiffDecorations, EditorSelection, EditorTextAnchorDecoration, EditorViewportMode } from '../../features/editor/adapters/EditorAdapter';
import type { EditorAdapterConnection } from '../../features/editor/adapters/editorAdapterConnection';
import type { ClipboardAnchorRange } from '../../features/editor/model/anchorClipboardPayload';
import type { EditorRestoreSelectionMode } from '../../features/editor/model/editorRestoreCommand';
import type { EditorNodeLinkPreviewRequest } from '../../features/editor/model/nodeLinkPreview';
import { definedProps } from '../../shared/lib/definedProps';
import type { ExternalLinkOpenRequest } from '../../shared/platform/externalLinkOpenRequest';
import { AppEmptyState } from '../../shared/ui';
import { AppEditorSplitLayout } from '../../shared/ui/AppEditorSplitLayout';
import type { NodeViewState } from '../../store/workspaceStore';

import { DocumentOutlineLayer } from './DocumentOutlineLayer';
import { DocumentPanelAnswerSection } from './DocumentPanelAnswerSection';
import { NodeMarkdownEditor } from './NodeMarkdownEditor';
import { measureWorkspaceDiagnostic } from './workspaceInputLagRenderDiagnostic';

export interface BlockImageMetrics {
  imageCount: number;
  nonImageHeight: number;
  viewportHeight: number;
}

export interface DocumentPanelBodyLayoutProps {
  editorAdapterRef?: EditorAdapterConnection;
  answerEditorDebugId?: string;
  documentMaxWidth: number;
  editorAppearanceKey: string;
  editorContent: string;
  editorContentPaddingBottom?: string;
  editorContentPaddingTop?: string;
  editorDiffDecorations?: EditorDiffDecorations | null;
  editorHideScrollbar?: boolean;
  editorHideTitleHeading?: boolean;
  editorNodeTitle?: string | undefined;
  immersiveEditing?: boolean;
  reviewCaretLineHighlight?: boolean;
  reviewEscapeBlurEnabled?: boolean;
  editorNodeId: string | null;
  editorReadingRestoreCommandId?: string | null;
  editorReadingRestoreScrollTop?: number;
  editorReadingSelection?: EditorSelection | null;
  editorReadingSelectionMode?: EditorRestoreSelectionMode;
  editorReadingTargetViewportMode?: EditorViewportMode | null;
  editorReadingTargetViewportRatio?: number | null;
  editorNodeViewState?: NodeViewState | undefined;
  onBeginApplyingReadingPosition?: (selection: EditorSelection, reason: string, commandId?: string) => void;
  onCompleteApplyingReadingPosition?: (reason: string, selection?: EditorSelection, commandId?: string) => void;
  emptyContent?: ReactNode;
  emptyState?: {
    description: string;
    title: string;
  };
  fitBlockImagesToViewport?: boolean;
  textAnchorDecorations?: readonly EditorTextAnchorDecoration[];
  answerFollowsQuestion?: boolean;
  hasAnswerSection: boolean;
  onAnswerChange: (answer: string, meta?: import('../../features/editor/adapters/EditorAdapter').EditorContentChangeMeta) => void;
  onAnswerImageLoadStateChange?: (state: { loadedCount: number; totalCount: number }) => void;
  onEditorChange: (content: string) => void;
  onEditorInput?: (meta: EditorContentChangeMeta) => void;
  onEditorFocus?: () => void;
  onEditorFocusLeave?: () => void;
  onEditorPendingInput?: (completion: Promise<void>) => void;
  onEditorUndo?: () => boolean;
  onEditorRedo?: () => boolean;
  onEditorContextMenu?: (event: ReactMouseEvent<HTMLDivElement>) => void;
  onExitEditorFocus?: () => boolean;
  onEditorDoubleClick?: (event: ReactMouseEvent<HTMLDivElement>) => void;
  onOpenExternalLink?: (request: ExternalLinkOpenRequest) => void;
  onPastedTextAnchors?: (payload: { anchors: ClipboardAnchorRange[]; content: string; nodeId: string }) => void;
  onOpenNodeLink?: (title: string) => void;
  onPreviewNodeLink?: (request: EditorNodeLinkPreviewRequest | null) => void;
  onEditorReady?: (adapter: EditorAdapter | null) => void;
  onShouldSuppressSelectionRestore?: () => boolean;
  onPromptImageLoadStateChange?: (state: { loadedCount: number; totalCount: number }) => void;
  onPromptImageMetricsChange?: (metrics: BlockImageMetrics | null) => void;
  onAnswerImageMetricsChange?: (metrics: BlockImageMetrics | null) => void;
  onSetReadingPositionSelection?: (selection: EditorSelection) => void;
  onRevealDocumentPosition: (position: number) => void;
  onRevealDocumentSelection: (selection: EditorSelection, targetViewportMode?: EditorViewportMode) => void;
  onResolveDocumentPositionAtViewportY: (clientY: number) => number | null;
  promptEditorDebugId?: string;
  readOnly?: boolean;
  reveal: string;
  sharedBlockImageMaxHeight?: number;
  showDocumentOutline?: boolean;
}

function renderDocumentBodyContent(props: DocumentPanelBodyLayoutProps) {
  if (props.emptyState) {
    return renderDocumentEmptyBody(props, props.emptyState);
  }

  const promptEditorKey = `prompt-${props.editorAppearanceKey}`;

  return (
    <div className="flex min-h-0 w-full flex-1 flex-col">
      <NodeMarkdownEditor
        ariaLabel="Prompt editor"
        className="prompt-editor-host"
        key={promptEditorKey}
        nodeId={props.editorNodeId}
        onChange={props.onEditorChange}
        value={props.editorContent}
        {...definedProps({
          blockImageMaxHeightOverride: props.sharedBlockImageMaxHeight,
          contentPaddingBottom: props.editorContentPaddingBottom,
          contentPaddingTop: props.editorContentPaddingTop,
          debugId: props.promptEditorDebugId,
          fitBlockImagesToViewport: props.fitBlockImagesToViewport,
          hideScrollbar: props.editorHideScrollbar,
          hideTitleHeading: props.editorHideTitleHeading,
          immersiveEditing: props.immersiveEditing,
          lineDiffDecorations: props.editorDiffDecorations,
          nodeViewState: props.editorNodeViewState,
          onBeginApplyingReadingPosition: props.onBeginApplyingReadingPosition,
          onCompleteApplyingReadingPosition: props.onCompleteApplyingReadingPosition,
          onContextMenu: props.onEditorContextMenu,
          onExitEditing: props.onExitEditorFocus,
          onDoubleClick: props.onEditorDoubleClick,
          onDocumentInput: props.onEditorInput,
          onPendingInput: props.onEditorPendingInput,
          onFocusCapture: props.onEditorFocus,
          onFocusLeave: props.onEditorFocusLeave,
          onFitBlockImageMetricsChange: props.onPromptImageMetricsChange,
          onImageLoadStateChange: props.onPromptImageLoadStateChange,
          onOpenExternalLink: props.onOpenExternalLink,
          onOpenNodeLink: props.onOpenNodeLink,
          onPreviewNodeLink: props.onPreviewNodeLink,
          onPastedAnchors: props.onPastedTextAnchors,
          onReady: props.onEditorReady,
          onRedo: props.onEditorRedo,
          onSetReadingPositionSelection: props.onSetReadingPositionSelection,
          onShouldSuppressSelectionRestore: props.onShouldSuppressSelectionRestore,
          onUndo: props.onEditorUndo,
          readOnly: props.readOnly,
          readingRestoreCommandId: props.editorReadingRestoreCommandId,
          readingRestoreScrollTop: props.editorReadingRestoreScrollTop,
          readingSelection: props.editorReadingSelection,
          readingSelectionMode: props.editorReadingSelectionMode,
          readingTargetViewportMode: props.editorReadingTargetViewportMode,
          readingTargetViewportRatio: props.editorReadingTargetViewportRatio,
          reviewCaretLineHighlight: props.reviewCaretLineHighlight,
          reviewEscapeBlurEnabled: props.reviewEscapeBlurEnabled,
          textAnchorDecorations: props.textAnchorDecorations
        })}
      />
    </div>
  );
}

function renderDocumentEmptyBody(
  props: DocumentPanelBodyLayoutProps,
  emptyState: NonNullable<DocumentPanelBodyLayoutProps['emptyState']>
) {
  return (
    <div className="flex min-h-0 flex-1 flex-col py-8">
      <div className="flex min-h-0 flex-1 px-6 max-[1080px]:px-4">
        {props.emptyContent ?? (
          <div className="flex min-h-0 flex-1 items-center justify-center">
            <AppEmptyState description={emptyState.description} title={emptyState.title} />
          </div>
        )}
      </div>
    </div>
  );
}

function renderDocumentOutline(props: DocumentPanelBodyLayoutProps) {
  if (props.emptyState || props.showDocumentOutline === false) {
    return null;
  }
  return (
    <DocumentOutlineLayer
      content={props.editorContent}
      editorAdapterRef={props.editorAdapterRef}
      contextNodeId={props.editorNodeId}
      topicTitle={props.editorNodeTitle}
      documentMaxWidth={props.documentMaxWidth}
      onRevealPosition={props.onRevealDocumentPosition}
      onResolveDocumentPositionAtViewportY={props.onResolveDocumentPositionAtViewportY}
    />
  );
}

export function renderDocumentPanelBodyLayout(props: DocumentPanelBodyLayoutProps) {
  return measureWorkspaceDiagnostic(
    'document-panel-body-layout',
    { editorContentLength: props.editorContent.length, hasAnswerSection: props.hasAnswerSection },
    () => (
      <div className="relative flex h-full min-h-0 w-full">
        {renderDocumentOutline(props)}
        <AppEditorSplitLayout
          className="document-panel-editor-stack"
          answerFollowsQuestion={props.answerFollowsQuestion === true}
          question={renderDocumentBodyContent(props)}
          answer={props.hasAnswerSection && !props.emptyState ? <DocumentPanelAnswerSection {...props} /> : null}
          questionVersion={`${props.editorAppearanceKey}:${props.editorNodeId}:${props.editorContentPaddingTop}:${props.editorHideTitleHeading}:${props.editorContent}`}
          answerVersion={props.reveal}
        />
      </div>
    )
  );
}

export function computeSharedBlockImageMaxHeight({
  availableHeight,
  answerMetrics,
  promptMetrics
}: {
  availableHeight: number;
  answerMetrics: BlockImageMetrics | null;
  promptMetrics: BlockImageMetrics | null;
}) {
  const promptImageCount = promptMetrics?.imageCount ?? 0;
  const answerImageCount = answerMetrics?.imageCount ?? 0;
  const totalImageCount = promptImageCount + answerImageCount;

  if (availableHeight <= 0 || totalImageCount <= 0) {
    return undefined;
  }

  const sectionHeights = [promptMetrics, answerMetrics]
    .filter((metrics): metrics is BlockImageMetrics => Boolean(metrics && metrics.imageCount > 0))
    .map((metrics) => Math.floor((metrics.viewportHeight - metrics.nonImageHeight - 8) / metrics.imageCount))
    .filter((height) => Number.isFinite(height));

  if (sectionHeights.length > 0) {
    return Math.max(120, Math.min(...sectionHeights));
  }

  const totalViewportHeight = (promptMetrics?.viewportHeight ?? 0) + (answerMetrics?.viewportHeight ?? 0);
  const heightBudget = totalViewportHeight > 0 ? totalViewportHeight : availableHeight;
  const totalNonImageHeight = (promptMetrics?.nonImageHeight ?? 0) + (answerMetrics?.nonImageHeight ?? 0);
  return Math.max(120, Math.floor((heightBudget - totalNonImageHeight - 16) / totalImageCount));
}
