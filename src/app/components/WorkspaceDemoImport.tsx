import { useEffect, useRef } from 'react';

import { CompanionEpubSplitDialog } from '../../companion/CompanionEpubSplitDialog';
import { useCompanionEpubSplit } from '../../companion/useCompanionEpubSplit';
import {
  importDemoMarkdown,
  importDemoSelectedFiles,
  useDemoRuntimeState,
  type DemoMarkdownRuntimeEntry
} from '../../shared/platform/runtime/demoRuntime';

import { CLIPBOARD_IMPORT_REQUEST_EVENT, FILE_IMPORT_REQUEST_EVENT } from './importActivityRequests';

const DEMO_IMPORT_ACCEPT = '.md,.txt,.html,.htm,.epub,.pdf,.zip,text/markdown,text/plain,text/html,application/epub+zip,application/pdf,application/zip';

export function WorkspaceDemoImport() {
  const { isDemo } = useDemoRuntimeState();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const epubSplit = useCompanionEpubSplit();

  async function importFiles(files: FileList | null) {
    if (!files) return;
    const picked = Array.from(files);
    // A folder keeps its Markdown tree; single files may also be EPUB, HTML, ZIP or PDF.
    const isFolder = picked.some(file => file.webkitRelativePath);
    const documents = isFolder ? [] : picked.filter(isDemoDocumentFile);
    const entries = await readDemoMarkdownFiles(picked);
    if (entries.length > 0 || documents.length === 0) await importDemoMarkdown(entries);
    if (documents.length > 0) await importDemoSelectedFiles(documents, (fileName, outlines) => epubSplit.ask(fileName, outlines));
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  }

  useEffect(() => {
    if (!isDemo) return undefined;
    const handleClipboardRequest = () => void importClipboardMarkdown();
    const handleFileRequest = (event: Event) => {
      openPicker(fileInputRef.current, event instanceof CustomEvent && event.detail === 'folder');
    };
    window.addEventListener(CLIPBOARD_IMPORT_REQUEST_EVENT, handleClipboardRequest);
    window.addEventListener(FILE_IMPORT_REQUEST_EVENT, handleFileRequest);
    return () => {
      window.removeEventListener(CLIPBOARD_IMPORT_REQUEST_EVENT, handleClipboardRequest);
      window.removeEventListener(FILE_IMPORT_REQUEST_EVENT, handleFileRequest);
    };
  }, [isDemo]);

  return isDemo ? (
    <>
      <input accept={DEMO_IMPORT_ACCEPT} hidden multiple type="file"
        onChange={event => void importFiles(event.target.files)} ref={fileInputRef} />
      {epubSplit.question ? <CompanionEpubSplitDialog key={epubSplit.question.fileName} question={epubSplit.question} /> : null}
    </>
  ) : null;
}

async function importClipboardMarkdown() {
  const markdown = (await navigator.clipboard?.readText?.())?.trim();
  if (!markdown) return;
  await importDemoMarkdown([{ markdown, sourceName: 'Clipboard Markdown' }]);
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
