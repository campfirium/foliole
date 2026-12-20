import { useLayoutEffect, useSyncExternalStore } from 'react';

import { canRevealClozeInPlace, type ClozeAnswerPlacement } from '../../features/image-cloze/model/inPlaceClozeReveal';
import type { Node } from '../../features/nodes/model/nodeTypes';
import { useAppearanceSettings } from '../../features/settings/context/AppearanceSettingsProvider';
import { definedProps } from '../../shared/lib/definedProps';
import { useTranslation } from '../../shared/localization/LocalizationProvider';
import {
  recordComponentRender
} from '../../shared/platform/performanceDiagnosticsProbe';
import {
  getDesktopSupportRecordingStart, subscribeDesktopSupportRecording
} from '../../shared/platform/supportLog/desktopSupportLog';
import { isNodeDocumentLoaded } from '../../store/workspaceRendererBoundary';
import { publishFlowGradeDisplay } from '../hooks/desktopFlowGradeTrace';

import { useDocumentPanelSectionDiagnostic } from './documentPanelSectionDiagnostic';
import { getDocumentPanelView } from './documentPanelSectionModel';
import { DocumentPanelSectionOverlayHost } from './DocumentPanelSectionOverlayHost';
import { DocumentPanelSectionShell } from './DocumentPanelSectionShell';
import {
  buildResolvedDocumentPanelProps,
  buildTopicBacklinks,
  renderDocumentPanelEmptyContent,
  useDocumentPanelInteractions
} from './documentPanelSectionSupport';
import type { DocumentPanelSectionProps } from './documentPanelSectionTypes';
import { DocumentPanelTableHighlightHost } from './DocumentPanelTableHighlightHost';
import { resolveImmersiveDoubleClickEditHandler } from './immersiveReadingDoubleClick';
import { NodeLinkHoverPreviewPanel } from './NodeLinkHoverPreviewPanel';
import { useDocumentPanelDocumentRetry } from './useDocumentPanelDocumentRetry';
import { useDocumentPanelDraftProps } from './useDocumentPanelDraftProps';
import { useDocumentPanelFormulaClozePresentation } from './useDocumentPanelFormulaClozePresentation';
import { useDocumentPanelImageClozePresentation } from './useDocumentPanelImageClozePresentation';
import { useDocumentPanelPerformanceMarkers } from './useDocumentPanelPerformanceMarkers';
import { useDocumentPanelSourceUpdateState } from './useDocumentPanelSourceUpdateState';
import { useDocumentPanelTextAnchorState } from './useDocumentPanelTextAnchorState';
import { useExternalLinkPanels } from './useExternalLinkPanels';
import { useNodeBacklinks } from './useNodeBacklinks';
import { useNodeLinkHoverPreview } from './useNodeLinkHoverPreview';

export type { DocumentPanelSectionProps } from './documentPanelSectionTypes';

function resolveAnswerPlacement(activeNode: Node | undefined, props: DocumentPanelSectionProps): ClozeAnswerPlacement {
  if (props.canRevealAnswerInPlace !== true || !canRevealClozeInPlace(activeNode)) return 'separate';
  return props.showAnswerSection ? 'open' : 'covered';
}

function useDocumentPanelClozePresentations(activeNode: Node | undefined, props: DocumentPanelSectionProps, answerPlacement: ClozeAnswerPlacement) {
  useDocumentPanelImageClozePresentation({
    activeNode,
    editorNodeId: props.editorNodeId,
    nodesById: props.nodesById,
    onOpenNode: props.onSelectNode,
    answerPlacement,
    trashedNodeIds: props.trashedNodeIds
  });
  useDocumentPanelFormulaClozePresentation({
    activeNode,
    editorNodeId: props.editorNodeId,
    nodesById: props.nodesById,
    answerPlacement,
    trashedNodeIds: props.trashedNodeIds
  });
}

function buildDocumentComparisonModel(
  state: ReturnType<typeof useDocumentPanelSourceUpdateState>
) {
  return {
    ...state,
    sourceUpdatePreview: state.sourceUpdatePreview.value
  };
}

