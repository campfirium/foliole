import { createHash } from 'node:crypto';

import { readLabelRefs } from './help-source.mjs';

const QUESTIONS_HEADING = /^\*\*Questions\*\*$/mu;
const QUESTION = /^- \*\*(.+?)\*\* (.+)$/u;

export function sourceHash(value) {
  return createHash('sha256').update(JSON.stringify(value)).digest('hex').slice(0, 12);
}

/** The website lists each feature by its opening explanation and questions, not the how-to bullets. */
export function toSiteEntry(entry) {
  const [body, questions = ''] = entry.text.split(QUESTIONS_HEADING);
  const blocks = body.split(/\n{2,}/u).map((block) => block.trim()).filter(Boolean);
  const summary = blocks.filter((block) => !block.startsWith('- ')).join('\n\n');
  if (!summary) throw new Error(`${entry.id}: an opening explanation is required`);
  const faq = questions.split('\n').filter((line) => line.trim()).map((line) => {
    const match = line.match(QUESTION);
    if (!match) throw new Error(`${entry.id}: write each question as "- **Question?** Answer."`);
    return { q: match[1], a: match[2] };
  });
  const copy = { title: entry.title, keywords: entry.keywords, summary, faq };
  return {
    id: entry.id,
    platforms: entry.platforms,
    ...(entry.status === 'preview' ? { preview: true } : {}),
    ...copy,
    hash: sourceHash(copy)
  };
}

export function renderSiteFeatures(entries, resolveLabels) {
  const groups = new Map();
  for (const entry of entries.filter((item) => item.status !== 'unreleased')) {
    const id = entry.id.split('.')[0];
    if (!groups.has(id)) groups.set(id, { id, title: entry.group.replace(/^\d+\.\s*/u, ''), entries: [] });
    groups.get(id).entries.push(toSiteEntry(entry));
  }
  const list = [...groups.values()].map((group) => ({ ...group, hash: sourceHash(group.title) }));
  const shown = list.flatMap((group) => group.entries)
    .flatMap((entry) => [entry.summary, ...entry.faq.flatMap(({ q, a }) => [q, a])]);
  const refs = [...new Set(shown.flatMap(readLabelRefs))].sort();
  return { version: 1, groups: list, labels: resolveLabels(refs) };
}
