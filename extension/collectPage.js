/**
 * Runs in the page the user has open and returns a copy of what the browser shows, as HTML for Foliole to read.
 * The copy is built in a document of its own, so the page itself is never changed and nothing loads twice.
 */
(() => {
  const REMOVED = new Set(['BASE', 'NOSCRIPT', 'SCRIPT', 'STYLE', 'TEMPLATE']);
  const LAZY_SOURCES = ['data-src', 'data-original', 'data-lazy-src', 'data-actualsrc'];
  const CONTEXT_MAX = 10_000;
  const copyDocument = document.implementation.createHTMLDocument('');

  const absolute = (value) => {
    try {
      return new URL(value, document.baseURI).href;
    } catch {
      return value;
    }
  };

  const copyImage = (image, copy) => {
    // The address the browser picked from `srcset` or `<picture>`; a placeholder keeps its lazy address instead.
    const shown = image.currentSrc || image.getAttribute('src') || '';
    if (shown) copy.setAttribute('src', absolute(shown));
    copy.removeAttribute('srcset');
    for (const name of LAZY_SOURCES) {
      const lazy = copy.getAttribute(name);
      if (lazy) copy.setAttribute(name, absolute(lazy));
    }
  };

  /** What the browser lays out inside an element: its open shadow tree, with slots filled in. */
  const shownChildren = (node) => {
    if (node.shadowRoot) return node.shadowRoot.childNodes;
    if (node.localName === 'slot') {
      const assigned = node.assignedNodes();
      if (assigned.length > 0) return assigned;
    }
    return node.childNodes;
  };

  const copyInto = (parent, node, textShown) => {
    if (node.nodeType === Node.TEXT_NODE) {
      if (textShown) parent.append(copyDocument.createTextNode(node.data));
      return;
    }
    if (node.nodeType !== Node.ELEMENT_NODE || REMOVED.has(node.tagName.toUpperCase())) return;
    // The card of an earlier click.
    if (node.id === 'foliole-clipper-notice') return;
    const inBody = Boolean(document.body?.contains(node)) || node.getRootNode() !== document;
    const style = inBody ? getComputedStyle(node) : null;
    if (style?.display === 'none') return;
    let target = parent;
    if (node.localName !== 'slot') {
      target = copyDocument.importNode(node, false);
      if (node.localName === 'img') copyImage(node, target);
      if (node.localName === 'a' && node.hasAttribute('href')) target.setAttribute('href', absolute(node.getAttribute('href')));
      parent.append(target);
    }
    // Text can be invisible around images and children that are not.
    const childTextShown = !style || style.visibility === 'visible';
    for (const child of shownChildren(node)) copyInto(target, child, childTextShown);
  };

  /** The selected text, and the block around it, which tells apart passages that read the same. */
  const readSelection = () => {
    const selection = getSelection();
    const text = selection?.toString().trim();
    if (!text) return {};
    let block = selection.getRangeAt(0).commonAncestorContainer;
    while (block.parentElement && (block.nodeType !== Node.ELEMENT_NODE || getComputedStyle(block).display.startsWith('inline'))) {
      block = block.parentElement;
    }
    const context = block.innerText ?? '';
    return { selection: { context: context.length > CONTEXT_MAX ? '' : context, text } };
  };

  const root = copyDocument.importNode(document.documentElement, false);
  for (const child of document.documentElement.childNodes) copyInto(root, child, true);
  return { html: `<!doctype html>${root.outerHTML}`, title: document.title.trim(), url: location.href, ...readSelection() };
})();
