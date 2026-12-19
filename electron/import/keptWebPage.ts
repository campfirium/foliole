const PAGE_KEPT_MS = 10 * 60_000;

/** Keeps the last page an agent looked at, so trying rules reads the same content and asks the website once. */
export function keepLastWebPage<T>() {
  let kept: { page: T; timer: NodeJS.Timeout; url: string } | null = null;
  const release = () => {
    if (kept) clearTimeout(kept.timer);
    kept = null;
  };
  return {
    keep(url: string, page: T) {
      release();
      const timer = setTimeout(release, PAGE_KEPT_MS);
      timer.unref();
      kept = { page, timer, url };
    },
    read: (url: string) => kept?.url === url ? kept.page : null,
    release
  };
}
