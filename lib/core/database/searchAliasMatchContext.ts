import { findSearchAliasSpans, prepareSearchAliasText } from './searchAliasEvidence.js';

// A plan owns its temporary text evidence. Nothing survives the query plan.
const contexts = new WeakMap<object, Map<string, ReturnType<typeof prepareSearchAliasText>>>();
// One candidate is checked and then described through a handful of fields (title, path, body), so only the
// most recent texts are kept; holding every candidate's text would grow with the number of hits.
const RECENT_TEXTS_PER_PLAN = 8;

function preparedText(owner: object, text: string) {
  let context = contexts.get(owner);
  if (!context) {
    context = new Map();
    contexts.set(owner, context);
  }
  let prepared = context.get(text);
  if (prepared) {
    context.delete(text);
  } else {
    prepared = prepareSearchAliasText(text);
    if (context.size >= RECENT_TEXTS_PER_PLAN) context.delete(context.keys().next().value!);
  }
  context.set(text, prepared);
  return prepared;
}

export function matchesSearchAliasTerm(owner: object, text: string, spelling: string) {
  return preparedText(owner, text)(spelling).length > 0;
}

export function locateSearchAliasSpans(owner: object | undefined, text: string, spellings: string[]) {
  if (spellings.length === 0) return [];
  return findSearchAliasSpans(text, spellings, owner ? preparedText(owner, text) : undefined);
}
