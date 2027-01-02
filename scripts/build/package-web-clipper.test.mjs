// @vitest-environment node
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, expect, it } from 'vitest';

import { buildWebClippers } from './package-web-clipper.mjs';

const sourceRoot = path.resolve('extension');
const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));
let outputRoot;

beforeEach(() => { outputRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'foliole-web-clipper-')); });
afterEach(() => fs.rmSync(outputRoot, { force: true, recursive: true }));

it('gives each browser the same files with a manifest it accepts', () => {
  const [chrome, firefox] = buildWebClippers({ outputRoot, sourceRoot }).map(({ directory }) => ({
    files: fs.readdirSync(directory, { recursive: true }).sort(), manifest: readJson(path.join(directory, 'manifest.json'))
  }));

  expect(chrome.files).toEqual(firefox.files);
  expect(chrome.manifest.background).toEqual({ service_worker: 'background.js', type: 'module' });
  expect(firefox.manifest.background).toEqual({ scripts: ['background.js'], type: 'module' });
  expect(firefox.manifest.browser_specific_settings.gecko.id).toBe('web-clipper@foliole.app');
  expect(firefox.manifest.browser_specific_settings.gecko.data_collection_permissions).toEqual({ required: ['browsingActivity', 'websiteContent'] });
  expect(firefox.manifest.commands).toEqual({ _execute_action: {} });
  expect([chrome.manifest, firefox.manifest].map((manifest) => 'key' in manifest)).toEqual([false, false]);
});

it('has every message the extension shows, in every language', () => {
  const scripts = fs.readFileSync(path.join(sourceRoot, 'background.js'), 'utf8');
  const notices = [...scripts.matchAll(/const (?:COPY_)?NOTICES = \{([\s\S]*?)\n\};/g)].map(([, body]) => body).join('\n');
  const used = [
    ...[...notices.matchAll(/^ {2}(\w+):/gm)].map(([, name]) => name),
    ...[...scripts.matchAll(/(?:label: |notify\(tabId, |getMessage\()'(\w+)'/g)].map(([, name]) => name),
    ...[...fs.readFileSync(path.join(sourceRoot, 'manifest.json'), 'utf8').matchAll(/__MSG_(\w+)__/g)].map(([, name]) => name)
  ];
  for (const locale of fs.readdirSync(path.join(sourceRoot, '_locales'))) {
    const messages = Object.keys(readJson(path.join(sourceRoot, '_locales', locale, 'messages.json')));
    expect(messages.sort(), locale).toEqual([...new Set(used)].sort());
  }
});
