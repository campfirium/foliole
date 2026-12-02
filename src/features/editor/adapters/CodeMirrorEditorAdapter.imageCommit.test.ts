import { EditorView } from '@codemirror/view';
import { afterEach, expect, it, vi } from 'vitest';

import { handleClipboardImagePaste } from './clipboardImagePaste';
import { CodeMirrorEditorAdapter } from './CodeMirrorEditorAdapter';

const imported = vi.hoisted(() => vi.fn());
vi.mock('../../../shared/platform/attachmentImports', () => ({ importClipboardImageAttachment: imported }));
const editors: CodeMirrorEditorAdapter[] = [];
afterEach(() => { editors.splice(0).forEach(editor => editor.destroy()); document.body.replaceChildren(); });

it('carries the very first pasted image description through the real editor change buffer', async () => {
  const host = document.createElement('div'); document.body.append(host);
  const changed = vi.fn(); const input = vi.fn();
  const editor = new CodeMirrorEditorAdapter(host, { initialContent: 'Original', onChange: changed, onDocumentInput: input });
  editors.push(editor); editor.setNodeId('topic');
  const root = host.querySelector<HTMLElement>('.cm-editor');
  const view = root ? EditorView.findFromDOM(root) : null;
  if (!view) throw new Error('editor_view_unavailable');
  const storageKey = `${'a'.repeat(64)}.png`;
  imported.mockResolvedValue({ status: 'imported', storage_key: storageKey, original_name: 'Source.png' });
  const file = new File(['png'], 'Source.png', { type: 'image/png' });
  expect(handleClipboardImagePaste({ getData: () => '', items: [
    { kind: 'file', type: 'image/png', getAsFile: () => file }
  ] }, view, 'topic')).toBe(true);
  await vi.waitFor(() => expect(editor.getContent()).toContain(`asset://${storageKey}`));
  editor.flushContentChanges();
  const description = { storage_key: storageKey, original_name: 'Source.png', role: 'image' };
  expect(changed).toHaveBeenLastCalledWith(editor.getContent(), { nodeId: 'topic', newImageReferences: [description] });
  expect(input).toHaveBeenLastCalledWith(expect.objectContaining({ newImageReferences: [description] }));
});

it('inserts a picked image at the caret captured before the picker and carries its reference', () => {
  const host = document.createElement('div'); document.body.append(host);
  const changed = vi.fn();
  const editor = new CodeMirrorEditorAdapter(host, { initialContent: 'Before after', onChange: changed });
  editors.push(editor); editor.setNodeId('topic');
  editor.setSelection({ from: 7, to: 7 });
  const insertion = editor.beginImageInsertion();
  expect(insertion).not.toBeNull();
  const storageKey = `${'b'.repeat(64)}.png`;
  const reference = { storage_key: storageKey, original_name: 'Picked.png', role: 'image' as const };
  expect(insertion?.apply(`![Picked](asset://${storageKey})`, [reference])).toBe(true);
  editor.flushContentChanges();
  expect(editor.getContent()).toBe(`Before ![Picked](asset://${storageKey})after`);
  expect(changed).toHaveBeenLastCalledWith(editor.getContent(), { nodeId: 'topic', newImageReferences: [reference] });
});

it('refuses a picked image once the editor became read-only or the caret target was replaced', () => {
  const host = document.createElement('div'); document.body.append(host);
  const editor = new CodeMirrorEditorAdapter(host, { initialContent: 'Text', onChange: vi.fn() });
  editors.push(editor); editor.setNodeId('topic');
  editor.setSelection({ from: 2, to: 2 });
  const insertion = editor.beginImageInsertion();
  editor.setNodeId('other');
  expect(insertion?.apply('![x](asset://x.png)', [])).toBe(false);
  expect(editor.getContent()).toBe('Text');
  editor.setReadOnly(true);
  expect(editor.beginImageInsertion()).toBeNull();
});
