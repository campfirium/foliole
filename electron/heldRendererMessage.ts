import { ipcMain, type WebContents } from 'electron';

/**
 * Holds the latest message until a workspace window can show it. The renderer says when it listens, because the
 * reason to open a window often arrives long before the window has loaded its library.
 */
export function holdForRenderer<T>(channels: { listening: string; message: string }) {
  let pending: { payload: T } | null = null;
  let listener: WebContents | null = null;
  const observedContents = new WeakSet<WebContents>();

  const deliver = () => {
    if (!pending || !listener || listener.isDestroyed()) return;
    const { payload } = pending;
    pending = null;
    listener.send(channels.message, payload);
  };
  const forgetOnReload = (contents: WebContents) => {
    if (observedContents.has(contents)) return;
    observedContents.add(contents);
    contents.on('did-start-navigation', (details) => {
      if (details.isMainFrame && !details.isSameDocument && listener === contents) listener = null;
    });
  };

  ipcMain.on(channels.listening, (event, listening: unknown) => {
    if (listening !== true) {
      if (listener === event.sender) listener = null;
      return;
    }
    listener = event.sender;
    forgetOnReload(event.sender);
    deliver();
  });
  return (payload: T) => {
    pending = { payload };
    deliver();
  };
}
