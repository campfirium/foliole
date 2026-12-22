// @vitest-environment node

import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import { listPlaywrightSpecs } from './check-playwright-spec-load.mjs';

const directories = [];

afterEach(() => {
  for (const directory of directories.splice(0)) rmSync(directory, { recursive: true, force: true });
});

describe('playwright spec load check', () => {
  it('fails and names the spec when one file cannot load', () => {
    const directory = mkdtempSync(path.join(os.tmpdir(), 'spec-load-'));
    directories.push(directory);
    const config = path.join(directory, 'playwright.config.mjs');
    writeFileSync(config, "export default { testDir: '.' };\n");
    writeFileSync(path.join(directory, 'broken.spec.mjs'), "import './removed-module.mjs';\n");

    const result = listPlaywrightSpecs(config);

    expect(result.ok).toBe(false);
    expect(result.output).toContain('removed-module.mjs');
  });

  it('runs in the hosted desktop build after the electron compile the specs import', () => {
    const workflow = readFileSync('.github/workflows/hosted-quality-desktop-build.yml', 'utf8');
    const check = workflow.indexOf('run: node scripts/check-playwright-spec-load.mjs');

    expect(check).toBeGreaterThan(workflow.indexOf('run: npm run electron:compile'));
  });
});
