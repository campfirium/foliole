/** Shows one short line in the corner of the page. Runs in the page, so it must not use anything outside itself. */
export function showNotice(text) {
  const id = 'foliole-clipper-notice';
  document.getElementById(id)?.remove();
  const host = document.createElement('div');
  host.id = id;
  const box = document.createElement('div');
  box.setAttribute('role', 'status');
  box.textContent = text;
  box.style.cssText = 'position:fixed;top:16px;right:16px;z-index:2147483647;max-width:320px;padding:10px 14px;'
    + 'border-radius:8px;background:#1f2328;color:#fff;font:14px/1.4 system-ui,sans-serif;box-shadow:0 4px 16px rgba(0,0,0,.25)';
  host.attachShadow({ mode: 'closed' }).append(box);
  document.documentElement.append(host);
  setTimeout(() => host.remove(), 5000);
}
