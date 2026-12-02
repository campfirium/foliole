import { useCallback, useEffect, useRef, useState, type ChangeEvent, type RefObject } from 'react';

import { buildAssetMarkdownUrl } from '../../lib/platform/assetMarkdownUrl';
import type { EditorAdapter, EditorImageInsertion } from '../features/editor/adapters/EditorAdapter';
import { useTranslation } from '../shared/localization/LocalizationProvider';
import { importCompanionLocalImage } from '../shared/platform/companion/runtime/companionImageImporter';
import { hasClipboardImage, readClipboardImage } from '../shared/platform/companion/runtime/imageClipboard';

type InsertNotice = 'failed' | 'tooLarge' | 'canceled';
const NOTICE_KEY = {
  failed: 'desktop.editor.imageInsertFailed',
  tooLarge: 'desktop.editor.imageTooLarge',
  canceled: 'desktop.editor.imagePasteCanceled'
} as const;

function imageAlt(name: string) {
  return name.replace(/\.[^.]+$/, '').replace(/[[\]\r\n]/g, ' ').trim() || 'Image';
}

function useInsertNotice() {
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [notice, setNotice] = useState<InsertNotice | null>(null);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  const show = useCallback((value: InsertNotice) => {
    setNotice(value);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setNotice(null), 4000);
  }, []);
  return { notice, show };
}

function InsertImageSurface(props: { input: RefObject<HTMLInputElement | null>; notice: InsertNotice | null; onChange(event: ChangeEvent<HTMLInputElement>): void }) {
  const t = useTranslation();
  return <>
    <input ref={props.input} type="file" accept="image/*" hidden tabIndex={-1} data-testid="companion-insert-image-input"
      onChange={props.onChange} />
    {props.notice ? <div role="alert" className="fixed inset-x-4 bottom-24 z-floating rounded-lg bg-companion-subtle px-4 py-3 text-ui-sm text-destructive">
      {t(NOTICE_KEY[props.notice])}</div> : null}
  </>;
}

/** Asks only whether the clipboard holds an image (no read, no permission prompt) each time the sheet opens. */
function useClipboardImagePresent(active: boolean) {
  const [present, setPresent] = useState(false);
  useEffect(() => {
    setPresent(false);
    if (!active) return;
    let current = true;
    void hasClipboardImage().then(value => { if (current) setPresent(value); });
    return () => { current = false; };
  }, [active]);
  return present;
}

/** Insert-image entry for the mobile edit mode: pick a local image, store it as an attachment, insert it at the caret. */
export function useCompanionImageInsert(editor: EditorAdapter | null | undefined, enabled: boolean, sheetOpen = false) {
  const input = useRef<HTMLInputElement>(null);
  const target = useRef<EditorImageInsertion | null>(null);
  const busy = useRef(false);
  const { notice, show } = useInsertNotice();
  const releaseTarget = useCallback(() => { target.current?.release(); target.current = null; }, []);
  useEffect(() => releaseTarget, [releaseTarget]);
  const available = enabled && Boolean(editor?.beginImageInsertion);
  const clipboardHasImage = useClipboardImagePresent(available && sheetOpen);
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
  /** Stores the file as an attachment and inserts it at the caret captured when the user tapped; always releases the target. */
  async function insertFile(current: EditorImageInsertion, load: () => Promise<File | null>) {
    busy.current = true;
    try {
      const file = await load();
      if (!file) { show('failed'); return; }
      const image = await importCompanionLocalImage(file);
      const markdown = `![${imageAlt(image.originalName)}](${buildAssetMarkdownUrl(image.storageKey)})`;
      const applied = current.apply(markdown, [{ storage_key: image.storageKey, original_name: image.originalName, role: 'image' }]);
      if (!applied) show('canceled');
    } catch (error) {
      const message = error instanceof Error ? error.message : '';
      show(message === 'local_image_size_rejected' || message === 'clipboard_image_too_large' ? 'tooLarge' : 'failed');
    } finally {
      busy.current = false;
      current.release();
      if (target.current === current) target.current = null;
    }
  }
  function onChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    const current = target.current;
    if (!file || !current) { releaseTarget(); return; }
    void insertFile(current, async () => file);
  }
  /** Must run inside the tap handler: the caret is captured here, then the clipboard image is read natively. */
  async function paste() {
    if (busy.current || !editor?.beginImageInsertion) return;
    releaseTarget();
    const next = editor.beginImageInsertion();
    if (!next) return;
    target.current = next;
    await insertFile(next, readClipboardImage);
  }
  return {
    available,
    open,
    pasteAvailable: available && clipboardHasImage,
    paste,
    node: <InsertImageSurface input={input} notice={notice} onChange={onChange} />
  };
}
