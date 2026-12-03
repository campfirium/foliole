// A slow or stuck read must not leave an action without any response: past this wait the target opens as before and
// shows its loading state while the read continues.
export const PREPARED_OPEN_MAX_WAIT_MS = 400;

export async function waitForPreparedBody(load: Promise<unknown>) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<void>((resolve) => { timer = setTimeout(resolve, PREPARED_OPEN_MAX_WAIT_MS); });
  try {
    await Promise.race([load, timeout]);
  } finally {
    clearTimeout(timer);
  }
}
