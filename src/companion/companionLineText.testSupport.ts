/** The text node a reader's selection lands on, however many inline elements the line wraps around it. */
export function firstTextNode(line: Element): Node {
  const text = document.createTreeWalker(line, NodeFilter.SHOW_TEXT).nextNode();
  if (!text) throw new Error('The line has no text');
  return text;
}
