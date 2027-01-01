import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';

import { clearWebPageRepairRequest, requestWebPageRepair, useWebPageRepairRequest } from '../../features/webPageRepair/webPageRepairRequest';
import { APP_SETTINGS_STORAGE_KEYS } from '../../shared/config/appSettings';
import { renderWithLocalization } from '../../shared/localization/testLocalization';

import { WorkspaceRightSidebarAssistantPanel } from './WorkspaceRightSidebarAssistantPanel';
import { createAssistantPanelNode, createAssistantPanelThread, createReadyAssistantStatus } from './WorkspaceRightSidebarAssistantPanel.testUtils';

const assistantRuntime = vi.hoisted(() => ({
  listAssistantThreadIndex: vi.fn(),
  listAssistantThreadMessages: vi.fn(),
  loadAssistantStatus: vi.fn(),
  removeAssistantThreadFromHistory: vi.fn(),
  sendAssistantMessage: vi.fn(),
  subscribeAssistantTurnEvents: vi.fn()
}));
vi.mock('../../shared/platform/assistantRuntime', () => assistantRuntime);

const PAGE = { kind: 'article', url: 'https://example.com/a' } as const;
const PROMPT = 'https://example.com/a\nThis page wasn’t captured correctly: ';
const writeText = vi.fn();

beforeEach(() => {
  vi.clearAllMocks();
  clearWebPageRepairRequest();
  window.localStorage.clear();
  window.localStorage.setItem(APP_SETTINGS_STORAGE_KEYS.folioleAideEnabled, 'true');
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
  writeText.mockResolvedValue(undefined);
  assistantRuntime.loadAssistantStatus.mockResolvedValue(createReadyAssistantStatus());
  assistantRuntime.listAssistantThreadIndex.mockResolvedValue([]);
  assistantRuntime.listAssistantThreadMessages.mockResolvedValue([]);
  assistantRuntime.subscribeAssistantTurnEvents.mockReturnValue(() => undefined);
});

function renderPanel() {
  return renderWithLocalization(
    <WorkspaceRightSidebarAssistantPanel activeNodeId="node-1"
      nodesById={{ 'node-1': createAssistantPanelNode({ id: 'node-1' }) }} onSelectNode={vi.fn()} />
  );
}
const input = () => screen.findByLabelText<HTMLTextAreaElement>('Foliole Aide message');

it('fills the input with a page asked for before the panel opened, and sends nothing', async () => {
  requestWebPageRepair(PAGE);
  renderPanel();
  await waitFor(async () => expect((await input()).value).toBe(PROMPT));
  expect(useWebPageRepairRequest.getState().pending).toBeNull();
  expect(assistantRuntime.sendAssistantMessage).not.toHaveBeenCalled();
});

it('keeps unsent text and adds the page below it once', async () => {
  renderPanel();
  fireEvent.change(await input(), { target: { value: 'Half a question' } });
  act(() => requestWebPageRepair(PAGE));
  await waitFor(async () => expect((await input()).value).toBe(`Half a question\n\n${PROMPT}`));
  act(() => requestWebPageRepair(PAGE));
  await waitFor(() => expect(useWebPageRepairRequest.getState().pending).toBeNull());
  expect((await input()).value).toBe(`Half a question\n\n${PROMPT}`);
  expect(assistantRuntime.sendAssistantMessage).not.toHaveBeenCalled();
});

it('starts a new conversation instead of writing into the open one', async () => {
  assistantRuntime.listAssistantThreadIndex.mockResolvedValue([createAssistantPanelThread({ title: 'Earlier talk' })]);
  assistantRuntime.sendAssistantMessage.mockResolvedValue({ status: 'failed' });
  renderPanel();
  fireEvent.click(await screen.findByRole('button', { name: /earlier talk/i }));
  await waitFor(() => expect(assistantRuntime.listAssistantThreadMessages).toHaveBeenCalled());
  act(() => requestWebPageRepair(PAGE));
  await waitFor(async () => expect((await input()).value).toBe(PROMPT));
  fireEvent.keyDown(await input(), { key: 'Enter' });
  await waitFor(() => expect(assistantRuntime.sendAssistantMessage).toHaveBeenCalled());
  expect(JSON.stringify(assistantRuntime.sendAssistantMessage.mock.calls[0])).not.toContain('"thread-1"');
});

it('offers the request for another agent without a model, and copies only on the click', async () => {
  assistantRuntime.loadAssistantStatus.mockResolvedValue({
    capabilities: [], failure: { category: 'not_configured' }, provider: 'codex-app-server', state: 'unavailable'
  });
  renderPanel();
  await screen.findByRole('button', { name: 'Settings' });
  expect(screen.queryByRole('button', { name: 'Copy for another agent' })).not.toBeInTheDocument();
  act(() => requestWebPageRepair(PAGE));
  const copy = await screen.findByRole('button', { name: 'Copy for another agent' });
  expect(writeText).not.toHaveBeenCalled();
  fireEvent.click(copy);
  await waitFor(() => expect(writeText).toHaveBeenCalledTimes(1));
  expect(writeText.mock.calls[0]![0]).toContain('foliole web-capture/inspect --url "https://example.com/a"');
  await waitFor(() => expect(screen.queryByRole('button', { name: 'Copy for another agent' })).not.toBeInTheDocument());
});

it('also offers the request for another agent when Aide could take it, and then leaves only what was typed', async () => {
  renderPanel();
  fireEvent.change(await input(), { target: { value: 'Half a question' } });
  expect(screen.queryByRole('button', { name: 'Copy for another agent' })).not.toBeInTheDocument();
  act(() => requestWebPageRepair(PAGE));
  fireEvent.click(await screen.findByRole('button', { name: 'Copy for another agent' }));
  await waitFor(async () => expect((await input()).value).toBe('Half a question'));
  expect(writeText.mock.calls[0]![0]).toContain('foliole web-capture/inspect --url "https://example.com/a"');
  expect(screen.queryByRole('button', { name: 'Copy for another agent' })).not.toBeInTheDocument();
  expect(assistantRuntime.sendAssistantMessage).not.toHaveBeenCalled();
});
