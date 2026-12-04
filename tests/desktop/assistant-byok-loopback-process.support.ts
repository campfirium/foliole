import type { Page } from '@playwright/test';

import type { LoopbackRequest } from './assistant-byok-loopback.support';
import { expect } from './harness/fixtures';

export const OUTLINE_PROMPT = 'Outline then save';
export const OUTLINE_FOLLOW_UP = 'Expand the second point';
const OUTLINE = 'OUTLINE: wins, then plans';
const OUTCOME = 'Nothing was saved';

export function outlineTurnChunks(hasToolResult: boolean) {
  if (hasToolResult) return [{ choices: [{ delta: { content: OUTCOME }, finish_reason: 'stop' }] }];
  return [
    { choices: [{ delta: { content: OUTLINE } }] },
    { choices: [{ delta: { tool_calls: [{
      function: { arguments: '{"kind":"topic","parent_id":null,"title":"BYOK Declined Outline"}', name: 'create_material' },
      id: 'save-outline', index: 0, type: 'function'
    }] }, finish_reason: 'tool_calls' }] }
  ];
}

// An outline written on the way to a declined save stays readable, outside the reply and its copy.
export async function runOutlineJourney(page: Page, requests: LoopbackRequest[]) {
  await page.evaluate(() => {
    navigator.clipboard.writeText = async (text) => { document.body.dataset.copiedReply = text; };
  });
  await page.getByLabel('Foliole Aide message').fill(OUTLINE_PROMPT);
  await page.getByRole('button', { name: 'Send', exact: true }).click();
  const approval = page.getByRole('region', { name: 'Aide wants to make these changes' });
  await expect(approval).toContainText('BYOK Declined Outline');
  await approval.getByRole('button', { name: 'Decline', exact: true }).click();
  const reply = page.locator('[data-message-role="assistant"]').last();
  await expect(reply).toContainText(OUTCOME);
  await expectFoldedOutline(page);
  await reply.getByRole('button', { name: 'Copy message', exact: true }).click();
  await expect.poll(() => page.evaluate(() => document.body.dataset.copiedReply)).toBe(OUTCOME);

  await page.getByLabel('Foliole Aide message').fill(OUTLINE_FOLLOW_UP);
  await page.getByRole('button', { name: 'Send', exact: true }).click();
  await expect(page.locator('[data-message-role="assistant"]').last()).toContainText('Loopback reply 5');
  const followUp = requests.find((request) => JSON.stringify(request.body.messages).includes(OUTLINE_FOLLOW_UP));
  expect(followUp?.body.messages).toContainEqual({ content: `${OUTLINE}\n\n${OUTCOME}`, role: 'assistant' });
}

export async function expectFoldedOutline(page: Page) {
  const reply = page.locator('[data-message-role="assistant"]').filter({ hasText: OUTCOME }).first();
  const outline = reply.getByText(OUTLINE, { exact: true });
  await expect(outline).toBeHidden();
  await reply.getByText('Progress (1)', { exact: true }).click();
  await expect(outline).toBeVisible();
}
