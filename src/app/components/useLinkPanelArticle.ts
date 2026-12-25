import { useCallback, useEffect, useRef, useState } from 'react';
import type { RefObject } from 'react';

import { readLinkPanelArticle } from '../../shared/platform/external/linkPanelArticle';

import type { LinkPanelWebviewTag } from './linkPanelWebview';

/** A page still without its article after this long is shown as it is. */
const ARTICLE_WAIT_MS = 4_000;
/** Time for a site that swaps its content in place to show the new page. */
const IN_PLACE_NAVIGATION_MS = 1_000;
/** A page read before it finished loading is replaced only when the finished one holds clearly more. */
const FULLER_ARTICLE_RATIO = 1.2;
const ERR_ABORTED = -3;

type LinkPanelView = 'article' | 'page' | 'waiting';

interface ArticleState {
  content: string | null;
  inLibrary: boolean;
  view: LinkPanelView;
}

function withoutHash(url: string) {
  return url.split('#', 1)[0];
}

/** Takes in what a read gave. Only a panel still waiting changes what it shows, so a page being read is never swapped away. */
function applyRead(state: ArticleState, content: string | null, read: { final: boolean; replace: boolean }): ArticleState {
  if (content === null) {
    if (read.replace) return { ...state, content: null, view: 'page' };
    return state.view === 'waiting' && read.final ? { ...state, view: 'page' } : state;
  }
  const keepsCurrent = !read.replace && state.content !== null && content.length < state.content.length * FULLER_ARTICLE_RATIO;
  return { ...state, content: keepsCurrent ? state.content : content, view: state.view === 'waiting' ? 'article' : state.view };
}

/** Follows the pages a panel loads and reads the article of each. */
function watchArticles(webview: LinkPanelWebviewTag, update: (change: (state: ArticleState) => ArticleState) => void, prefersPage: () => boolean) {
  let visit = 0;
  let address = '';
  let finished = false;
  let waitTimer = 0;
  let inPlaceTimer = 0;

  const read = async (options: { final: boolean; replace: boolean }) => {
    const current = visit;
    const result = await readLinkPanelArticle(webview.getWebContentsId()).catch(() => null);
    if (current !== visit) return;
    const final = options.final || result?.kind === 'page';
    if (result) update((state) => ({ ...state, inLibrary: result.inLibrary }));
    update((state) => applyRead(state, result?.kind === 'article' ? result.content : null, { ...options, final }));
  };
  const wait = () => {
    window.clearTimeout(waitTimer);
    waitTimer = window.setTimeout(() => update((state) => state.view === 'waiting' ? { ...state, view: 'page' } : state), ARTICLE_WAIT_MS);
  };
  const stop = () => {
    visit += 1;
    window.clearTimeout(waitTimer);
    window.clearTimeout(inPlaceTimer);
  };
  const handlers: Record<string, (event: Event) => void> = {
    'did-fail-load': (event) => {
      const { errorCode, isMainFrame } = event as Event & { errorCode?: number; isMainFrame?: boolean };
      if (isMainFrame !== false && errorCode !== ERR_ABORTED) update((state) => ({ ...state, view: 'page' }));
    },
    'did-navigate': (event) => {
      stop();
      finished = false;
      address = withoutHash((event as Event & { url?: string }).url ?? '') ?? '';
      update(() => ({ content: null, inLibrary: false, view: prefersPage() ? 'page' : 'waiting' }));
      wait();
    },
    'did-navigate-in-page': (event) => {
      const { isMainFrame, url = '' } = event as Event & { isMainFrame?: boolean; url?: string };
      if (isMainFrame === false || withoutHash(url) === address) return;
      address = withoutHash(url) ?? '';
      visit += 1;
      window.clearTimeout(inPlaceTimer);
      inPlaceTimer = window.setTimeout(() => void read({ final: true, replace: true }), IN_PLACE_NAVIGATION_MS);
    },
    'did-stop-loading': () => {
      if (finished) return;
      finished = true;
      void read({ final: true, replace: false });
    },
    'dom-ready': () => void read({ final: false, replace: false })
  };
  for (const [name, handler] of Object.entries(handlers)) webview.addEventListener(name, handler);
  wait();
  return () => {
    stop();
    for (const [name, handler] of Object.entries(handlers)) webview.removeEventListener(name, handler);
  };
}

/** Shows a linked page as its article, or as the page itself when it has none or the reader asked for it. */
export function useLinkPanelArticle(webviewRef: RefObject<LinkPanelWebviewTag | null>) {
  const [state, setState] = useState<ArticleState>({ content: null, inLibrary: false, view: 'waiting' });
  // The choice holds for the pages opened next in the same panel.
  const prefersPageRef = useRef(false);

  useEffect(() => {
    const webview = webviewRef.current;
    return webview ? watchArticles(webview, setState, () => prefersPageRef.current) : undefined;
  }, [webviewRef]);

  const show = useCallback((view: 'article' | 'page') => {
    prefersPageRef.current = view === 'page';
    setState((current) => ({ ...current, view }));
  }, []);

  /** Opens a link of the article in the same panel; a place on the same page is shown on the page itself. */
  const openLink = useCallback((href: string) => {
    const webview = webviewRef.current;
    if (!webview) return;
    if (href.includes('#') && withoutHash(href) === withoutHash(webview.src)) setState((current) => ({ ...current, view: 'page' }));
    webview.src = href;
  }, [webviewRef]);

  const markInLibrary = useCallback(() => setState((current) => ({ ...current, inLibrary: true })), []);

  return { ...state, markInLibrary, openLink, toggle: () => show(state.view === 'article' ? 'page' : 'article') };
}
