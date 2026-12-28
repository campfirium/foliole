import { app, dialog, type BrowserWindow, type MessageBoxOptions } from 'electron';

/** The extension published by Foliole. */
const OFFICIAL_EXTENSION_IDS = new Set([
  // Given by the Chrome Web Store.
  'cjkdecachhidpgcdljhnaplpmlhoajce',
  // Loaded from `extension/` while developing; it comes from the `key` in the manifest.
  'jejhdoffbnpiifbcpjifbnhmogbjegdp'
]);

/** Firefox does not say which extension is asking, so the user has to know. */
function resolveFirefoxDialogOptions(locale: string): MessageBoxOptions {
  const text = locale.toLowerCase().startsWith('zh')
    ? {
      buttons: ['不允许', '允许'],
      detail: '如果你刚刚在 Firefox 里点了“Foliole Web Clipper”，就可以允许。Firefox 不会说明是哪个扩展在请求，不是你点的就不要允许。',
      message: '允许 Firefox 里的扩展保存网页？'
    }
    : {
      buttons: ['Don’t Allow', 'Allow'],
      detail: 'Allow this if you have just clicked Foliole Web Clipper in Firefox. Firefox does not say which extension is asking, so do not allow it if you did not click.',
      message: 'Allow an extension in Firefox to save pages?'
    };
  return { ...text, cancelId: 0, defaultId: 0, noLink: true, type: 'question' };
}

function resolveClipperConnectionDialogOptions(origin: string, locale: string): MessageBoxOptions {
  if (origin.startsWith('moz-extension://')) return resolveFirefoxDialogOptions(locale);
  const id = origin.slice('chrome-extension://'.length);
  const official = OFFICIAL_EXTENSION_IDS.has(id);
  const text = locale.toLowerCase().startsWith('zh')
    ? {
      buttons: ['不允许', '允许'],
      detail: official
        ? '允许后，点扩展图标就能把当前网页保存到 Foliole。'
        : `Foliole 不认识这个扩展，它的编号是 ${id}。不是你自己安装的，就不要允许。允许后，它可以往你的资料库里添加网页。`,
      message: official ? '允许 Foliole 官方浏览器扩展保存网页？' : '允许未知的浏览器扩展保存网页？'
    }
    : {
      buttons: ['Don’t Allow', 'Allow'],
      detail: official
        ? 'Clicking its icon will then save the page you are reading to Foliole.'
        : `Foliole does not know this extension. Its ID is ${id}. Do not allow it unless you installed it yourself. It will be able to add web pages to your library.`,
      message: official ? 'Allow the official Foliole browser extension to save pages?' : 'Allow an unknown browser extension to save pages?'
    };
  return { ...text, cancelId: 0, defaultId: official ? 1 : 0, noLink: true, type: official ? 'question' : 'warning' };
}

/**
 * Comes to the front: the user has just clicked in the browser. The question belongs to the main window, because
 * on macOS a question without a window stops the whole app, and the extension waiting for the answer hears nothing.
 */
export async function confirmClipperConnection(origin: string, openMainWindow: () => Promise<BrowserWindow | null>) {
  const window = await openMainWindow();
  app.focus({ steal: true });
  const options = resolveClipperConnectionDialogOptions(origin, app.getLocale());
  const { response } = window ? await dialog.showMessageBox(window, options) : await dialog.showMessageBox(options);
  return response === 1;
}
