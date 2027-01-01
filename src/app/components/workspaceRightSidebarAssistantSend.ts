import type { AideSectionContext } from '../../../lib/core/assistant/aideSectionContext';
import type {
  NativeAssistantThreadIndexRecord,
  NativeAssistantModelSelection,
  NativeAssistantWorkspaceSelectionContext
} from '../../../lib/platform/nativeAssistantContract';
import type { NativeAssistantImageDraft } from '../../../lib/platform/nativeAssistantImageContract';
import type { EditorAdapter } from '../../features/editor/adapters/EditorAdapter';
import type { EditorAdapterConnection } from '../../features/editor/adapters/editorAdapterConnection';
import { resolveCurrentParagraphSelection } from '../../features/editor/model/readingParagraphs';
import type { Node } from '../../features/nodes/model/nodeTypes';
import { sendAssistantMessage } from '../../shared/platform/assistantRuntime';

import { isImmersiveAideOpen, takeImmersiveAideQuote, type ImmersiveAideQuote } from './immersiveAidePanel';
import { readAssistantHelpLabels } from './workspaceAssistantHelpLabels';
import type { WorkspaceLayoutDocumentProps } from './workspaceLayoutPropGroups';
import {
  resolveAssistantLocation
} from './workspaceRightSidebarAssistantPanelModel';
import { resolveAssistantTurnReferenceContext } from './workspaceRightSidebarAssistantReferenceContext';

export async function sendAssistantTurn(
  args: AssistantSendTurnArgs,
  clientTurnId: string,
  message: string,
  images: NativeAssistantImageDraft[] = []
) {
  const openingId = args.openingLocation.type === 'node' ? [args.openingLocation.nodeId] : [];
  const materialIds = [...new Set([...openingId, ...(args.savedMaterialIds ?? args.linkedMaterialIds ?? [])])];
  const materials = materialIds.flatMap(nodeId => {
    const node = args.nodesById[nodeId];
    return node && node.kind !== 'folder' && !node.specialKind && !args.trashedNodeIds?.includes(nodeId)
      ? [{ nodeId, title: node.title }] : [];
  });
  const workspaceContext = resolveAssistantTurnReferenceContext({
    followCurrentMaterial: materials.some(material => material.nodeId === args.activeNodeId),
    location: args.location,
    nodesById: args.nodesById
  });
  if (materials.length) workspaceContext.conversationMaterials = materials;
  const adapter = (args.selectionAdapterRef ?? args.editorAdapterRef)?.current ?? null;
  const selection = !args.section && workspaceContext.activeNodeId === args.activeNodeId
    ? readEditorSelectionContext(adapter) ?? readImmersiveAideFocusContext(adapter)
    : null;
  if (selection) workspaceContext.selection = selection;
  if (args.section) workspaceContext.section = args.section;
  return sendAssistantMessage({
    clientTurnId,
    helpLabels: readAssistantHelpLabels(),
    ...(images.length ? { images } : {}),
    message,
    ...(args.linkedMaterialIds?.length ? { linkedMaterialIds: args.linkedMaterialIds } : {}),
    ...(args.provider === 'codex-app-server' && args.modelSelection
      ? { modelSelection: args.modelSelection }
      : {}),
    openingLocation: args.openingLocation,
    provider: args.provider,
    workspaceContext,
    ...(args.selectedThreadId ? { providerThreadId: args.selectedThreadId } : {})
  });
}

const MAX_SELECTION_CHARS = 1200;

// Only the selected text is sent; the main process assembles the rest of the attached context.
export function readEditorSelectionContext(
  adapter: Pick<EditorAdapter, 'getContent' | 'getSelection'> | null
): NativeAssistantWorkspaceSelectionContext | null {
  if (!adapter) return null;
  const { from, to } = adapter.getSelection();
  return readRangeContext(adapter.getContent(), from, to);
}

// Reading mode tracks a current paragraph (the reading guide line). With nothing selected, Aide
// quotes that paragraph so the question is anchored where the reader is.
// In reading mode with nothing selected, a highlight opened into Aide is quoted once; otherwise
// the paragraph under the reading guide is.
function readImmersiveAideFocusContext(
  adapter: Pick<EditorAdapter, 'getContent' | 'getSelection'> | null
): NativeAssistantWorkspaceSelectionContext | null {
  if (!isImmersiveAideOpen()) return null;
  const quote = takeImmersiveAideQuote();
  if (quote) return readQuoteContext(quote);
  return readReadingParagraphContext(adapter);
}

export function readQuoteContext(quote: ImmersiveAideQuote): NativeAssistantWorkspaceSelectionContext | null {
  const text = quote.text;
  if (!text.trim()) return null;
  const hasRange = quote.from !== undefined && quote.to !== undefined && quote.to > quote.from;
  return {
    charCount: text.length,
    ranges: hasRange ? [{ from: quote.from as number, to: quote.to as number }] : [],
    text: text.slice(0, MAX_SELECTION_CHARS),
    truncated: text.length > MAX_SELECTION_CHARS
  };
}

export function readReadingParagraphContext(
  adapter: Pick<EditorAdapter, 'getContent' | 'getSelection'> | null
): NativeAssistantWorkspaceSelectionContext | null {
  if (!adapter) return null;
  const content = adapter.getContent();
  const paragraph = resolveCurrentParagraphSelection(content, adapter.getSelection());
  return paragraph ? readRangeContext(content, paragraph.from, paragraph.to) : null;
}

function readRangeContext(content: string, from: number, to: number): NativeAssistantWorkspaceSelectionContext | null {
  if (to <= from) return null;
  const text = content.slice(from, to);
  if (!text.trim()) return null;
  return {
    charCount: text.length,
    ranges: [{ from, to }],
    text: text.slice(0, MAX_SELECTION_CHARS),
    truncated: text.length > MAX_SELECTION_CHARS
  };
}

export type AssistantSendTurnArgs = {
  activeNodeId: string | null;
  editorAdapterRef: WorkspaceLayoutDocumentProps['editorAdapterRef'] | undefined;
  /** Where the active material is read when that is not the library's editor. */
  selectionAdapterRef?: EditorAdapterConnection | undefined;
  savedMaterialIds?: string[] | undefined;
  trashedNodeIds?: readonly string[] | undefined;
  linkedMaterialIds?: string[];
  location: ReturnType<typeof resolveAssistantLocation>;
  modelSelection?: NativeAssistantModelSelection;
  provider: import('../../../lib/platform/nativeAssistantContract').NativeAssistantProviderId;
  nodesById: Record<string, Node>;
  openingLocation: NativeAssistantThreadIndexRecord['location'];
  /** The section this question is about; it takes the place of selected text. */
  section?: AideSectionContext | undefined;
  selectedThreadId: string | null;
};
