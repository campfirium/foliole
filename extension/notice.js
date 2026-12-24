/**
 * Shows one short line in the corner of the page, with at most one button: a link to open, or a message to send
 * back to the extension. Runs in the page, so it must not use anything outside itself.
 */
export function showNotice(text, action) {
  const id = 'foliole-clipper-notice';
  document.getElementById(id)?.remove();
  const host = document.createElement('div');
  host.id = id;
  const box = document.createElement('div');
  box.setAttribute('role', 'status');
  box.textContent = text;
  box.style.cssText = 'position:fixed;top:16px;right:16px;z-index:2147483647;max-width:320px;padding:10px 14px;'
    + 'border-radius:8px;background:#1f2328;color:#fff;font:14px/1.4 system-ui,sans-serif;box-shadow:0 4px 16px rgba(0,0,0,.25)';
  if (action) {
    const button = document.createElement(action.href ? 'a' : 'button');
    if (action.href) button.href = action.href;
    button.textContent = action.label;
    button.style.cssText = 'display:block;margin:8px 0 0;padding:4px 10px;width:fit-content;border:1px solid rgba(255,255,255,.4);'
      + 'border-radius:6px;background:transparent;color:#fff;font:inherit;text-decoration:none;cursor:pointer';
    button.addEventListener('click', () => {
      host.remove();
      if (action.message) void chrome.runtime.sendMessage(action.message);
    });
    box.append(button);
  }
  host.attachShadow({ mode: 'closed' }).append(box);
  document.documentElement.append(host);
  setTimeout(() => host.remove(), action ? 15_000 : 6000);
}
