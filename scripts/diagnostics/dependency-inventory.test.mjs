// @vitest-environment node

import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import {
  classifyLicense,
  evaluateProdLicensePolicy,
  inspectDependencyInventory
} from './dependency-inventory.mjs';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

describe('dependency inventory', () => {
  it('classifies GPL dual-license (including EPL), GPL-only, missing, and unlicensed packages separately', () => {
    expect(classifyLicense('(MIT OR GPL-3.0-or-later)')).toBe('dual-license-with-gpl');
    expect(classifyLicense('EPL-2.0 OR GPL-3.0-or-later')).toBe('dual-license-with-gpl');
    expect(classifyLicense('GPL-3.0-only')).toBe('gpl-family');
    expect(classifyLicense('AGPL-3.0-only')).toBe('gpl-family');
    expect(classifyLicense('LGPL-2.1-only')).toBe('gpl-family');
    expect(classifyLicense('UNLICENSED')).toBe('unlicensed');
    expect(classifyLicense('Unlicense')).toBe('unlicense');
    expect(classifyLicense(undefined)).toBe('missing-license');
  });

  it('reports direct/transitive license and deprecated inventory from package-lock data', () => {
    const inventory = inspectDependencyInventory({
      packages: {
        '': {
          dependencies: { jszip: '3.10.1' },
          devDependencies: { glob: '7.2.3' },
          optionalDependencies: { '@foliole/desktop-dnssd': 'file:electron/native/foliole-desktop-dnssd' }
        },
        'electron/native/foliole-desktop-dnssd': {
          license: 'AGPL-3.0-only',
          version: '0.1.0'
        },
        'node_modules/@foliole/desktop-dnssd': {
          link: true,
          resolved: 'electron/native/foliole-desktop-dnssd'
        },
        'node_modules/jszip': {
          license: '(MIT OR GPL-3.0-or-later)',
          version: '3.10.1'
        },
        'node_modules/khroma': {
          version: '2.1.0'
        },
        'node_modules/glob': {
          deprecated: 'Old versions of glob are not supported.',
          dev: true,
          license: 'ISC',
          version: '7.2.3'
        },
        'node_modules/foo/node_modules/gpl-only': {
          license: 'GPL-3.0-only',
          version: '1.0.0'
        },
        'node_modules/private-lib': {
          license: 'UNLICENSED',
          version: '1.0.0'
        }
      }
    });

    expect(inventory.license.dualLicenseWithGpl).toMatchObject([{ direct: true, name: 'jszip' }]);
    expect(inventory.license.missingLicense).toMatchObject([{ direct: false, name: 'khroma' }]);
    expect(inventory.license.gplFamily).toMatchObject([
      { direct: true, firstParty: true, name: '@foliole/desktop-dnssd' },
      { direct: false, firstParty: false, name: 'gpl-only' }
    ]);
    expect(inventory.license.unlicensed).toMatchObject([{ direct: false, name: 'private-lib' }]);
    expect(inventory.deprecated).toMatchObject([{ direct: true, name: 'glob' }]);
  });

  it('blocks pure GPL/AGPL, unlicensed, and unaudited missing-license prod packages while ignoring dev and first-party links', () => {
    const inventory = inspectDependencyInventory({
      packages: {
        '': {},
        'electron/native/foliole-desktop-dnssd': { license: 'AGPL-3.0-only', version: '0.1.0' },
        'node_modules/@foliole/desktop-dnssd': { link: true, resolved: 'electron/native/foliole-desktop-dnssd' },
        'node_modules/dev-gpl': { dev: true, license: 'GPL-3.0-only', version: '1.0.0' },
        'node_modules/elkjs': { license: 'EPL-2.0 OR GPL-3.0-or-later', version: '0.12.2' },
        'node_modules/khroma': { version: '2.1.0' },
        'node_modules/bad-agpl': { license: 'AGPL-3.0-only', version: '2.0.0' },
        'node_modules/bad-unlicensed': { license: 'UNLICENSED', version: '1.0.0' },
        'node_modules/bad-missing': { version: '0.5.0' }
      }
    });

    const result = evaluateProdLicensePolicy(inventory);
    expect(result.auditedMissingCount).toBe(1);
    expect(result.violations.map(({ entry, reason }) => [entry.name, reason])).toEqual([
      ['bad-agpl', 'disallowed-gpl-family (AGPL-3.0-only)'],
      ['bad-unlicensed', 'unlicensed-package'],
      ['bad-missing', 'unaudited-missing-license']
    ]);
  });

  it('verifies the repository package-lock.json has zero disallowed third-party production licenses', () => {
    const lockfile = JSON.parse(readFileSync(path.join(REPO_ROOT, 'package-lock.json'), 'utf8'));
    const inventory = inspectDependencyInventory(lockfile);
    const result = evaluateProdLicensePolicy(inventory);

    expect(result.checkedProdCount).toBeGreaterThan(0);
    expect(result.violations).toEqual([]);
  });
});
