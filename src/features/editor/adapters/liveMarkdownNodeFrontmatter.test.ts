import { afterEach, expect, it, vi } from 'vitest';

import { setEditorDisplayMode } from '../model/editorDisplayMode';

import { CodeMirrorEditorAdapter } from './CodeMirrorEditorAdapter';

vi.mock('../../../shared/platform/runtimeInvoke', () => ({ getRuntimeInvoke: vi.fn(() => null) }));
vi.mock('../../../shared/platform/bridge', () => ({ openExternalUrl: vi.fn() }));

const FIELD = '---\nauthor: Jane Doe\n---\n';

function mount(onChange?: (next: string | null) => void) {
  const host = document.createElement('div');
  document.body.append(host);
  const adapter = new CodeMirrorEditorAdapter(host, {
    initialContent: '# Title\nBody', nodeFrontmatter: { value: FIELD, ...(onChange ? { onChange } : {}) }
  });
  return { adapter, host };
}

function rewrite(host: HTMLElement, text: string) {
  const input = host.querySelector('textarea')!;
  input.value = text;
  input.dispatchEvent(new Event('blur'));
}

afterEach(() => {
  document.body.innerHTML = '';
  setEditorDisplayMode('preview');
});

it('shows the stored properties compactly without putting them in the document', () => {
  const { adapter, host } = mount();
  expect(host.querySelector('.cm-md-frontmatter-meta-line')?.textContent).toBe('Jane Doe');
  expect(adapter.getContent()).toBe('# Title\nBody');
});

it.each([
  ['author: Ada', '---\nauthor: Ada\n---\n'],
  ['', null]
])('writes rewritten properties %j back to the field, leaving the document alone', (text, expected) => {
  const onChange = vi.fn();
  const { adapter, host } = mount(onChange);
  Array.from(host.querySelectorAll('button')).find((button) => button.textContent === 'meta')!.click();
  expect(host.querySelector('textarea')?.value).toBe('author: Jane Doe');
  rewrite(host, text);
  expect(onChange).toHaveBeenLastCalledWith(expected);
  expect(adapter.getContent()).toBe('# Title\nBody');
});
