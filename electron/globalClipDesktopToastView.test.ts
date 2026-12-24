// @vitest-environment node

import { expect, it } from 'vitest';

import { resolveToastDisplayMs, type GlobalClipWebLinkReason } from './globalClipDesktopToastState.js';
import { buildToastUpdateScript } from './globalClipDesktopToastView.js';

const SAVED = 'Saved to Inbox';

function script(reason?: GlobalClipWebLinkReason) {
  return buildToastUpdateScript('success', 'node-1', 'https://blog.example/', 'en', reason);
}

function metaOf(reason?: GlobalClipWebLinkReason) {
  return /const metaText = (.*);/.exec(script(reason))?.[1] ?? '';
}

it.each(['blocked', 'no_article', 'not_web_page', 'too_large', 'unreachable'] as const)(
  'says only the link was saved for %s and stays longer than an ordinary clip', (reason) => {
    expect(metaOf(reason)).toContain('Link only');
    expect(metaOf(reason)).not.toContain(SAVED);
    expect(resolveToastDisplayMs('success', 'darwin', reason)).toBeGreaterThan(resolveToastDisplayMs('success', 'darwin'));
  });

it.each(['existing', 'restored'] as const)('does not claim a new save for %s', (reason) => {
  expect(metaOf(reason)).not.toContain(SAVED);
});

it.each([undefined, 'no_transcript', 'paper_pdf', 'rule_missed'] as const)('keeps the ordinary line when the page arrived (%s)', (reason) => {
  expect(metaOf(reason)).toContain(SAVED);
});
