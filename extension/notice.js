/**
 * Shows a card in the corner of the page, with the things to do about it: each a link to open, or a message to send back
 * to the extension. A click anywhere else on the page puts it away.
 * Runs in the page, so it must not use anything outside itself.
 */
export function showNotice({ actions, leaf: leafPath, text, title, tone }) {
  const id = 'foliole-clipper-notice';
  const pageAddress = () => location.href.split('#')[0];
  // Kept between the notices of one page.
  const page = globalThis.folioleClipper ??= { dismissed: false };
  const former = document.getElementById(id);
  former?.remove();
  page.stop?.();
  page.address = pageAddress();
  if (tone === 'busy') page.dismissed = false;
  if (!page.watching) {
    page.watching = true;
    // Some websites change the article without loading a new page. The button must not keep the old article's mark.
    globalThis.navigation?.addEventListener('currententrychange', () => {
      if (!page.address || pageAddress() === page.address) return;
      page.address = null;
      page.stop?.();
      document.getElementById(id)?.remove();
      void chrome.runtime.sendMessage({ type: 'page-changed' });
    });
  }
  // Put away while saving: the button says that it went well, so only a problem comes back.
  if (tone === 'done' && page.dismissed) return;

  const host = document.createElement('div');
  host.id = id;
  // The page's own styles stop here, and the top layer keeps the page from drawing over the notice.
  host.style.cssText = 'all:initial;position:fixed;inset:12px 12px auto auto;margin:0;padding:0;border:0;background:none;overflow:visible';
  host.popover = 'manual';
  const style = document.createElement('style');
  style.textContent = `
    .notice { --fg: rgb(32, 33, 36); --muted: rgb(94, 95, 97); --bg: #fff; --border: rgba(32, 33, 36, .12); --accent: #3f8f68; --leaf: #6f9150;
      --shadow: 0 8px 24px rgb(15 17 19 / .13), 0 1px 2px rgb(15 17 19 / .07);
      display: grid; grid-template-columns: 18px 1fr; gap: 0 11px; box-sizing: border-box; width: 300px; max-width: calc(100vw - 24px);
      padding: 13px 16px 13px 14px; border: 1px solid var(--border); border-radius: 12px; background: var(--bg); color: var(--fg);
      box-shadow: var(--shadow); text-align: start;
      font: 400 13px/20px -apple-system, BlinkMacSystemFont, "SF Pro Text", "PingFang SC", "Segoe UI Variable", "Segoe UI", "Microsoft YaHei UI", sans-serif; }
    @media (prefers-color-scheme: dark) { .notice { --fg: rgb(232, 230, 223); --muted: rgb(165, 164, 159); --bg: rgb(42, 45, 41);
      --border: rgb(68, 72, 66); --accent: #7fb18d; --leaf: #9dba7b; --shadow: 0 10px 28px rgb(0 0 0 / .36), 0 1px 3px rgb(0 0 0 / .25); } }
    .enter { animation: enter .16s ease-out; }
    @keyframes enter { from { opacity: 0; transform: translateY(-6px); } }
    @media (prefers-reduced-motion: reduce) { .enter { animation: none; } }
    svg { display: block; width: 18px; height: 18px; margin-top: 1px; fill: var(--leaf); }
    .content { min-width: 0; }
    .title { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; overflow: hidden; overflow-wrap: anywhere;
      font-size: 14px; font-weight: 600; }
    .row { display: flex; flex-wrap: wrap; gap: 4px 14px; align-items: baseline; }
    .title + .row { margin-top: 3px; color: var(--muted); }
    .action { padding: 0; border: 0; border-radius: 3px; background: none; color: var(--accent); font: inherit;
      font-weight: 600; text-decoration: none; cursor: pointer; user-select: none; }
    .actions { display: flex; gap: 14px; margin-inline-start: auto; }
    .action:hover { text-decoration: underline; text-underline-offset: 3px; }
    .action:focus-visible { outline: 2px solid var(--accent); outline-offset: 3px; }`;
  const box = document.createElement('div');
  box.className = former ? 'notice' : 'notice enter';
  box.setAttribute('role', 'status');
  // Drawn here, because a page's content policy can refuse an image file.
  const brand = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  brand.setAttribute('viewBox', '92 92 840 840');
  brand.setAttribute('aria-hidden', 'true');
  const leaf = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  leaf.setAttribute('d', leafPath);
  brand.append(leaf);
  const content = document.createElement('div');
  content.className = 'content';
  if (title) {
    const heading = document.createElement('div');
    heading.className = 'title';
    heading.textContent = title;
    content.append(heading);
  }
  const row = document.createElement('div');
  row.className = 'row';
  const line = document.createElement('span');
  line.textContent = text;
  // Kept together at the end of the line, also where a long text pushes them below it.
  const buttons = document.createElement('div');
  buttons.className = 'actions';
  row.append(line);
  if (actions.length > 0) row.append(buttons);
  content.append(row);
  box.append(brand, content);

  let timer;
  const close = () => {
    page.stop();
    host.remove();
  };
  const closeOutside = (event) => {
    if (event.composedPath().includes(host)) return;
    page.dismissed = tone === 'busy';
    close();
  };
  page.stop = () => {
    clearTimeout(timer);
    document.removeEventListener('pointerdown', closeOutside, true);
  };
  for (const action of actions) {
    const button = document.createElement(action.href ? 'a' : 'button');
    if (action.href) {
      button.href = action.href;
      // A website opens beside the page the user wants to save, not in its place.
      if (action.href.startsWith('https:')) button.target = '_blank';
    }
    button.className = 'action';
    button.textContent = action.label;
    button.addEventListener('click', () => {
      close();
      if (action.message) void chrome.runtime.sendMessage(action.message);
    });
    buttons.append(button);
  }
  host.attachShadow({ mode: 'closed' }).append(style, box);
  document.documentElement.append(host);
  host.showPopover();
  document.addEventListener('pointerdown', closeOutside, true);
  // Longer than a save may take, so a notice left behind by a failure still goes away.
  const shownMs = tone === 'busy' ? 120_000 : tone === 'warning' && actions.length > 0 ? 15_000 : 6000;
  const wait = () => {
    clearTimeout(timer);
    timer = setTimeout(close, shownMs);
  };
  box.addEventListener('pointerenter', () => clearTimeout(timer));
  box.addEventListener('pointerleave', wait);
  wait();
}
