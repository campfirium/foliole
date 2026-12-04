import fs from 'node:fs/promises';
import path from 'node:path';

import { runAgentCli } from '../../scripts/agent-control/foliole-agent.mjs';

import { expect, test } from './harness/fixtures';
import { expectWorkspaceShell } from './harness/settings';

type DesktopWindow = Parameters<typeof expectWorkspaceShell>[0];

async function runCli(command: string[]) {
  const result = await runAgentCli(command);
  expect(result.status).toBe(0);
  return result.output as Record<string, unknown>;
}

async function readMaterial(descriptor: string, id: string) {
  return (await runCli(['materials/read', '--descriptor', descriptor, '--id', id])).material as Record<string, unknown>;
}

async function rewriteWithCli(descriptor: string, id: string, content: string) {
  const material = await readMaterial(descriptor, id);
  await runCli(['materials/update', '--descriptor', descriptor, '--id', id,
    '--expected-updated-at', String(material.updated_at), `--content=${content}`]);
}

const editorContent = (window: DesktopWindow) =>
  window.evaluate(() => globalThis.window?.__folioleDebug?.getEditorContent?.('prompt-editor') ?? null);

async function appendInEditor(window: DesktopWindow, text: string) {
  await window.locator('.prompt-editor-host .cm-content').click();
  const end = String(await editorContent(window)).length;
  await expect.poll(() => window.evaluate((offset) =>
    globalThis.window?.__folioleDebug?.setEditorSelection?.('prompt-editor', offset, offset) ?? false, end)).toBe(true);
  await window.keyboard.insertText(text);
  await window.evaluate(() => globalThis.window?.__folioleFlushPendingEditorDraftBeforeClose?.());
}

test('editor changes keep saving after Agent Control rewrites the open topic', async ({ desktopApp, desktopWindow }) => {
  await expectWorkspaceShell(desktopWindow);
  const userData = await desktopApp.evaluate(({ app }) => app.getPath('userData'));
  const descriptor = path.join(userData, 'cache', 'agent-control-session.json');
  await expect.poll(() => fs.access(descriptor).then(() => true, () => false), { timeout: 5000 }).toBe(true);

  await desktopWindow.waitForFunction(() => Boolean(globalThis.window?.__folioleWorkspaceDebug?.isHydrated?.()));
  await desktopWindow.getByRole('button', { name: /^(Create topic|创建主题)$/ }).click();
  await expect.poll(() => editorContent(desktopWindow)).toBe('');
  const id = await desktopWindow.evaluate(() => globalThis.window?.__folioleWorkspaceDebug?.getActiveNodeId?.() ?? null);
  await appendInEditor(desktopWindow, '# Handoff\n\nOriginal body');
  const stored = async () => String((await readMaterial(descriptor, id!)).content);
  await expect.poll(stored).toBe('# Handoff\n\nOriginal body');

  await rewriteWithCli(descriptor, id!, '# Handoff\n\nAgent first');
  await expect.poll(() => editorContent(desktopWindow), { timeout: 10_000 }).toBe('# Handoff\n\nAgent first');
  await appendInEditor(desktopWindow, ' typed');
  await expect.poll(stored).toBe('# Handoff\n\nAgent first typed');

  await rewriteWithCli(descriptor, id!, '# Handoff\n\nAgent second');
  await expect.poll(() => editorContent(desktopWindow), { timeout: 10_000 }).toBe('# Handoff\n\nAgent second');

  await desktopWindow.reload();
  await expectWorkspaceShell(desktopWindow);
  await expect.poll(() => editorContent(desktopWindow), { timeout: 10_000 }).toBe('# Handoff\n\nAgent second');
  await appendInEditor(desktopWindow, ' after reload');
  await expect.poll(stored).toBe('# Handoff\n\nAgent second after reload');
});
