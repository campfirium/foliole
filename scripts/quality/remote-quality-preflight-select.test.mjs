import { expect, it } from 'vitest';

import { isPreflightTestFile } from './remote-quality-preflight-select.mjs';

it('leaves tests without a hosted run, such as release-only checks, out of the selection', () => {
  expect(isPreflightTestFile('scripts/localization/check-locales.test.mjs')).toBe(true);
  expect(isPreflightTestFile('scripts/localization/check-locales.release.test.mjs')).toBe(false);
});
