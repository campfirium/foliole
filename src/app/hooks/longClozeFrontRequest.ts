import type { MutableRefObject } from 'react';

import type { EditorAdapter } from '../../features/editor/adapters/EditorAdapter';
import { getStoredAppLocale } from '../../shared/localization/appLanguage';
import { translate } from '../../shared/localization/translations';
import { showAppRuntimeNotice } from '../../shared/ui/AppRuntimeNotice';
import { confirmLongClozeFront } from '../../shared/ui/longClozeConfirmation';

interface ClozeSourceOwner {
  activeNodeId: string | null;
  editorRef: MutableRefObject<EditorAdapter | null>;
}

export function showClozeCreated() {
  showAppRuntimeNotice(translate(getStoredAppLocale(), 'desktop.annotation.itemCreated'), 'success', undefined, { durationMs: 1400 });
}

export function showClozeSaveFailed() {
  showAppRuntimeNotice(translate(getStoredAppLocale(), 'desktop.annotation.saveFailed'));
}

/** The drawn region belongs to the document it was drawn on; a topic that changed behind the question is not written to. */
export async function confirmLongClozeSource(latest: MutableRefObject<ClozeSourceOwner>) {
  const { activeNodeId, editorRef } = latest.current;
  const content = editorRef.current?.getContent();
  if (!await confirmLongClozeFront()) return false;
  if (latest.current.activeNodeId === activeNodeId && latest.current.editorRef.current?.getContent() === content) return true;
  showClozeSaveFailed();
  return false;
}
