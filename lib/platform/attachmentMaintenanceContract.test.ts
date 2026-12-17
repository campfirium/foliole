import { expect, it } from 'vitest';

import { parseAttachmentMaintenanceRequest } from './attachmentMaintenanceContract.js';

it('accepts explicit maintenance actions and bounded settings', () => {
  expect(parseAttachmentMaintenanceRequest({ action: 'configure', settings: { automatic: false, observationThreshold: 30 } }))
    .toEqual({ action: 'configure', settings: { automatic: false, observationThreshold: 30 } });
  expect(parseAttachmentMaintenanceRequest({ action: 'delete-files', storageKeys: ['a'.repeat(64) + '.png'] }))
    .toEqual({ action: 'delete-files', storageKeys: ['a'.repeat(64) + '.png'] });
});

it('rejects malformed requests and thresholds before reaching host file operations', () => {
  for (const value of [null, {}, { action: 'delete' }, { action: 'delete-files', storageKeys: [1] }, { action: 'delete-files' },
    { action: 'clean' }, { action: 'restore', storageKeys: ['a'.repeat(64) + '.png'] }, { action: 'empty-trash' },
    ...[0, -1, 1.5, Infinity, '1'].map((observationThreshold) => ({ action: 'configure', settings: { automatic: true, observationThreshold } })),
    { action: 'configure', settings: { automatic: 'yes', observationThreshold: 1 } }]) {
    expect(() => parseAttachmentMaintenanceRequest(value)).toThrow('request_invalid');
  }
});
