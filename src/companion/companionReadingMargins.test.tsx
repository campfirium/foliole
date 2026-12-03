import { readFileSync } from 'node:fs';
import path from 'node:path';

import { render } from '@testing-library/react';
import { expect, it } from 'vitest';

import { readingMarginStyle } from './companionReadingMargins';
import { createBodyBoundaryReader } from './companionReadingStateTable.geometry.testSupport';

const boundary = createBodyBoundaryReader(readFileSync(path.resolve('src/companion/companionReadingDisplay.css'), 'utf8'));

function bodyAt(mode: 'docked' | 'floating', topMargin: number, bottomMargin: number) {
  const view = render(<section data-reading-body={mode} style={readingMarginStyle({ topMargin, bottomMargin })} />);
  const result = boundary();
  view.unmount();
  return result;
}

it('measures each margin from what is fixed at that edge', () => {
  // Default margins keep the body against the toolbars or the safe areas.
  expect(bodyAt('docked', 8, 8)).toBe('72/72');
  expect(bodyAt('floating', 8, 8)).toBe('24/16');
  // The first 8px scrolls with the text; the rest moves that edge only.
  expect(bodyAt('docked', 40, 8)).toBe('104/72');
  expect(bodyAt('floating', 8, 28)).toBe('24/36');
});
