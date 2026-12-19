import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import type { WebPageRuleOverview, WebPageRuleSaveArgs, WebPageRuleSaveResult } from '../../../lib/platform/nativeWebPageRuleContract';
import { renderWithLocalization } from '../../shared/localization/testLocalization';
import { registerAppConfirmationHandler } from '../../shared/ui/appConfirmation';

const host = vi.hoisted(() => ({ available: true, deleteRule: vi.fn(), load: vi.fn(), saveRule: vi.fn() }));
vi.mock('../../shared/platform/desktop/webPageRuleRepository', () => ({
  getWebPageRuleRepository: () => (host.available ? host : null)
}));
const openFeedManagement = vi.hoisted(() => vi.fn());
vi.mock('./feed/feedViewStore', () => ({ openFeedManagement }));

import { WebPageRulesSection } from './WebPageRulesSection';

let overview: WebPageRuleOverview;
let unregister = () => {};
const confirm = vi.fn<(options: { title: string }) => Promise<boolean>>();
const onCloseSettings = vi.fn();

beforeEach(() => {
  vi.clearAllMocks();
  host.available = true;
  overview = {
    lists: [{ pageUrl: 'https://www.lab.example/news', subscriptionId: 'sub-1', title: 'Lab news' }],
    rules: [{ content: '.entry', remove: '.share', scope: 'blog.example/a' }]
  };
  host.load.mockImplementation(async () => structuredClone(overview));
  host.saveRule.mockImplementation(async ({ draft, editing }: WebPageRuleSaveArgs): Promise<WebPageRuleSaveResult> => {
    const rule = { content: draft.content, scope: draft.scope };
    overview.rules = [...overview.rules.filter((saved) => saved.scope !== editing), rule];
    return { rule, status: 'saved' };
  });
  host.deleteRule.mockImplementation(async (scope: string) => {
    overview.rules = overview.rules.filter((rule) => rule.scope !== scope);
    return true;
  });
  unregister = registerAppConfirmationHandler(confirm);
});
afterEach(() => unregister());

const render = () => renderWithLocalization(<WebPageRulesSection onCloseSettings={onCloseSettings} />);
const row = (name: RegExp) => screen.findByRole('row', { name });
const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

async function choose(item: string) {
  const trigger = within(await row(/blog\.example\/a/)).getByRole('button', { name: 'Actions for blog.example/a' });
  fireEvent.pointerDown(trigger, { button: 0, ctrlKey: false });
  fireEvent.click(await screen.findByRole('menuitem', { name: item }));
}

it('adds a rule, which then shows in the list', async () => {
  render();
  fireEvent.click(await screen.findByRole('button', { name: 'Add rule' }));
  const save = screen.getByRole('button', { name: 'Save' });
  type('Website or path', 'new.example');
  expect(save).toBeDisabled();
  type('Body', 'main');
  fireEvent.click(save);
  expect(await row(/new\.example/)).toBeInTheDocument();
  expect(screen.queryByTestId('web-page-rule-dialog')).toBeNull();
  expect(host.saveRule).toHaveBeenCalledWith({ draft: { content: 'main', remove: '', scope: 'new.example', title: '' }, editing: null });
});

it('keeps the dialog and what was typed when a rule is refused, with the reason at its field', async () => {
  host.saveRule.mockResolvedValueOnce({ field: 'content', status: 'invalid' }).mockResolvedValueOnce({ status: 'scope_taken' });
  render();
  await choose('Edit…');
  expect(screen.getByLabelText('Leave out')).toHaveValue('.share');
  type('Body', 'div[');
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  await waitFor(() => expect(screen.getByLabelText('Body')).toHaveAccessibleDescription(/not a CSS selector/));
  expect(screen.getByLabelText('Body')).toHaveValue('div[');

  type('Body', 'main');
  expect(screen.queryByRole('alert')).toBeNull();
  type('Website or path', 'taken.example');
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  await waitFor(() => expect(screen.getByLabelText('Website or path')).toHaveAccessibleDescription(/already has a rule/));
  expect(host.saveRule).toHaveBeenLastCalledWith(expect.objectContaining({ editing: 'blog.example/a' }));
});

it('deletes a rule only once confirmed', async () => {
  confirm.mockResolvedValueOnce(false).mockResolvedValueOnce(true);
  render();
  await choose('Delete…');
  await waitFor(() => expect(confirm).toHaveBeenCalledWith(expect.objectContaining({ title: 'Delete the rule for blog.example/a?' })));
  expect(host.deleteRule).not.toHaveBeenCalled();
  await choose('Delete…');
  await waitFor(() => expect(screen.queryByText('blog.example/a')).toBeNull());
});

it('sends a post list rule to its subscription, where it is changed', async () => {
  render();
  const list = await row(/lab\.example\/news/);
  expect(list).toHaveTextContent('Post list of “Lab news”');
  fireEvent.click(within(list).getByRole('button', { name: 'Open subscription' }));
  expect(openFeedManagement).toHaveBeenCalledWith('sub-1');
  expect(onCloseSettings).toHaveBeenCalled();
});

it('shows a rule an agent saved meanwhile on return to the window', async () => {
  render();
  await row(/blog\.example\/a/);
  overview.rules.push({ content: 'main', scope: 'agent.example' });
  fireEvent.focus(window);
  expect(await row(/agent\.example/)).toBeInTheDocument();
});

it('appears only with its rules, so a jump to it lands on the whole list', async () => {
  let finish = () => {};
  host.load.mockImplementationOnce(() => new Promise((resolve) => { finish = () => resolve(overview); }));
  render();
  expect(document.querySelector('[data-settings-search-row-id="import-web-page-rules"]')).toBeNull();
  finish();
  await row(/blog\.example\/a/);
  expect(document.querySelector('[data-settings-search-row-id="import-web-page-rules"]')).not.toBeNull();
});

it('is absent without a desktop library', () => {
  host.available = false;
  render();
  expect(screen.queryByText('Web page rules')).toBeNull();
});
