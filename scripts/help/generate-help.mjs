#!/usr/bin/env node
/* global console, process */

// Builds the read-only help data Foliole Aide and the CLI search from docs/help/en and docs/knowledge/en.
//   --check   fail when the generated files do not match the sources

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { readEnglishLabel } from './help-english-labels.mjs';
import { loadHelpEntries, renderHelpOutputs } from './help-source.mjs';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const outputs = Object.entries(renderHelpOutputs(loadHelpEntries(repoRoot), readEnglishLabel));

if (process.argv.includes('--check')) {
  const stale = outputs.filter(([file, content]) => {
    const target = path.join(repoRoot, file);
    return !fs.existsSync(target) || fs.readFileSync(target, 'utf8') !== content;
  });
  if (stale.length) {
    console.error(`Run npm run help:generate. Out of date: ${stale.map(([file]) => file).join(', ')}`);
    process.exitCode = 1;
  }
} else {
  for (const [file, content] of outputs) {
    fs.mkdirSync(path.dirname(path.join(repoRoot, file)), { recursive: true });
    fs.writeFileSync(path.join(repoRoot, file), content);
  }
}
