import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';

import { renderWithLocalization } from '../../shared/localization/testLocalization';

import { WorkspaceRightSidebarAssistantMessageRow } from './WorkspaceRightSidebarAssistantMessageRow';

beforeEach(() => {
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText: vi.fn().mockResolvedValue(undefined) }
  });
});

it('keeps user prompts in a bubble and renders assistant Markdown as unframed content', () => {
  const onEditMessage = vi.fn();
  const { container, rerender } = renderWithLocalization(
    <WorkspaceRightSidebarAssistantMessageRow
      message={{ id: 'user-1', role: 'user', text: 'User prompt' }}
      onEditMessage={onEditMessage}
      pendingLabel="Thinking"
    />
  );

  const userRow = container.querySelector('[data-message-role="user"]');
  expect(userRow?.querySelector('p')).toHaveClass('rounded-lg');
  fireEvent.click(screen.getByRole('button', { name: 'Edit and resend' }));
  expect(onEditMessage).toHaveBeenCalledWith({ id: 'user-1', role: 'user', text: 'User prompt' });

  rerender(
    <WorkspaceRightSidebarAssistantMessageRow
      message={{
        id: 'assistant-1',
        role: 'assistant',
        text: '## Result\n\nFirst paragraph.\n\n- One\n- **Two**\n\n`inline`\n\n```ts\nconst value = 1;\n```'
      }}
      pendingLabel="Thinking"
    />
  );

  const assistantRow = container.querySelector('[data-message-role="assistant"]');
  expect(assistantRow).not.toHaveClass('rounded-lg');
  expect(screen.getByRole('heading', { name: 'Result' })).toBeInTheDocument();
  expect(screen.getByRole('list')).toBeInTheDocument();
  expect(screen.getByText('Two')).toHaveProperty('tagName', 'STRONG');
  expect(screen.getByText('inline')).toHaveProperty('tagName', 'CODE');
  expect(screen.getByText('const value = 1;')).toHaveProperty('tagName', 'CODE');
});

it('copies assistant messages and confirms the action', async () => {
  renderWithLocalization(
    <WorkspaceRightSidebarAssistantMessageRow
      message={{ id: 'assistant-copy', role: 'assistant', text: 'Copy this answer' }}
      pendingLabel="Thinking"
    />
  );

  fireEvent.click(screen.getByRole('button', { name: 'Copy message' }));

  await waitFor(() => expect(navigator.clipboard.writeText).toHaveBeenCalledWith('Copy this answer'));
  expect(screen.getByRole('button', { name: 'Copied' })).toBeInTheDocument();
});

it('renders GFM tables, task lists, and strikethrough without exposing source markers', () => {
  const { container } = renderWithLocalization(
    <WorkspaceRightSidebarAssistantMessageRow
      message={{
        id: 'assistant-gfm',
        role: 'assistant',
        text: '| State | Copy |\n| --- | --- |\n| Off | Follow current material |\n\n- [x] Ready\n\n~~Removed~~'
      }}
      pendingLabel="Thinking"
    />
  );

  expect(screen.getByRole('table')).toHaveTextContent('Follow current material');
  expect(screen.getAllByRole('row')).toHaveLength(2);
  expect(container.querySelector('input[type="checkbox"]')).toBeChecked();
  expect(screen.getByText('Removed')).toHaveProperty('tagName', 'S');
  expect(screen.queryByText('| --- | --- |')).not.toBeInTheDocument();
});

it('shows a live animated thinking state before response text arrives', () => {
  const { container } = renderWithLocalization(
    <WorkspaceRightSidebarAssistantMessageRow
      message={{
        activity: 'thinking',
        id: 'assistant-pending',
        role: 'assistant',
        state: 'pending',
        text: ''
      }}
      pendingLabel="Thinking"
    />
  );

  expect(screen.getByRole('status')).toHaveTextContent('Thinking');
  expect(container.querySelector('.animate-spin')).not.toBeInTheDocument();
  expect(container.querySelectorAll('.motion-safe\\:animate-pulse')).toHaveLength(3);
});

it('shows streamed text and an interruption note together after a partial failure', () => {
  renderWithLocalization(
    <WorkspaceRightSidebarAssistantMessageRow
      message={{
        failureText: 'Foliole Aide could not reply.',
        id: 'assistant-partial',
        role: 'assistant',
        state: 'failed',
        text: 'A useful partial reply'
      }}
      pendingLabel="Thinking"
    />
  );

  expect(screen.getByText('A useful partial reply')).toBeInTheDocument();
  expect(screen.getByText('Foliole Aide could not reply.')).toHaveClass('text-danger');
});

it('folds process messages away from a finished reply and copies only the reply', async () => {
  const { container } = renderWithLocalization(
    <WorkspaceRightSidebarAssistantMessageRow
      message={{
        id: 'assistant-process', progress: ['I will draft an outline.', 'Reading notes.'],
        role: 'assistant', state: 'ready', text: '### Done this week'
      }}
      pendingLabel="Thinking"
    />
  );

  const process = screen.getByTestId('assistant-process');
  expect(process).not.toHaveAttribute('open');
  expect(screen.getByText('Progress (2)')).toBeInTheDocument();
  expect(process).toHaveTextContent('I will draft an outline.');
  expect(screen.getByRole('heading', { name: 'Done this week' })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Copy message' }));
  await waitFor(() => expect(navigator.clipboard.writeText).toHaveBeenCalledWith('### Done this week'));
  expect(container.querySelectorAll('[data-message-role="assistant"]')).toHaveLength(1);
});

it('shows every process message with the thinking state while no reply has arrived', () => {
  renderWithLocalization(
    <WorkspaceRightSidebarAssistantMessageRow
      message={{ id: 'assistant-working', progress: ['Looking.', 'Reading.'], role: 'assistant', state: 'pending', text: '' }}
      pendingLabel="Thinking"
    />
  );

  expect(screen.getByText('Looking.')).toBeVisible();
  expect(screen.getByText('Reading.')).toBeVisible();
  expect(screen.getByRole('status')).toHaveTextContent('Thinking');
  expect(screen.queryByRole('button', { name: 'Copy message' })).not.toBeInTheDocument();
});

it('names the skills a reply followed below it, and nothing when it followed none', () => {
  const { rerender } = renderWithLocalization(
    <WorkspaceRightSidebarAssistantMessageRow
      message={{ id: 'assistant-skills', role: 'assistant', skillsUsed: ['weekly-report', 'meeting-notes'], state: 'ready', text: 'Done.' }}
      pendingLabel="Thinking"
    />
  );
  expect(screen.getByText('Skills used: weekly-report、meeting-notes')).toBeVisible();

  rerender(
    <WorkspaceRightSidebarAssistantMessageRow
      message={{ id: 'assistant-plain', role: 'assistant', state: 'ready', text: 'Done.' }}
      pendingLabel="Thinking"
    />
  );
  expect(screen.queryByText(/Skills used/u)).not.toBeInTheDocument();
});
