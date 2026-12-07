#!/usr/bin/env node
/* global console, process */

import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

const AUDITED_MISSING_LICENSE_PROD_PACKAGES = Object.freeze({
  'khroma@2.1.0': 'MIT (verified in node_modules/khroma/license)'
});

function packageNameFromPath(packagePath) {
  const parts = packagePath.split('/');
  const index = parts.lastIndexOf('node_modules');
  if (index < 0) return null;
  const name = parts[index + 1];
  if (!name) return null;
  return name.startsWith('@') ? `${name}/${parts[index + 2] ?? ''}` : name;
}

function classifyLicense(license) {
  if (typeof license !== 'string' || !license.trim()) return 'missing-license';
  const normalized = license.trim();
  if (/^UNLICENSED$/iu.test(normalized)) return 'unlicensed';
  if (/^Unlicense$/iu.test(normalized)) return 'unlicense';
  const upper = normalized.toUpperCase();
  const hasGpl = /\b(?:A?GPL|LGPL)-?\d/u.test(upper);
  if (!hasGpl) return 'declared';
  const hasStoreCompatibleOption = /\b(?:MIT|APACHE|BSD|ISC|MPL|EPL|UNLICENSE)\b/u.test(upper);
  return hasStoreCompatibleOption && /\bOR\b/u.test(upper) ? 'dual-license-with-gpl' : 'gpl-family';
}

function directDependencyNames(rootPackage) {
  return new Set([
    ...Object.keys(rootPackage.dependencies ?? {}),
    ...Object.keys(rootPackage.devDependencies ?? {}),
    ...Object.keys(rootPackage.optionalDependencies ?? {}),
    ...Object.keys(rootPackage.peerDependencies ?? {})
  ]);
}

function resolvePackageEntry(packages, packageEntry) {
  if (packageEntry?.link && typeof packageEntry.resolved === 'string') {
    return packages[packageEntry.resolved] ?? packageEntry;
  }
  return packageEntry ?? {};
}

function isFirstPartyPackage(packagePath, packageEntry) {
  return Boolean(packageEntry?.link) || packagePath.startsWith('electron/native/');
}

function inspectDependencyInventory(lockfile) {
  const packages = lockfile.packages ?? {};
  const rootPackage = packages[''] ?? {};
  const directNames = directDependencyNames(rootPackage);
  const entries = [];

  for (const [packagePath, rawEntry] of Object.entries(packages)) {
    if (!packagePath) continue;
    const name = packageNameFromPath(packagePath);
    if (!name) continue;
    const entry = resolvePackageEntry(packages, rawEntry);
    const direct = directNames.has(name) && packagePath === `node_modules/${name}`;
    entries.push({
      deprecated: typeof entry.deprecated === 'string' ? entry.deprecated : null,
      dev: Boolean(rawEntry?.dev ?? entry.dev),
      direct,
      firstParty: isFirstPartyPackage(packagePath, rawEntry),
      license: entry.license ?? null,
      licenseClass: classifyLicense(entry.license),
      name,
      packagePath,
      version: entry.version ?? null
    });
  }

  return {
    deprecated: entries.filter((entry) => entry.deprecated),
    entries,
    license: {
      dualLicenseWithGpl: entries.filter((entry) => entry.licenseClass === 'dual-license-with-gpl'),
      gplFamily: entries.filter((entry) => entry.licenseClass === 'gpl-family'),
      missingLicense: entries.filter((entry) => entry.licenseClass === 'missing-license'),
      unlicensed: entries.filter((entry) => entry.licenseClass === 'unlicensed'),
      unlicense: entries.filter((entry) => entry.licenseClass === 'unlicense')
    },
    total: entries.length
  };
}

function evaluateProdLicensePolicy(inventory, auditedMissing = AUDITED_MISSING_LICENSE_PROD_PACKAGES) {
  const prodThirdParty = (inventory.entries ?? []).filter((entry) => !entry.dev && !entry.firstParty);
  const violations = [];
  let auditedMissingCount = 0;

  for (const entry of prodThirdParty) {
    const id = `${entry.name}@${entry.version ?? 'unknown'}`;
    if (entry.licenseClass === 'gpl-family') {
      violations.push({ entry, reason: `disallowed-gpl-family (${entry.license ?? 'unknown'})` });
    } else if (entry.licenseClass === 'unlicensed') {
      violations.push({ entry, reason: 'unlicensed-package' });
    } else if (entry.licenseClass === 'missing-license') {
      if (Object.hasOwn(auditedMissing, id)) {
        auditedMissingCount += 1;
      } else {
        violations.push({ entry, reason: 'unaudited-missing-license' });
      }
    }
  }

  return { auditedMissingCount, checkedProdCount: prodThirdParty.length, violations };
}

function summarizeEntries(entries) {
  return entries.map((entry) =>
    `${entry.direct ? 'direct' : 'transitive'} ${entry.name}@${entry.version ?? 'unknown'} ${entry.packagePath}`
  );
}

function printInventory(inventory) {
  console.log(`[dependency-inventory] total=${inventory.total}`);
  for (const [label, entries] of Object.entries(inventory.license)) {
    console.log(`[dependency-inventory] license.${label}=${entries.length}`);
    for (const line of summarizeEntries(entries)) console.log(`  ${line}`);
  }
  console.log(`[dependency-inventory] deprecated=${inventory.deprecated.length}`);
  for (const line of summarizeEntries(inventory.deprecated)) console.log(`  ${line}`);
}

function main() {
  const args = process.argv.slice(2);
  const check = args.includes('--check');
  const json = args.includes('--json');
  const explicitLockPath = args.find((arg) => !arg.startsWith('--'));
  const lockPath = explicitLockPath ?? path.join(REPO_ROOT, 'package-lock.json');
  const inventory = inspectDependencyInventory(JSON.parse(readFileSync(lockPath, 'utf8')));
  if (check) {
    const policy = evaluateProdLicensePolicy(inventory);
    if (policy.violations.length > 0) {
      console.error('[dependency-inventory] disallowed third-party production licenses detected:');
      for (const { entry, reason } of policy.violations) {
        console.error(`  ${entry.name}@${entry.version ?? 'unknown'} (${entry.packagePath}): ${reason}`);
      }
      process.exitCode = 1;
      return;
    }
    console.log(
      `[dependency-inventory] ok: prod third-party licenses clean (checked=${policy.checkedProdCount}, auditedMissing=${policy.auditedMissingCount})`
    );
    return;
  }
  if (json) {
    console.log(JSON.stringify(inventory, null, 2));
    return;
  }
  printInventory(inventory);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main();
}

export {
  AUDITED_MISSING_LICENSE_PROD_PACKAGES,
  classifyLicense,
  evaluateProdLicensePolicy,
  inspectDependencyInventory
};