function useDocumentPanelSectionModel(props: DocumentPanelSectionProps) {
  const t = useTranslation();
  const { editorDisplayMode, immersiveDoubleClickEditEnabled, readingContentWidth } = useAppearanceSettings();
  const { isRetryingDocument, retryDocumentLoad } = useDocumentPanelDocumentRetry(props.editorNodeId);
  const activeNode = props.activeNodeId ? props.nodesById[props.activeNodeId] : undefined;
  const answerPlacement = resolveAnswerPlacement(activeNode, props);
  const { bodyProps, documentLayoutStyle, documentStatus, isFolderListView, loadingLabel, panelKind } = getDocumentPanelView(props, editorDisplayMode, readingContentWidth, t);
  const readingBodyProps = {
    ...bodyProps,
    // The question keeps the size it was asked at, and the answer starts right below it.
    ...(answerPlacement === 'open' ? { answerFollowsQuestion: true, fitBlockImagesToViewport: false } : {}),
    onEditorDoubleClick: resolveImmersiveDoubleClickEditHandler(
      bodyProps.onEditorDoubleClick,
      immersiveDoubleClickEditEnabled
    )
  };
  const editorNode = props.editorNodeId ? props.nodesById[props.editorNodeId] : undefined;
  const isEditorDocumentLoaded = !props.editorNodeId || isNodeDocumentLoaded(editorNode);
  const textAnchorState = useDocumentPanelTextAnchorState(props);
  const comparison = buildDocumentComparisonModel(useDocumentPanelSourceUpdateState(props));
  const backlinks = useNodeBacklinks({
    targetNodeId: props.activeNodeId,
    nodeOrder: props.nodeOrder,
    nodesById: props.nodesById,
    trashedNodeIds: props.trashedNodeIds
  });
  const emptyContent = renderDocumentPanelEmptyContent({
    documentStatus,
    isRetryingDocument,
    loadingLabel,
    retryDocumentLoad,
    t
  });
  useDocumentPanelPerformanceMarkers(props, Boolean(bodyProps.emptyState), isEditorDocumentLoaded);
  useDocumentPanelClozePresentations(activeNode, props, answerPlacement);

  return {
    bodyProps: readingBodyProps,
    documentAreaLabel: t('desktop.document.area'),
    documentLayoutStyle,
    emptyContent,
    textAnchorState,
    isFolderListView,
    panelKind,
    ...comparison,
    backlinks,
  };
}

export type DocumentPanelSectionModel = ReturnType<typeof useDocumentPanelSectionModel>;

function useFlowGradeDisplay(model: DocumentPanelSectionModel) {
  const recording = useSyncExternalStore(subscribeDesktopSupportRecording, getDesktopSupportRecordingStart);
  const displayedId = recording !== undefined && model.panelKind === 'document' && !model.bodyProps.emptyState
    ? model.bodyProps.editorNodeId : null;
  useLayoutEffect(() => { publishFlowGradeDisplay(displayedId); }, [displayedId, recording]);
  useLayoutEffect(() => () => { publishFlowGradeDisplay(null); }, []);
}

export function DocumentPanelSection(props: DocumentPanelSectionProps) {
  recordComponentRender('documentPanel');
  useDocumentPanelSectionDiagnostic(props);
  const draftProps = useDocumentPanelDraftProps(props);
  const model = useDocumentPanelSectionModel(draftProps);
  useFlowGradeDisplay(model);
  const interactions = useDocumentPanelInteractions(draftProps);
  const { handlePreviewNodeLink, preview } = useNodeLinkHoverPreview(draftProps);
  const resolvedProps = buildResolvedDocumentPanelProps(draftProps);
  const { handleCloseExternalLink, handleLinkPanelStateChange, handleOpenExternalLink, linkPanels } = useExternalLinkPanels();
  const topicBacklinks = buildTopicBacklinks({
    activeNodeId: draftProps.activeNodeId,
    backlinks: model.backlinks.value,
    nodesById: draftProps.nodesById
  });
  return (
    <section aria-label={model.documentAreaLabel} className="flex min-h-0 flex-1 flex-col" style={model.documentLayoutStyle}>
      <DocumentPanelTableHighlightHost editorAdapter={interactions.editorAdapter} props={draftProps}>
        <DocumentPanelSectionShell
          bodyProps={definedProps({
            ...model.bodyProps,
            onOpenExternalLink: handleOpenExternalLink,
            textAnchorDecorations: model.textAnchorState,
            onOpenNodeLink: interactions.handleOpenNodeLink,
            onPreviewNodeLink: handlePreviewNodeLink,
            emptyContent: model.emptyContent,
            ...definedProps({ onEditorReady: interactions.handleEditorReady })
          })}
          backlinks={topicBacklinks}
          canOpenComparisonView={model.canOpenComparisonView}
          isFolderListView={model.isFolderListView}
          panelKind={model.panelKind}
          isSourceUpdatePanelOpen={model.isSourceUpdatePanelOpen}
          linkPanels={linkPanels}
          onCloseExternalLink={handleCloseExternalLink}
          onLinkPanelStateChange={handleLinkPanelStateChange}
          onOpenExternalLink={handleOpenExternalLink}
          onToggleSourceUpdatePanel={() =>
            model.handleSourceUpdatePanelOpenChange(!model.isSourceUpdatePanelOpen)
          }
          onPreviewTopicSearchDecorations={interactions.handlePreviewTopicSearchDecorations}
          props={{
            ...resolvedProps,
            onEditorReady: interactions.handleEditorReady
          }}
          onPreviewDocumentSelection={interactions.handlePreviewDocumentSelection}
          textAlternativeCount={model.sourceUpdatePreview?.alternatives?.length ?? 0}
          showSourceUpdateAction={model.canOpenComparisonView && Boolean(model.sourceUpdatePreview)}
        />
      </DocumentPanelTableHighlightHost>
      <NodeLinkHoverPreviewPanel onDismiss={() => handlePreviewNodeLink(null)} preview={preview} />
      <DocumentPanelSectionOverlayHost
        editorAdapter={interactions.editorAdapter}
        model={model}
        props={draftProps}
      />
    </section>
  );
}
