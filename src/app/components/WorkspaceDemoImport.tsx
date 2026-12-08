import { useEffect, useRef } from 'react';

import { CompanionEpubSplitDialog } from '../../companion/CompanionEpubSplitDialog';
import { useCompanionEpubSplit } from '../../companion/useCompanionEpubSplit';
import { useTranslation } from '../../shared/localization/LocalizationProvider';
import {
  importDemoMarkdown,
  importDemoSelectedFiles,
  useDemoRuntimeState,
  type DemoMarkdownRuntimeEntry
} from '../../shared/platform/runtime/demoRuntime';
import { showAppRuntimeNotice } from '../../shared/ui/AppRuntimeNotice';

import { CLIPBOARD_IMPORT_REQUEST_EVENT, FILE_IMPORT_REQUEST_EVENT } from './importActivityRequests';

/** The Demo is for trying small files; anything bigger is skipped before it is read. */
export const DEMO_IMPORT_FILE_LIMIT_BYTES = 20 * 1024 * 1024;
const DEMO_IMPORT_ACCEPT = '.md,.txt,.html,.htm,.epub,.pdf,.zip,text/markdown,text/plain,text/html,application/epub+zip,application/pdf,application/zip';

export function WorkspaceDemoImport() {
  const { isDemo } = useDemoRuntimeState();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const epubSplit = useCompanionEpubSplit();
  const t = useTranslation();

  async function importFiles(files: FileList | null) {
    if (!files) return;
    const all = Array.from(files);
    const picked = all.filter(file => file.size <= DEMO_IMPORT_FILE_LIMIT_BYTES);
    let tooLarge = all.length - picked.length > 0;
    let failed = false;
    // A folder keeps its Markdown tree; single files may also be EPUB, HTML, ZIP or PDF.
    const isFolder = picked.some(file => file.webkitRelativePath);
    const documents = isFolder ? [] : picked.filter(isDemoDocumentFile);
    const entries = await readDemoMarkdownFiles(picked);
    if (entries.length > 0 || documents.length === 0) failed = Boolean((await importDemoMarkdown(entries)).failed);
    if (documents.length > 0) {
      const result = await importDemoSelectedFiles(documents, (fileName, outlines) => epubSplit.ask(fileName, outlines));
      tooLarge ||= result.tooLargeCount > 0;
      failed ||= result.failedCount > 0;
    }
    if (tooLarge) showAppRuntimeNotice(t('desktop.demo.importTooLarge'), 'error');
    else if (failed) showAppRuntimeNotice(t('desktop.demo.importFailed'), 'error');
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  }

  useEffect(() => {
    if (!isDemo) return undefined;
    const handleClipboardRequest = () => void importClipboardMarkdown().then((outcome) => {
      if (outcome === 'empty') showAppRuntimeNotice(t('desktop.workspaceActivity.import.clipboard.empty'), 'info');
      else if (outcome === 'unreadable') showAppRuntimeNotice(t('companion.capture.error.clipboardFailed'), 'error');
    });
    const handleFileRequest = (event: Event) => {
      openPicker(fileInputRef.current, event instanceof CustomEvent && event.detail === 'folder');
    };
    window.addEventListener(CLIPBOARD_IMPORT_REQUEST_EVENT, handleClipboardRequest);
    window.addEventListener(FILE_IMPORT_REQUEST_EVENT, handleFileRequest);
    return () => {
      window.removeEventListener(CLIPBOARD_IMPORT_REQUEST_EVENT, handleClipboardRequest);
      window.removeEventListener(FILE_IMPORT_REQUEST_EVENT, handleFileRequest);
    };
  }, [isDemo, t]);

  return isDemo ? (
    <>
      <input accept={DEMO_IMPORT_ACCEPT} hidden multiple type="file"
        onChange={event => void importFiles(event.target.files)} ref={fileInputRef} />
      {epubSplit.question ? <CompanionEpubSplitDialog key={epubSplit.question.fileName} question={epubSplit.question} /> : null}
    </>
  ) : null;
}

/** Browsers may refuse to read the clipboard; say so instead of failing silently. */
async function importClipboardMarkdown(): Promise<'imported' | 'empty' | 'unreadable'> {
  let markdown: string | undefined;
  try {
    markdown = (await navigator.clipboard?.readText?.())?.trim();
  } catch {
    return 'unreadable';
  }
  if (!markdown) return 'empty';
  await importDemoMarkdown([{ markdown, sourceName: 'Clipboard Markdown' }]);
  return 'imported';
}

function openPicker(input: HTMLInputElement | null, folder: boolean) {
  if (!input) return;
  input.toggleAttribute('webkitdirectory', folder);
  input.click();
}

async function readDemoMarkdownFiles(files: File[]): Promise<DemoMarkdownRuntimeEntry[]> {
  const entries: DemoMarkdownRuntimeEntry[] = [];
  for (const file of files) {
    if (!isDemoMarkdownFile(file)) continue;
    const markdown = (await file.text()).trim();
    if (!markdown) continue;
    entries.push({
      markdown,
      relativePath: file.webkitRelativePath || file.name,
      sourceName: file.name
    });
  }
  return entries;
}

function isDemoMarkdownFile(file: File) {
  const path = (file.webkitRelativePath || file.name).replace(/\\/g, '/');
  return /\.(md|txt)$/i.test(file.name) && !path.split('/').some((segment) => segment.startsWith('.'));
}

function isDemoDocumentFile(file: File) {
  return /\.(html?|epub|pdf|zip)$/i.test(file.name);
}
