import { beforeEach, expect, it } from 'vitest';

import { applyImportResultStatus, DEFAULT_IMPORT_OVERVIEW, getFormalImportWebLinkFallback, useFormalImportState } from './formalImportState';

function result(importId: string, webLinkFallback?: 'blocked') {
  return {
    contentFingerprint: 'c', degradedReason: null, duplicateSemantic: 'new' as const, failureReason: null, importId,
    importedAt: '2026-12-17T00:00:00.000Z', nodeId: 'node-1', provider: 'desktop_text_file' as const, resultStatus: 'imported' as const,
    sourceFingerprint: 's', sourceKind: 'text' as const, sourceLocator: 'clipboard://text/x', sourceName: 'x',
    ...(webLinkFallback ? { webLinkFallback } : {})
  };
}

beforeEach(() => useFormalImportState.setState({ lastWebLinkFallback: null, overview: DEFAULT_IMPORT_OVERVIEW }));

it('keeps why a link was saved as a note after the overview is reread from the library', () => {
  applyImportResultStatus(result('import-link', 'blocked'));
  // The overview refresh replaces the latest result with the stored record, which has no fallback.
  useFormalImportState.setState((current) => ({ overview: { ...current.overview, latestResult: result('import-link') } }));

  expect(getFormalImportWebLinkFallback()).toEqual({ nodeId: 'node-1', reason: 'blocked' });
});

it('forgets the reason once a later import succeeds', () => {
  applyImportResultStatus(result('import-link', 'blocked'));
  applyImportResultStatus(result('import-next'));

  expect(getFormalImportWebLinkFallback()).toBeNull();
});

it('keeps the link and size of a paper PDF past the prompt size, to offer its download', () => {
  applyImportResultStatus({ ...result('import-link'), webLinkFallback: 'too_large',
    webLinkLargePdf: { bytes: null, url: 'https://arxiv.org/abs/2101.00001' } });

  expect(getFormalImportWebLinkFallback()).toEqual({
    largePdf: { bytes: null, url: 'https://arxiv.org/abs/2101.00001' }, nodeId: 'node-1', reason: 'too_large' });
});

it('keeps the page of a link that gave no article, to fix how it is read', () => {
  applyImportResultStatus({ ...result('import-link'), webLinkFallback: 'no_article', webLinkUrl: 'https://example.com/a' });

  expect(getFormalImportWebLinkFallback()).toEqual({ nodeId: 'node-1', reason: 'no_article', url: 'https://example.com/a' });
});
