import { useEffect, useLayoutEffect, useRef } from 'react';
import type { MutableRefObject } from 'react';

import type { EditorAdapter } from '../../features/editor/adapters/EditorAdapter';
import type { ImageClozeDraftRegion, ImageClozeSourcePayload } from '../../features/image-cloze/model/imageCloze';
import { buildImageClozeSourcePayload } from '../../features/image-cloze/model/imageCloze';
import {
  IMAGE_CLOZE_CREATE_EVENT,
  IMAGE_CLOZE_DELETE_EVENT,
  IMAGE_CLOZE_EDIT_EVENT,
  type ImageClozeEditEventDetail,
  type ImageClozeCreateEventDetail,
  type ImageClozeDeleteEventDetail
} from '../../features/image-cloze/model/imageClozeEvents';
import type { Node } from '../../features/nodes/model/nodeTypes';
import { shouldRemindLongClozeFront } from '../../shared/selectionClozeGuard';
import { saveImageClozeRegionEdit } from '../../store/workspaceImageClozeRegionEdit';
import { drainPendingNodeContentRuntimePersist } from '../../store/workspaceStoreContentRuntimePersist';

import { confirmLongClozeSource, showClozeCreated, showClozeSaveFailed } from './longClozeFrontRequest';

export function useImageClozeEventBridge(args: {
  activeNode?: Node;
  activeNodeId: string | null;
  createImageClozeNodes: (
    parentNodeId: string,
    attachmentId: string,
    sourcePayload: ImageClozeSourcePayload,
    regions: ImageClozeDraftRegion[]
  ) => Promise<string[]> | string[];
  deleteImageClozeRegion: (parentNodeId: string, attachmentId: string, regionId: string) => void;
  editorRef: MutableRefObject<EditorAdapter | null>;
  flushPendingEditorDraft: () => boolean;
  nodesById: Record<string, Node>;
}) {
  const latest = useRef(args);
  useLayoutEffect(() => { latest.current = args; });
  useEffect(() => {
    const handleImageClozeCreate = async (event: Event) => {
      const { detail } = event as CustomEvent<ImageClozeCreateEventDetail>;
      if (!args.activeNodeId || !detail?.attachmentId) return;

      const content = args.editorRef.current?.getContent() ?? args.activeNode?.content ?? '';
      const sourcePayload = buildImageClozeSourcePayload(content, detail.imageRange);
      if (sourcePayload && shouldRemindLongClozeFront(sourcePayload.promptContent) && !await confirmLongClozeSource(latest)) return;
      try {
        if (sourcePayload) {
          latest.current.flushPendingEditorDraft();
          const createdIds = await latest.current.createImageClozeNodes(args.activeNodeId, detail.attachmentId, sourcePayload, detail.regions);
          if (createdIds.length > 0) {
            showClozeCreated();
            return;
          }
        }
      } catch {
        // Browser storage and native saves can reject the creation.
      }
      showClozeSaveFailed();
    };

    const handleImageClozeDelete = (event: Event) => {
      const { detail } = event as CustomEvent<ImageClozeDeleteEventDetail>;
      if (args.activeNodeId && detail?.attachmentId && detail?.regionId) {
        args.flushPendingEditorDraft();
        args.deleteImageClozeRegion(args.activeNodeId, detail.attachmentId, detail.regionId);
      }
    };

    const handleImageClozeEdit = (event: Event) => {
      const { detail } = event as CustomEvent<ImageClozeEditEventDetail>;
      const parentId = args.activeNodeId;
      if (!detail || !parentId) return;
      args.flushPendingEditorDraft();
      detail.respond(drainPendingNodeContentRuntimePersist(parentId).then(ready => ready && saveImageClozeRegionEdit(parentId, detail.edit)));
    };

    window.addEventListener(IMAGE_CLOZE_EDIT_EVENT, handleImageClozeEdit);
    window.addEventListener(IMAGE_CLOZE_CREATE_EVENT, handleImageClozeCreate);
    window.addEventListener(IMAGE_CLOZE_DELETE_EVENT, handleImageClozeDelete as EventListener);
    return () => {
      window.removeEventListener(IMAGE_CLOZE_EDIT_EVENT, handleImageClozeEdit);
      window.removeEventListener(IMAGE_CLOZE_CREATE_EVENT, handleImageClozeCreate);
      window.removeEventListener(IMAGE_CLOZE_DELETE_EVENT, handleImageClozeDelete as EventListener);
    };
  }, [args]);
}
