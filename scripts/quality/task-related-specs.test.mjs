import { expect, it } from 'vitest';

import { affectedSpecs, droppedNames } from './task-related-specs.mjs';

const diff = [
  'diff --git a/src/app/List.tsx b/src/app/List.tsx',
  "-import x from '../old/path';",
  "-<button data-testid=\"folder-sort\" aria-label=\"Sort by date\">",
  "+<button data-testid=\"folder-sort\" aria-label=\"Order\">",
  'diff --git a/ios/App/Store.swift b/ios/App/Store.swift',
  '-  func reloadLibrary() {',
  'diff --git a/src/app/List.test.tsx b/src/app/List.test.tsx',
  "-expect('Gone from test')"
].join('\n');

it('keeps only the names the product change dropped', () => {
  expect(droppedNames(diff)).toEqual(['Sort by date', 'reloadLibrary']);
});

it('lists the specs that still use a dropped name', () => {
  const texts = { 'tests/desktop/a.spec.ts': "getByLabel('Sort by date')", 'tests/desktop/b.spec.ts': 'other' };
  expect(affectedSpecs(['Sort by date'], Object.keys(texts), (file) => texts[file]))
    .toEqual([['tests/desktop/a.spec.ts', ['Sort by date']]]);
});

it('searches a templated id by its fixed prefix', () => {
  const change = 'diff --git a/src/app/A.tsx b/src/app/A.tsx\n-<p id={`folder-title-${id}`}>';
  expect(droppedNames(change)).toEqual(['folder-title-']);
});
