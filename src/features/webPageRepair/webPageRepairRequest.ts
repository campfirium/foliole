import { create } from 'zustand';

import { webListFragment, webListRuleOf } from '../../../lib/core/feed/webListRule';

/** `article`: the page's text was read wrongly. `list`: the posts a subscription picks from the page were. */
export interface WebPageRepairTarget {
  kind: 'article' | 'list';
  url: string;
}

/**
 * The page waiting to be put in Aide's input. It is kept until Aide can take it: the panel may not be open
 * yet, may still be checking its model, or may have none, and then offers a text for another agent.
 */
export const useWebPageRepairRequest = create<{ pending: WebPageRepairTarget | null }>(() => ({ pending: null }));

export function requestWebPageRepair(target: WebPageRepairTarget) {
  useWebPageRepairRequest.setState({ pending: { ...target } });
}

export function clearWebPageRepairRequest() {
  useWebPageRepairRequest.setState({ pending: null });
}

function webUrl(value: string | null | undefined) {
  try {
    const url = new URL(value ?? '');
    return ['http:', 'https:'].includes(url.protocol) ? url.toString() : null;
  } catch {
    return null;
  }
}

export function articleRepairTarget(url: string | null | undefined): WebPageRepairTarget | null {
  const page = webUrl(url);
  return page ? { kind: 'article', url: page } : null;
}

/** The page a subscription follows; null for an ordinary feed, whose posts are not picked from a page. */
export function subscriptionRepairTarget(feedUrl: string): WebPageRepairTarget | null {
  if (!webListRuleOf(feedUrl)) return null;
  const page = webUrl(feedUrl.slice(0, feedUrl.length - webListFragment(feedUrl).length));
  return page ? { kind: 'list', url: page } : null;
}

/** The page of an address typed to subscribe to, with or without its scheme; null when it is no web address. */
export function typedListRepairTarget(address: string): WebPageRepairTarget | null {
  const trimmed = address.trim();
  const page = /\s/.test(trimmed) ? null : webUrl(/^[a-z][a-z\d+.-]*:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`);
  return page && new URL(page).hostname.includes('.') ? { kind: 'list', url: page } : null;
}

interface TopicSourceDetails {
  importSource?: { sourceKind: string; sourceLocator: string } | null;
  sourceNodeId: string;
}

/** The page a Topic was imported from; null for any other source and for excerpts, which report their parent's. */
export function topicRepairTarget(nodeId: string, details: TopicSourceDetails | null | undefined) {
  const source = details?.sourceNodeId === nodeId ? details.importSource : null;
  return source?.sourceKind.toLowerCase() === 'html' ? articleRepairTarget(source.sourceLocator) : null;
}
