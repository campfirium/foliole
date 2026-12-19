import { expect, it } from 'vitest';

import { toRuntimeTextImportResult } from './importRuntimePayloads';

function payload(webLinkFallback: unknown) {
  return {
    content_fingerprint: 'c', degraded_reason: null, duplicate_semantic: 'new', failure_reason: null, import_id: 'import-link',
    imported_at: '2026-12-17T00:00:00.000Z', node_id: 'node-link', provider: 'desktop_text_file', result_status: 'imported',
    source_fingerprint: 's', source_kind: 'text', source_locator: 'clipboard://text/x', source_name: 'x',
    web_link_fallback: webLinkFallback
  };
}

it('carries the link and size of a paper PDF past the prompt size, and an unknown size as null', () => {
  const url = 'https://arxiv.org/abs/2101.00001';
  expect(toRuntimeTextImportResult(payload({ bytes: 188743680, reason: 'too_large', url })))
    .toMatchObject({ webLinkFallback: 'too_large', webLinkLargePdf: { bytes: 188743680, url } });
  expect(toRuntimeTextImportResult(payload({ bytes: null, reason: 'too_large', url })))
    .toMatchObject({ webLinkLargePdf: { bytes: null, url } });
  expect(toRuntimeTextImportResult(payload({ reason: 'no_article', url }))).toMatchObject({ webLinkFallback: 'no_article', webLinkUrl: url });
  expect(toRuntimeTextImportResult(payload({ reason: 'blocked', url }))).not.toHaveProperty('webLinkLargePdf');
});
