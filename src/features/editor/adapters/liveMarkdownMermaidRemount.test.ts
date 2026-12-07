import { waitFor } from '@testing-library/react';
import { expect, it, vi } from 'vitest';

import { APP_SETTINGS_STORAGE_KEYS } from '../../../shared/config/appSettings';
import { setEditorDisplayMode } from '../model/editorDisplayMode';

import { CodeMirrorEditorAdapter } from './CodeMirrorEditorAdapter';

const { renderMermaidSvg } = vi.hoisted(() => ({
  renderMermaidSvg: vi.fn(async () => ({ svg: '<svg data-testid="diagram" height="400"></svg>' }))
}));

vi.mock('./liveMarkdownMermaidRenderer', () => ({
  renderMermaidSvg,
  resolveMermaidThemeSignature: () => 'test-theme'
}));

function mountPreview(content: string) {
  const host = document.body.appendChild(document.createElement('div'));
  const adapter = new CodeMirrorEditorAdapter(host, { initialContent: content });
  return {
    dispose() {
      adapter.destroy();
      host.remove();
    },
    host
  };
}

it('rebuilds an already rendered diagram synchronously so its height never collapses', async () => {
  window.localStorage.setItem(APP_SETTINGS_STORAGE_KEYS.markdownSyntaxVisibility, 'hidden');
  setEditorDisplayMode('preview');
  const content = ['Intro', '', '```mermaid', 'graph TD', '    A --> B', '```', '', 'After'].join('\n');
  const first = mountPreview(content);
  try {
    await waitFor(() => {
      expect(first.host.querySelector('.cm-md-mermaid-body > svg')).not.toBeNull();
    });
  } finally {
    first.dispose();
  }

  const second = mountPreview(content);
  try {
    expect(second.host.querySelector('.cm-md-mermaid-body > svg')).not.toBeNull();
    expect(renderMermaidSvg).toHaveBeenCalledTimes(1);
  } finally {
    second.dispose();
    window.localStorage.removeItem(APP_SETTINGS_STORAGE_KEYS.markdownSyntaxVisibility);
  }
});
