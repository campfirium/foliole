import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';

import { APP_SETTINGS_STORAGE_KEYS } from '../../shared/config/appSettings';
import { renderWithLocalization } from '../../shared/localization/testLocalization';

import { WorkspaceRightSidebarAssistantPanel } from './WorkspaceRightSidebarAssistantPanel';
import {
  createAssistantPanelNode as createNode,
  createReadyAssistantStatus
} from './WorkspaceRightSidebarAssistantPanel.testUtils';

const assistantRuntime = vi.hoisted(() => ({
  listAssistantThreadIndex: vi.fn(),
  listAssistantThreadMessages: vi.fn(),
  loadAssistantStatus: vi.fn(),
  removeAssistantThreadFromHistory: vi.fn(),
  sendAssistantMessage: vi.fn(),
  subscribeAssistantTurnEvents: vi.fn()
}));

vi.mock('../../shared/platform/assistantRuntime', () => assistantRuntime);

beforeEach(() => {
  vi.clearAllMocks();
  window.localStorage.clear();
  window.localStorage.setItem(APP_SETTINGS_STORAGE_KEYS.folioleAideEnabled, 'true');
  assistantRuntime.loadAssistantStatus.mockResolvedValue(createReadyAssistantStatus());
  assistantRuntime.listAssistantThreadIndex.mockResolvedValue([]);
  assistantRuntime.listAssistantThreadMessages.mockResolvedValue([]);
});

it('sends the next message in the same conversation after the first reply times out partway', async () => {
  let emit: (event: Record<string, unknown>) => void = () => undefined;
  assistantRuntime.subscribeAssistantTurnEvents.mockImplementation((handler) => {
    emit = handler;
    return () => undefined;
  });
  assistantRuntime.sendAssistantMessage
    .mockImplementationOnce(async (args) => {
      const base = { clientTurnId: args.clientTurnId, provider: 'codex-app-server' };
      emit({ ...base, kind: 'started', providerThreadId: 'thread-partial' });
      emit({ ...base, kind: 'delta', text: 'A useful partial reply' });
      emit({ ...base, failure: { category: 'timeout' }, kind: 'failed', text: 'A useful partial reply' });
      return { failure: { category: 'timeout' }, provider: 'codex-app-server', state: 'failed' };
    })
    .mockImplementationOnce(() => new Promise(() => undefined));

  renderPanel();
  await sendPrompt('First prompt');
  expect(await screen.findByText('A useful partial reply')).toBeInTheDocument();

  await sendPrompt('Continue please');

  await waitFor(() => expect(assistantRuntime.sendAssistantMessage).toHaveBeenCalledTimes(2));
  expect(assistantRuntime.sendAssistantMessage.mock.calls[1]?.[0]).toMatchObject({
    message: 'Continue please',
    providerThreadId: 'thread-partial'
  });
  expect(readComposer()).toHaveValue('');
});

it('sends again after a new conversation times out before the provider names it', async () => {
  assistantRuntime.subscribeAssistantTurnEvents.mockReturnValue(() => undefined);
  assistantRuntime.sendAssistantMessage
    .mockResolvedValueOnce({ failure: { category: 'timeout' }, provider: 'codex-app-server', state: 'failed' })
    .mockImplementationOnce(() => new Promise(() => undefined));

  renderPanel();
  await sendPrompt('Retry me');
  expect(await screen.findByText('Foliole Aide could not reply. Check the message and send again.')).toBeInTheDocument();
  expect(readComposer()).toHaveValue('Retry me');

  await clickSend();

  await waitFor(() => expect(assistantRuntime.sendAssistantMessage).toHaveBeenCalledTimes(2));
});

function readComposer() {
  return screen.getByLabelText('Foliole Aide message');
}

async function sendPrompt(value: string) {
  await screen.findByLabelText('Foliole Aide message');
  fireEvent.change(readComposer(), { target: { value } });
  await clickSend();
}

async function clickSend() {
  await waitFor(() => expect(screen.getByRole('button', { name: 'Send' })).toBeEnabled());
  fireEvent.click(screen.getByRole('button', { name: 'Send' }));
}

function renderPanel() {
  renderWithLocalization(
    <WorkspaceRightSidebarAssistantPanel
      activeNodeId="node-1"
      nodesById={{ 'node-1': createNode({ id: 'node-1' }) }}
      onSelectNode={vi.fn()}
    />
  );
}
