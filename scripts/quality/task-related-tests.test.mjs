import { expect, it } from 'vitest';

import { blindSpotTests } from './task-related-tests.mjs';

const tests = ['electron/database/a.test.ts', 'lib/core/b.test.ts', 'src/test/app-smoke-c.test.tsx',
  'src/app/d.test.tsx'];

it('adds every database and library test when a schema step changes', () => {
  expect(blindSpotTests(['lib/core/database/frontmatterMigration.ts'], tests))
    .toEqual(['electron/database/a.test.ts', 'lib/core/b.test.ts']);
});

it('adds the whole-app smoke tests when a screen changes', () => {
  expect(blindSpotTests(['src/app/components/List.tsx'], tests)).toEqual(['src/test/app-smoke-c.test.tsx']);
});

it('adds nothing for test-only and unrelated changes', () => {
  expect(blindSpotTests(['src/app/d.test.tsx', 'docs/a.md'], tests)).toEqual([]);
});
