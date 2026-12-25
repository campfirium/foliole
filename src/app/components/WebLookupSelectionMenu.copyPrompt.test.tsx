import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';

import { openExternalUrl } from '../../shared/platform/runtimeExternalNavigation';

import { WebLookupSelectionMenu } from './WebLookupSelectionMenu';

vi.mock('../../shared/platform/runtimeExternalNavigation', () => ({ openExternalUrl: vi.fn() }));

const writeText = vi.fn().mockResolvedValue(undefined);

beforeEach(() => {
  window.localStorage.clear();
  vi.clearAllMocks();
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
});

async function askAboutOverlongTopic() {
  const onClose = vi.fn();
  const view = render(<WebLookupSelectionMenu documentText={'x'.repeat(6000)} left={16} onClose={onClose}
    selectionPayload={null} titleText="Walden" top={24} />);
  fireEvent.click(screen.getByRole('menuitem', { name: 'Chat with ChatGPT' }));
  await act(async () => {});
  return { ...view, onClose };
}

function tickBox() {
  fireEvent.click(screen.getByRole('checkbox', { name: 'Don\u2019t show this again' }));
}

it('stops asking once the user continues with the box ticked, but not when they cancel', async () => {
  const cancelled = await askAboutOverlongTopic();
  tickBox();
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
  expect(openExternalUrl).not.toHaveBeenCalled();
  cancelled.unmount();

  const accepted = await askAboutOverlongTopic();
  tickBox();
  fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
  accepted.unmount();

  const silent = await askAboutOverlongTopic();
  expect(screen.queryByRole('button', { name: 'Continue' })).toBeNull();
  expect(silent.onClose).toHaveBeenCalled();
  expect(openExternalUrl).toHaveBeenCalledTimes(2);
  expect(writeText).toHaveBeenCalledTimes(3);
});
