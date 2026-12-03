// @vitest-environment node
import { describe, expect, it } from 'vitest';

import {
  inspectScriptDomainContract,
  validateScriptAsset
} from './check-script-domain-contract.mjs';

describe('script domain contract guard', () => {
  it('validates the real repository without executing registered adapters', () => {
    const result = inspectScriptDomainContract();

    expect(result.ok, result.violations.join('\n')).toBe(true);
    expect(result.confirm.map((asset) => asset.path)).toContain('scripts/oneoff/migrate-workspace-data.mjs');
  });

  it('rejects invalid lifecycle and execution records', () => {
    expect(validateScriptAsset({
      confirmReason: '',
      disposition: 'confirm',
      path: 'scripts/example.mjs',
      placements: ['shared-core']
    })).toContain('confirm asset requires a reason');
    expect(validateScriptAsset({
      confirmReason: null,
      disposition: 'active',
      path: 'scripts/example.mjs',
      placements: ['unknown']
    })).toContain('unknown execution placement: unknown');
  });
});
