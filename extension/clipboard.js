/**
 * Puts text on the clipboard and tells whether it got there. A browser may refuse until the user clicks on the page, so
 * the text is kept, and a call without one tries again with it.
 * Runs in the page, so it must not use anything outside itself.
 */
export function writeClipboard(text) {
  const wanted = text ?? globalThis.folioleCopy;
  if (!wanted) return false;
  globalThis.folioleCopy = wanted;
  let written = false;
  // Works on every page, also without https, once the extension may write to the clipboard or the user has just clicked.
  const fill = (event) => {
    event.clipboardData.setData('text/plain', wanted);
    event.preventDefault();
    event.stopImmediatePropagation();
    written = true;
  };
  addEventListener('copy', fill, true);
  document.execCommand('copy');
  removeEventListener('copy', fill, true);
  if (written) delete globalThis.folioleCopy;
  return written;
}
