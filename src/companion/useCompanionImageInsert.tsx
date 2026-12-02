import { useCallback, useEffect, useRef, useState, type ChangeEvent } from 'react';

import { buildAssetMarkdownUrl } from '../../lib/platform/assetMarkdownUrl';
import type { EditorAdapter, EditorImageInsertion } from '../features/editor/adapters/EditorAdapter';
import { useTranslation } from '../shared/localization/LocalizationProvider';
import { importCompanionLocalImage } from '../shared/platform/companion/runtime/companionImageImporter';

type InsertNotice = 'failed' | 'tooLarge' | 'canceled';
const NOTICE_KEY = {
  failed: 'desktop.editor.imageInsertFailed',
  tooLarge: 'desktop.editor.imageTooLarge',
  canceled: 'desktop.editor.imagePasteCanceled'
} as const;

function imageAlt(name: string) {
  return name.replace(/\.[^.]+$/, '').replace(/[[\]\r\n]/g, ' ').trim() || 'Image';
}

/** Insert-image entry for the mobile edit mode: pick a local image, store it as an attachment, insert it at the caret. */
export function useCompanionImageInsert(editor: EditorAdapter | null | undefined, enabled: boolean) {
  const t = useTranslation();
  const input = useRef<HTMLInputElement>(null);
  const target = useRef<EditorImageInsertion | null>(null);
  const busy = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [notice, setNotice] = useState<InsertNotice | null>(null);
  const releaseTarget = useCallback(() => { target.current?.release(); target.current = null; }, []);
  useEffect(() => () => {
    releaseTarget();
    if (timer.current) clearTimeout(timer.current);
  }, [releaseTarget]);
  const show = useCallback((value: InsertNotice) => {
    setNotice(value);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setNotice(null), 4000);
  }, []);
  const available = enabled && Boolean(editor?.beginImageInsertion);
  /** Must run inside the tap handler: the picker only opens from a user gesture, and the caret is captured here. */
  const open = useCallback(() => {
    if (busy.current || !editor?.beginImageInsertion) return;
    releaseTarget();
    const next = editor.beginImageInsertion();
    if (!next) return;
    target.current = next;
    if (input.current) input.current.value = '';
    input.current?.click();
  }, [editor, releaseTarget]);
  async function onChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    const current = target.current;
    if (!file || !current) { releaseTarget(); return; }
    busy.current = true;
    try {
      const image = await importCompanionLocalImage(file);
      const markdown = `![${imageAlt(image.originalName)}](${buildAssetMarkdownUrl(image.storageKey)})`;
      const applied = current.apply(markdown, [{ storage_key: image.storageKey, original_name: image.originalName, role: 'image' }]);
      if (!applied) show('canceled');
    } catch (error) {
      show(error instanceof Error && error.message === 'local_image_size_rejected' ? 'tooLarge' : 'failed');
    } finally {
      busy.current = false;
      current.release();
      if (target.current === current) target.current = null;
    }
  }
  return {
    available,
    open,
    node: <>
      <input ref={input} type="file" accept="image/*" hidden tabIndex={-1} data-testid="companion-insert-image-input"
        onChange={(event) => { void onChange(event); }} />
      {notice ? <div role="alert" className="fixed inset-x-4 bottom-24 z-50 rounded-lg bg-companion-subtle px-4 py-3 text-ui-sm text-destructive">
        {t(NOTICE_KEY[notice])}</div> : null}
    </>
  };
}
