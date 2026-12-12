// @vitest-environment node
import { describe, expect, it } from 'vitest';

import { remapTextAnchorLocator } from './textAnchorLocator.js';

const CRLF = '# Title\r\n\r\nrule one\r\n\r\nrule two\r\n';
const LF = CRLF.replaceAll('\r\n', '\n');

describe('text anchors on a CRLF parent', () => {
  it('stays on the same occurrence when an edit saves the parent with LF line endings', () => {
    const from = CRLF.indexOf('rule');
    const locator = { from, originalText: 'rule', to: from + 4 };

    expect(remapTextAnchorLocator(`${LF}more`, locator, CRLF)).toEqual({
      from: LF.indexOf('rule'), originalText: 'rule', to: LF.indexOf('rule') + 4
    });
  });

  it('keeps a multi-line anchor when an edit saves the parent with LF line endings', () => {
    const from = CRLF.indexOf('one');
    const originalText = 'one\r\n\r\nrule';
    const locator = { from, originalText, to: from + originalText.length };

    expect(remapTextAnchorLocator(`${LF}more`, locator, CRLF)).toEqual({
      from: LF.indexOf('one'), originalText: 'one\n\nrule', to: LF.indexOf('one') + 'one\n\nrule'.length
    });
  });
});
