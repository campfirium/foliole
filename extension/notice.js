/**
 * Shows one line in the corner of the page, with at most one button: a link to open, or a message to send back to
 * the extension. It looks like the notice Foliole shows for its own clipping (`globalClipDesktopToastView.ts`).
 * Runs in the page, so it must not use anything outside itself.
 */
export function showNotice({ action, text, tone }) {
  const id = 'foliole-clipper-notice';
  document.getElementById(id)?.remove();
  const host = document.createElement('div');
  host.id = id;
  // The page's own styles stop here, and the top layer keeps the page from drawing over the notice.
  host.style.cssText = 'all:initial;position:fixed;inset:16px 16px auto auto;margin:0;padding:0;border:0;background:none;overflow:visible';
  host.popover = 'manual';
  const style = document.createElement('style');
  style.textContent = `
    .notice { --fg: rgb(32, 33, 36); --title: rgba(32, 33, 36, .78); --muted: rgb(94, 95, 97); --bg: #fff; --border: rgba(32, 33, 36, .1);
      --control: rgba(32, 33, 36, .16); --hover: rgba(32, 33, 36, .04); --accent: #3f8f68; --warning: #b7791f;
      --shadow: 0 8px 22px rgb(15 17 19 / .1), 0 1px 2px rgb(15 17 19 / .06);
      display: grid; grid-template-columns: 12px 1fr 18px; align-items: center; gap: 12px; box-sizing: border-box; min-width: 240px; max-width: 340px;
      padding: 14px 16px; border: 1px solid var(--border); border-radius: 8px; background: var(--bg); color: var(--title); box-shadow: var(--shadow);
      font: 500 14px/20px -apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI Variable", "Segoe UI", "Microsoft YaHei UI", sans-serif; }
    @media (prefers-color-scheme: dark) { .notice { --fg: rgb(232, 230, 223); --title: rgba(232, 230, 223, .82); --muted: rgb(165, 164, 159);
      --bg: rgb(42, 45, 41); --border: rgb(80, 84, 78); --control: rgba(232, 230, 223, .18); --hover: rgba(232, 230, 223, .06); --accent: #7fb18d;
      --warning: #e1c15a; --shadow: 0 10px 26px rgb(0 0 0 / .3), 0 1px 3px rgb(0 0 0 / .2); } }
    .mark { --mark: var(--accent); justify-self: center; width: 8px; height: 8px; border-radius: 50%; background: var(--mark);
      box-shadow: 0 0 0 3px color-mix(in srgb, var(--mark) 16%, transparent); }
    [data-tone=warning] .mark { --mark: var(--warning); }
    [data-tone=busy] .mark { box-sizing: border-box; width: 12px; height: 12px; border: 2px solid color-mix(in srgb, var(--muted) 28%, transparent);
      border-top-color: var(--accent); background: none; box-shadow: none; animation: spin .9s linear infinite; }
    @keyframes spin { to { transform: rotate(360deg); } }
    svg { display: block; width: 18px; height: 18px; fill: #8da56d; opacity: .8; }
    .action { grid-column: 2; justify-self: start; margin-top: -4px; padding: 3px 10px; border: 1px solid var(--control); border-radius: 8px; background: none;
      color: var(--fg); font: inherit; font-size: 13px; text-decoration: none; cursor: pointer; }
    .action:hover { background: var(--hover); }`;
  const box = document.createElement('div');
  box.className = 'notice';
  box.dataset.tone = tone;
  box.setAttribute('role', 'status');
  const mark = document.createElement('span');
  mark.className = 'mark';
  const line = document.createElement('span');
  line.textContent = text;
  // Drawn here, because a page's content policy can refuse an image file.
  const brand = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  brand.setAttribute('viewBox', '92 92 840 840');
  const leaf = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  leaf.setAttribute('d', 'M862 98C800 135 720 165 640 180 440 220 300 240 215 400 150 530 165 640 196 735 290 500 430 420 678 286'
    + ' 430 450 290 470 190 800 175 850 165 880 161 905 157 940 195 940 198 915 210 850 225 800 300 785'
    + ' 420 765 500 755 600 680 780 540 790 340 845 160Q870 100 862 98Z');
  brand.append(leaf);
  box.append(mark, line, brand);
  if (action) {
    const button = document.createElement(action.href ? 'a' : 'button');
    if (action.href) {
      button.href = action.href;
      // A website opens beside the page the user wants to save, not in its place.
      if (action.href.startsWith('https:')) button.target = '_blank';
    }
    button.className = 'action';
    button.textContent = action.label;
    button.addEventListener('click', () => {
      host.remove();
      if (action.message) void chrome.runtime.sendMessage(action.message);
    });
    box.append(button);
  }
  host.attachShadow({ mode: 'closed' }).append(style, box);
  document.documentElement.append(host);
  host.showPopover();
  // Longer than a save may take, so a notice left behind by a failure still goes away.
  const shownMs = tone === 'busy' ? 120_000 : action ? 15_000 : 6000;
  setTimeout(() => host.remove(), shownMs);
}
