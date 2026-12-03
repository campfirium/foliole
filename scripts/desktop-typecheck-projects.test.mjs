// @vitest-environment node
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';

import ts from 'typescript';
import { expect, it } from 'vitest';

const root = process.cwd();
const script = JSON.parse(fs.readFileSync('package.json', 'utf8')).scripts['typecheck:desktop:raw'];
const steps = script.split('&&').map(command => {
  const match = /^node --max-old-space-size=(\d+) node_modules\/typescript\/bin\/tsc -p (\S+) --noEmit --incremental --tsBuildInfoFile (\.cache\/typescript\/\S+\.tsbuildinfo)$/u.exec(command.trim());
  if (!match) throw new Error(`Unexpected desktop typecheck command: ${command}`);
  return { heapMb: Number(match[1]), project: match[2], buildInfo: match[3] };
});

function parsedProject(project) {
  const { config, error } = ts.readConfigFile(project, ts.sys.readFile);
  if (error) throw new Error(ts.flattenDiagnosticMessageText(error.messageText, '\n'));
  return ts.parseJsonConfigFileContent(config, ts.sys, path.dirname(path.resolve(project)));
}

it('gives every desktop TypeScript project a 2 GiB heap', () => {
  for (const step of steps) expect(step.heapMb).toBe(2048);
});

it('keeps a separate incremental cache for every desktop TypeScript project', () => {
  expect(new Set(steps.map(step => step.buildInfo)).size).toBe(steps.length);
});

it('typechecks every renderer test once without dropping source or host projects', () => {
  const baseline = ['ts', 'tsx'].flatMap(extension => ts.parseJsonConfigFileContent({
    extends: './tsconfig.json',
    include: [`src/**/*.test.${extension}`, 'src/**/*.d.ts', 'src/test/setup.ts'],
  }, ts.sys, root).fileNames);
  const isRendererTest = file => file.startsWith(path.join(root, 'src') + path.sep) && /\.test\.tsx?$/u.test(file);
  const expected = baseline.filter(isRendererTest).sort();
  const actual = steps.flatMap(({ project }) => parsedProject(project).fileNames.filter(isRendererTest)).sort();
  expect(actual).toEqual(expected);
  expect(steps.map(({ project }) => project)).toContain('tsconfig.desktop-source.json');
  expect(steps.map(({ project }) => project)).toContain('electron/tsconfig.json');
});

it('preserves renderer source and test support coverage without rooting helpers in desktop source', () => {
  const expected = ts.parseJsonConfigFileContent({
    extends: './tsconfig.json',
    include: ['src', 'vite.config.ts', 'eslint.config.js'],
    exclude: ['src/**/*.test.ts', 'src/**/*.test.tsx']
  }, ts.sys, root).fileNames;
  const projects = [
    'tsconfig.desktop-source.json',
    'tsconfig.desktop-companion-source.json',
    'tsconfig.desktop-test-support-integration.json',
    'tsconfig.desktop-test-support.json',
  ];
  const actual = new Set(steps.filter(({ project }) => projects.includes(project))
    .flatMap(({ project }) => parsedProject(project).fileNames));
  expect([...actual].sort()).toEqual(expected.sort());

  const desktopRoots = parsedProject('tsconfig.desktop-source.json').fileNames;
  const helperRoots = desktopRoots.filter(file => (
    path.relative(root, file).startsWith(`src${path.sep}test${path.sep}`)
    || /(?:testSupport|test-support|testUtils|test-utils|testFixtures|fixture)\.tsx?$/iu.test(file)
  ));
  expect(helperRoots).toEqual([]);
});
