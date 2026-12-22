import { fireEvent, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { APP_SETTINGS_STORAGE_KEYS } from '../../../shared/config/appSettings';

import { CodeMirrorEditorAdapter } from './CodeMirrorEditorAdapter';

const { openExternalUrl } = vi.hoisted(() => ({ openExternalUrl: vi.fn() }));

vi.mock('../../../shared/platform/runtimeExternalNavigation', async (importOriginal) => ({
  ...await importOriginal<typeof import('../../../shared/platform/runtimeExternalNavigation')>(),
  openExternalUrl
}));

function createAdapterHost(initialContent: string) {
  const host = document.createElement('div');
  document.body.append(host);
  const adapter = new CodeMirrorEditorAdapter(host, { initialContent });
  return { adapter, host };
}

describe('live markdown Readwise original file rendering', () => {
  beforeEach(() => {
    window.localStorage.setItem(APP_SETTINGS_STORAGE_KEYS.markdownSyntaxVisibility, 'hidden');
  });

  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('renders the Readwise omitted original file text as an editor attachment', async () => {
    const { adapter, host } = createAdapterHost([
      '# Book One',
      '',
      'Full text of this document omitted because this document is a PDF',
      '',
      '[Download original file →](https://readwise.io/reader/document_raw_content/1)'
    ].join('\n'));

    await waitFor(() => {
      const attachment = host.querySelector('.cm-md-readwise-original-file');
      expect(attachment).not.toBeNull();
      expect(attachment?.textContent).toContain('Original file not imported · PDF');
      expect(attachment?.textContent).toContain('readwise.io/reader/document_raw_content/1');
      expect(attachment?.querySelector('button[aria-label="Download original file"]')).not.toBeNull();
      expect(attachment?.querySelectorAll('button')).toHaveLength(1);
    });

    const download = host.querySelector<HTMLButtonElement>('button[aria-label="Download original file"]');
    if (download) fireEvent.click(download);
    expect(openExternalUrl).toHaveBeenCalledWith('https://readwise.io/reader/document_raw_content/1');

    adapter.destroy();
  });

  it('renders legacy pending Readwise Books status as an EPUB attachment', async () => {
    const { adapter, host } = createAdapterHost([
      '# 8个半月N1',
      '',
      '## Current status',
      '- No highlights yet',
      '- Original file missing',
      '- Book import pending',
      '',
      '## Next actions',
      '- Download original file*',
      '- Load original file*',
      '',
      '*In progress. These actions will be connected in a later task.*'
    ].join('\n'));

    await waitFor(() => {
      const attachment = host.querySelector('.cm-md-readwise-original-file');
      expect(attachment).not.toBeNull();
      expect(attachment?.textContent).toContain('Original file not imported · EPUB');
      expect(attachment?.querySelector('button')).toBeNull();
      expect(host.textContent).not.toContain('Current status');
    });

    adapter.destroy();
  });
});
