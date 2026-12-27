/** Finds Foliole on this computer, connects to it once, and sends pages. */

// The same ports as CLIPPER_PORTS in electron/clipper/clipperRuntime.ts.
const PORTS = [47613, 47614, 47615, 47616];
const PROBE_TIMEOUT_MS = 1500;
// Foliole answers after storing the images, for which it allows itself 30 seconds.
const SAVE_TIMEOUT_MS = 90_000;
const CONNECT_WAIT_MS = 25_000;
const CONNECT_POLL_MS = 1000;

async function post(port, path, body, { key, timeoutMs = PROBE_TIMEOUT_MS } = {}) {
  const response = await fetch(`http://127.0.0.1:${port}/clipper/v1/${path}`, {
    body: JSON.stringify(body),
    headers: { 'Content-Type': 'application/json', ...(key ? { Authorization: `Bearer ${key}` } : {}) },
    method: 'POST',
    signal: AbortSignal.timeout(timeoutMs)
  });
  return { answer: await response.json(), status: response.status };
}

async function probe(port) {
  try {
    const { answer } = await post(port, 'status', {});
    return answer.app === 'foliole' && typeof answer.instance === 'string' ? { instance: answer.instance, port } : null;
  } catch {
    return null;
  }
}

const slot = (instance) => `foliole:${instance}`;

/** What is stored for one Foliole: its key, or the number of a request it has not answered. */
async function readConnection(instance) {
  return (await chrome.storage.local.get(slot(instance)))[slot(instance)] ?? {};
}

const writeConnection = (instance, connection) => chrome.storage.local.set({ [slot(instance)]: connection });

/** The Foliole this browser is connected to, or else the first one that answers. */
async function findFoliole() {
  const found = (await Promise.all(PORTS.map(probe))).filter(Boolean);
  for (const foliole of found) {
    if ((await readConnection(foliole.instance)).key) return foliole;
  }
  return found[0] ?? null;
}

/** Whether this browser was ever connected, which takes an installed Foliole. */
async function hasConnected() {
  const stored = await chrome.storage.local.get(null);
  return Object.entries(stored).some(([name, connection]) => name.startsWith(slot('')) && connection.key);
}

/** The key, or why there is none yet. An answer given later is picked up by the next click. */
async function connect({ instance, port }, onWaiting) {
  const deadline = Date.now() + CONNECT_WAIT_MS;
  let { requestId } = await readConnection(instance);
  let isEarlierRequest = Boolean(requestId);
  for (;;) {
    const { answer } = await post(port, 'connections', requestId ? { request_id: requestId } : {});
    if (answer.status === 'approved') {
      await writeConnection(instance, { key: answer.key });
      return { key: answer.key };
    }
    if (answer.status === 'denied') {
      await writeConnection(instance, {});
      if (!isEarlierRequest) return { status: 'denied' };
      // Refused after the last click stopped waiting. This click asks anew.
      requestId = undefined;
      isEarlierRequest = false;
      continue;
    }
    if (answer.status !== 'pending') return { status: answer.status };
    isEarlierRequest = false;
    if (answer.request_id !== requestId) {
      requestId = answer.request_id;
      await writeConnection(instance, { requestId });
    }
    if (Date.now() > deadline) return { status: 'pending' };
    await onWaiting();
    await new Promise((resolve) => setTimeout(resolve, CONNECT_POLL_MS));
  }
}

/** Sends the page to be saved (`pages`) or to have its capture fixed (`repairs`) and returns `{ status }`: Foliole's answer, or what kept the page from reaching it. */
export async function sendPage(path, page, onWaiting) {
  const foliole = await findFoliole();
  if (!foliole) return { status: await hasConnected() ? 'closed' : 'not_found' };
  let { key } = await readConnection(foliole.instance);
  try {
    // A key Foliole no longer knows is asked for again, once.
    for (let attempt = 0; attempt < 2; attempt += 1) {
      if (!key) {
        const connection = await connect(foliole, onWaiting);
        if (!connection.key) return connection;
        key = connection.key;
      }
      const { answer, status } = await post(foliole.port, path, page, { key, timeoutMs: SAVE_TIMEOUT_MS });
      // An older Foliole does not know every request this extension makes.
      if (status === 404) return { status: 'outdated' };
      if (status !== 401) return status === 200 ? answer : { status: answer.error };
      key = undefined;
      await writeConnection(foliole.instance, {});
    }
    return { status: 'unauthorized' };
  } catch (error) {
    console.warn('[clipper]', error);
    return { status: 'interrupted' };
  }
}
