#!/usr/bin/env node
/* global console */

// Writes the data behind the website's Features page: the released user guide entries, plus the
// interface names they mention in every language the site publishes. The website repository takes
// it in with `npm run features:sync`.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { runnerImport } from 'vite';

import { loadHelpEntries } from './help-source.mjs';
import { renderSiteFeatures } from './site-features.mjs';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const output = path.join(repoRoot, 'dist/site-features/features-source.json');
const load = async (file) => (await runnerImport(path.join(repoRoot, file), { configFile: false })).module;

/** Website locale id to app catalog; the site publishes one Portuguese variant. */
const CATALOGS = {
  en: ['en', 'EN_TRANSLATIONS'], de: ['de'], es: ['es'], fr: ['fr'], hi: ['hi'], it: ['it'], ja: ['ja'],
  ko: ['ko'], pl: ['pl'], pt: ['ptBR'], ru: ['ru'], 'zh-Hans': ['zhHans', 'ZH_HANS_TRANSLATIONS'],
  'zh-Hant': ['zh-Hant']
};

const { defaultSystemEntryDisplayName } = await load('src/shared/localization/systemEntryNames.ts');
const catalogs = {};
for (const [locale, [file, name = 'TRANSLATIONS']] of Object.entries(CATALOGS)) {
  catalogs[locale] = (await load(`src/shared/localization/locales/${file}.ts`))[name];
}

function resolveLabel(locale, ref) {
  const [kind, key] = [ref.slice(0, ref.indexOf(':')), ref.slice(ref.indexOf(':') + 1)];
  const appLocale = locale === 'pt' ? 'pt-BR' : locale;
  const label = kind === 'sys'
    ? defaultSystemEntryDisplayName(appLocale, key)
    : catalogs[locale][key] ?? catalogs.en[key];
  if (!label) throw new Error(`No ${locale} interface name for ${ref}`);
  return label.replace(/\s*(?:\.\.\.|…)$/u, '');
}

const features = renderSiteFeatures(loadHelpEntries(repoRoot), (refs) => Object.fromEntries(
  Object.keys(CATALOGS).map((locale) => [locale, Object.fromEntries(refs.map((ref) => [ref, resolveLabel(locale, ref)]))])
));
fs.mkdirSync(path.dirname(output), { recursive: true });
fs.writeFileSync(output, `${JSON.stringify(features, null, 2)}\n`);
console.log(`${features.groups.reduce((sum, group) => sum + group.entries.length, 0)} entries -> ${output}`);
