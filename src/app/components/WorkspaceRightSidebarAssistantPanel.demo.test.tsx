import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { APP_LOCALES } from '../../../lib/core/localization/appLocaleRegistry';
import { LocalizationProvider } from '../../shared/localization/LocalizationProvider';

import { DemoAidePanel } from './DemoAidePanel';
import { loadDemoAideConversations } from './demoAideSamples';

describe('Demo Aide samples', () => {
  it('has four complete sample conversations in every app locale', async () => {
    const english = await loadDemoAideConversations('en');
    for (const locale of APP_LOCALES) {
      const conversations = await loadDemoAideConversations(locale);
      expect(conversations.map((item) => item.messages.length), locale).toEqual([4, 4, 4, 4]);
      if (locale !== 'en') expect(conversations[0]!.title, locale).not.toBe(english[0]!.title);
    }
  });

  it('opens on a conversation, browses history, and answers a new message with the desktop-only sample', async () => {
    const samples = await loadDemoAideConversations('en');
    render(
      <LocalizationProvider initialLanguagePreference="en">
        <DemoAidePanel activeNodeId={null} nodesById={{}} onSelectNode={vi.fn()} />
      </LocalizationProvider>
    );
    expect(await screen.findByText('Can I use it directly in this online demo?')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'History' }));
    fireEvent.click(screen.getByRole('button', { name: new RegExp(samples[3]!.title.slice(0, 20)) }));
    expect(screen.getByText('What if I want to use other models?')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'New' }));
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Summarize this' } });
    fireEvent.submit(screen.getByRole('textbox').closest('form')!);
    expect(screen.getAllByText('Summarize this').length).toBeGreaterThan(0);
    expect(screen.getByText(/The online demo only shows sample conversations/)).toBeTruthy();
  });
});
