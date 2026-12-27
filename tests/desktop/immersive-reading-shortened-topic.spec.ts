import path from 'node:path';

import type { Page } from '@playwright/test';

import { runAgentCli } from '../../scripts/agent-control/foliole-agent.mjs';

import { expect, test } from './harness/fixtures';
import { IMMERSIVE_READING_KEY } from './harness/immersiveReadingShortcut';
import { expectWorkspaceShell } from './harness/settings';

const TOPIC_ID = 'immersive-shortened-topic';
const OTHER_ID = 'immersive-other-topic';
const paragraph = (name: string, index: number) =>
  `${name} ${index} ${'keeps going for a few lines so the topic still scrolls. '.repeat(8)}`.trim();
const body = (name: string, count: number) =>
  Array.from({ length: count }, (_, index) => paragraph(name, index + 1)).join('\n\n');

async function runCli(command: string[]) {
  const result = await runAgentCli(command);
  expect(result.status).toBe(0);
  return result.output as Record<string, unknown>;
}

async function openTopic(page: Page, id: string, text: string) {
  await page.evaluate((nodeId) => window.__folioleWorkspaceDebug!.openNode(nodeId), id);
  await expect(page.locator('.prompt-editor-host .cm-content')).toContainText(text);
}

const markedParagraph = (page: Page) => page.evaluate(() =>
  [...document.querySelectorAll('.prompt-editor-host .cm-paragraph-marker-line')]
    .map((line) => line.textContent?.trim()).find(Boolean)?.match(/^\w+ \d+/)?.[0] ?? null);

test('moves the paragraph marker in a topic shortened since it was last read', async ({ desktopApp, desktopWindow: page }) => {
  await expectWorkspaceShell(page);
  await page.waitForFunction(() => window.__folioleWorkspaceDebug?.isHydrated());
  await page.evaluate(async ({ id, long, other, otherId }) => {
    await window.__folioleWorkspaceDebug!.seedNodes([
      { id, kind: 'topic', title: 'Shortened topic', content: long },
      { id: otherId, kind: 'topic', title: 'Other topic', content: other }
    ], { persist: true });
  }, { id: TOPIC_ID, long: body('Long', 60), other: body('Other', 3), otherId: OTHER_ID });

  await openTopic(page, TOPIC_ID, 'Long 1 ');
  const scroller = page.locator('.prompt-editor-host .cm-scroller');
  await scroller.hover();
  await page.mouse.wheel(0, 4000);
  const shortened = body('Short', 12);
  await expect.poll(() => page.evaluate((id) =>
    window.__folioleWorkspaceDebug!.getNodeViewState(id)?.scrollTop ?? 0, TOPIC_ID)).toBeGreaterThan(3000);
  await openTopic(page, OTHER_ID, 'Other 1 ');

  const descriptor = path.join(
    await desktopApp.evaluate(({ app }) => app.getPath('userData')), 'cache', 'agent-control-session.json');
  const { material } = await runCli(['materials/read', '--descriptor', descriptor, '--id', TOPIC_ID]) as
    { material: { updated_at: string } };
  await runCli(['materials/update', '--descriptor', descriptor, '--id', TOPIC_ID,
    '--expected-updated-at', material.updated_at, `--content=${shortened}`]);

  // Drop the cached long body, as when the topic was last read in an earlier session.
  await page.reload();
  await expectWorkspaceShell(page);
  await page.waitForFunction(() => window.__folioleWorkspaceDebug?.isHydrated());
  await openTopic(page, OTHER_ID, 'Other 1 ');

  await page.keyboard.press(IMMERSIVE_READING_KEY);
  await expect(page.locator('[data-workspace-side-column="list"]')).toHaveCount(0);
  await expect.poll(() => markedParagraph(page)).toMatch(/^Other/);
  await page.waitForTimeout(1000);
  await openTopic(page, TOPIC_ID, 'Short ');
  await page.waitForTimeout(1000);
  await scroller.hover();
  await page.mouse.wheel(0, -5000);
  await page.waitForTimeout(300);
  await page.mouse.wheel(0, 700);
  await expect.poll(async () => Number((await markedParagraph(page))?.match(/\d+/)?.[0])).toBeGreaterThan(2);
  await expect.poll(async () => Number((await markedParagraph(page))?.match(/\d+/)?.[0])).toBeLessThan(10);
  await page.mouse.wheel(0, -5000);
  await expect.poll(() => markedParagraph(page)).toBe('Short 1');
});
