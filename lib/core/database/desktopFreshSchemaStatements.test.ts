import { expect, it } from 'vitest';

import { DESKTOP_FRESH_SCHEMA_STATEMENTS } from './desktopFreshSchemaStatements.js';

it('creates the Feed tables a subscription listing reads on a fresh library', () => {
  const sql = DESKTOP_FRESH_SCHEMA_STATEMENTS.join('\n');
  expect(sql).toContain('feed_subscriptions');
  expect(sql).toContain('feed_gap_events');
});
