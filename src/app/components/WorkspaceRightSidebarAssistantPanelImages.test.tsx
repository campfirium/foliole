import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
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

type TurnEvent = { clientTurnId: string; kind: string; provider: string };
let emitTurnEvent: (event: TurnEvent) => void = () => undefined;

beforeEach(() => {
  vi.clearAllMocks();
  window.localStorage.clear();
  window.localStorage.setItem(APP_SETTINGS_STORAGE_KEYS.folioleAideEnabled, 'true');
  assistantRuntime.loadAssistantStatus.mockResolvedValue(createReadyAssistantStatus());
  assistantRuntime.listAssistantThreadIndex.mockResolvedValue([]);
  assistantRuntime.listAssistantThreadMessages.mockResolvedValue([]);
  assistantRuntime.subscribeAssistantTurnEvents.mockImplementation((handler) => {
    emitTurnEvent = handler;
    return () => undefined;
  });
});

it('moves sent images out of the composer while the reply is pending', async () => {
  assistantRuntime.sendAssistantMessage.mockReturnValueOnce(new Promise(() => undefined));
  await sendWithImage();

  expect(composer().queryByRole('img')).not.toBeInTheDocument();
  expect(screen.getByRole('img', { name: 'sent.png' })).toBeInTheDocument();
  expect(assistantRuntime.sendAssistantMessage.mock.calls[0]?.[0].images).toHaveLength(1);
});

it('keeps images added for the next message when the reply arrives', async () => {
  let resolveReply: (value: unknown) => void = () => undefined;
  assistantRuntime.sendAssistantMessage.mockReturnValueOnce(
    new Promise((resolve) => { resolveReply = resolve; })
  );
  await sendWithImage();
  await attachImage('next.png');
  await act(async () => resolveReply({
    message: { text: 'Done', threadId: 'thread-1', turnId: 'turn-1' },
    provider: 'codex-app-server',
    state: 'ready'
  }));

  expect(await screen.findByText('Done')).toBeInTheDocument();
  expect(composer().getByRole('img', { name: 'next.png' })).toBeInTheDocument();
  expect(composer().queryByRole('img', { name: 'sent.png' })).not.toBeInTheDocument();
});

it.each(['send rejection', 'failed turn event'])('restores the text and images after a %s', async (failure) => {
  let rejectSend: (error: Error) => void = () => undefined;
  assistantRuntime.sendAssistantMessage.mockReturnValueOnce(
    new Promise((_resolve, reject) => { rejectSend = reject; })
  );
  await sendWithImage();
  await attachImage('next.png');
  const { clientTurnId } = assistantRuntime.sendAssistantMessage.mock.calls[0]?.[0] ?? {};
  await act(async () => {
    if (failure === 'send rejection') rejectSend(new Error('send failed'));
    else emitTurnEvent({ clientTurnId, kind: 'failed', provider: 'codex-app-server' });
  });

  await waitFor(() => expect(screen.getByLabelText('Foliole Aide message')).toHaveValue('Look at this'));
  expect(composer().getByRole('img', { name: 'sent.png' })).toBeInTheDocument();
  expect(composer().getByRole('img', { name: 'next.png' })).toBeInTheDocument();
});

async function sendWithImage() {
  renderWithLocalization(
    <WorkspaceRightSidebarAssistantPanel
      activeNodeId="node-1"
      nodesById={{ 'node-1': createNode({ id: 'node-1' }) }}
      onSelectNode={vi.fn()}
    />
  );
  const input = await screen.findByLabelText('Foliole Aide message');
  await attachImage('sent.png');
  fireEvent.change(input, { target: { value: 'Look at this' } });
  fireEvent.click(screen.getByRole('button', { name: 'Send' }));
  await waitFor(() => expect(assistantRuntime.sendAssistantMessage).toHaveBeenCalledTimes(1));
}

async function attachImage(name: string) {
  fireEvent.paste(screen.getByLabelText('Foliole Aide message'), {
    clipboardData: { files: [new File([name], name, { type: 'image/png' })] }
  });
  await composer().findByRole('img', { name });
}

function composer() {
  const form = screen.getByLabelText('Foliole Aide message').closest('form');
  if (!form) throw new Error('Expected the Aide composer form.');
  return within(form);
}
