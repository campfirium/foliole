import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';

import { useLocalization } from '../../shared/localization/LocalizationProvider';

import {
  demoAideUnavailableReply,
  loadDemoAideConversations,
  toDemoAideMessages,
  type DemoAideConversation
} from './demoAideSamples';

export interface DemoAideThread {
  id: string;
  title: string;
  messages: DemoAideConversation['messages'];
}

type View = { type: 'history' } | { type: 'chat'; threadId: string | null };

/** Sample conversations only: everything lives in this component and nothing is stored or sent. */
export function useDemoAideThreads() {
  const { locale } = useLocalization();
  const [threads, setThreads] = useState<DemoAideThread[]>([]);
  const [reply, setReply] = useState('');
  const [view, setView] = useState<View>({ type: 'history' });
  const [messageText, setMessageText] = useState('');
  const [sentCount, setSentCount] = useState(0);

  useEffect(() => {
    let current = true;
    void loadDemoAideConversations(locale).then((conversations) => {
      if (!current) return;
      const next = conversations.map((conversation, index) => ({ ...conversation, id: `sample-${index}` }));
      setThreads(next);
      setReply(demoAideUnavailableReply(conversations));
      setView({ type: 'chat', threadId: next[0]?.id ?? null });
    });
    return () => { current = false; };
  }, [locale]);

  const selected = view.type === 'chat' ? threads.find((thread) => thread.id === view.threadId) : undefined;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const text = messageText.trim();
    if (!text || !reply) return;
    const id = selected?.id ?? `visitor-${threads.length}-${Date.now()}`;
    const exchange: DemoAideConversation['messages'] = [{ role: 'user', text }, { role: 'assistant', text: reply }];
    setThreads((current) => selected
      ? current.map((thread) => thread.id === id ? { ...thread, messages: [...thread.messages, ...exchange] } : thread)
      : [{ id, title: text, messages: exchange }, ...current]);
    setMessageText('');
    setSentCount((count) => count + 1);
    setView({ type: 'chat', threadId: id });
  };

  return {
    chatOpen: view.type === 'chat',
    messages: selected ? toDemoAideMessages(selected.id, selected.messages) : [],
    messageText,
    openHistory: () => setView({ type: 'history' }),
    openThread: (threadId: string | null) => setView({ type: 'chat', threadId }),
    removeThread: (threadId: string) => setThreads((current) => current.filter((thread) => thread.id !== threadId)),
    setMessageText,
    sentCount,
    submit,
    threadKey: view.type === 'chat' ? view.threadId ?? 'new' : 'history',
    title: selected?.title ?? null,
    threads
  };
}
