/** Runs one read at a time; any number of requests during a read collapse into a single follow-up read. */
export function createCoalescedRefresh(read: () => Promise<void>) {
  let running = false;
  let queued = false;
  return function request() {
    if (running) {
      queued = true;
      return;
    }
    running = true;
    void read().catch(() => undefined).finally(() => {
      running = false;
      if (!queued) return;
      queued = false;
      request();
    });
  };
}
