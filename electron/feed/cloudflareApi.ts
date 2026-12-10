import { compatibilityDate, crons, workerDatabaseBinding, workerFile, workerName, workerTokenBinding } from './feedBufferAsset.js';
import type { FeedFetch } from './feedHttp.js';

const apiBase = 'https://api.cloudflare.com/client/v4';

export interface CloudflareAccount {
  id: string;
  name: string;
}

type ErrorKind = 'unauthorized' | 'forbidden' | 'missing' | 'subdomain-conflict' | 'workers-terms'
  | 'rate-limit' | 'unavailable' | 'network' | 'unexpected';

export class CloudflareApiError extends Error {
  constructor(readonly kind: ErrorKind, readonly status?: number) {
    super(`Cloudflare API: ${kind}`);
  }
}

interface CloudflareResponse<T> {
  success?: boolean;
  result?: T;
  result_info?: { total_pages?: number };
  errors?: { message?: string }[];
}

function classifyApiError(status: number, termsRequired: boolean): ErrorKind {
  if (termsRequired) return 'workers-terms';
  if (status === 401) return 'unauthorized';
  if (status === 403) return 'forbidden';
  if (status === 404) return 'missing';
  if (status === 409) return 'subdomain-conflict';
  if (status === 429) return 'rate-limit';
  if (status >= 500) return 'unavailable';
  return 'unexpected';
}

export function cloudflareWorkerUrl(subdomain: string, name = workerName) {
  if (!/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(subdomain)) {
    throw new CloudflareApiError('unexpected');
  }
  return `https://${name}.${subdomain}.workers.dev`;
}

function createCloudflareRequest(token: string, signal: AbortSignal, fetchImpl: FeedFetch) {
  return async function request<T>(method: string, route: string, body?: object, allowMissing = false) {
    signal.throwIfAborted();
    const requestSignal = AbortSignal.any([signal, AbortSignal.timeout(15_000)]);
    const headers = new Headers({ accept: 'application/json', authorization: `Bearer ${token}` });
    if (body && !(body instanceof FormData)) headers.set('content-type', 'application/json');
    let response: Response;
    try {
      response = await fetchImpl(apiBase + route, {
        method, headers, credentials: 'omit', redirect: 'error', signal: requestSignal,
        body: body instanceof FormData ? body : JSON.stringify(body)
      });
    } catch {
      signal.throwIfAborted();
      throw new CloudflareApiError('network');
    }

    const payload = await response.json().catch(() => null) as CloudflareResponse<T> | null;
    signal.throwIfAborted();
    const accountSubdomain = route.endsWith('/workers/subdomain');
    const termsRequired = accountSubdomain && Array.isArray(payload?.errors) && payload.errors.some((error) =>
      /\bterms\b/i.test(error?.message ?? '') && /\b(?:accept|agree)\b/i.test(error?.message ?? ''));
    if (allowMissing && response.status === 404 && !termsRequired) return null;
    if (!response.ok || payload?.success !== true) {
      throw new CloudflareApiError(classifyApiError(response.status, termsRequired === true), response.status);
    }
    return payload;
  };
}

type CloudflareRequest = ReturnType<typeof createCloudflareRequest>;

async function listAccounts(request: CloudflareRequest) {
  const rows: CloudflareAccount[] = [];
  let totalPages = 1;
  for (let page = 1; page <= totalPages; page += 1) {
    const payload = await request<CloudflareAccount[]>('GET', `/accounts?page=${page}`);
    if (!Array.isArray(payload?.result) || payload.result.some((row) => !row?.id || !row.name)) {
      throw new CloudflareApiError('unexpected');
    }
    rows.push(...payload.result);
    totalPages = payload.result_info?.total_pages ?? totalPages;
  }
  return rows;
}

function accountResources(request: CloudflareRequest, accountId: string, name: string) {
  const root = `/accounts/${encodeURIComponent(accountId)}`;
  const subdomainPath = root + '/workers/subdomain';
  const databasePath = root + '/d1/database';
  const workerPath = root + '/workers/scripts/' + name;

  return {
    async getSubdomain() {
      const payload = await request<{ subdomain: string }>('GET', subdomainPath, undefined, true);
      return payload === null ? null : requireText(payload.result?.subdomain);
    },
    async createSubdomain(subdomain: string) {
      return requireText((await request<{ subdomain: string }>('PUT', subdomainPath, { subdomain }))?.result?.subdomain);
    },
    async findDatabase() {
      const payload = await request<{ name: string; uuid: string }[]>('GET', `${databasePath}?name=${name}`);
      if (!Array.isArray(payload?.result)) throw new CloudflareApiError('unexpected');
      const database = payload.result.find((row) => row.name === name);
      return database ? requireText(database.uuid) : null;
    },
    async createDatabase() {
      return requireText((await request<{ uuid: string }>('POST', databasePath, { name }))?.result?.uuid);
    },
    async uploadWorker(code: string, databaseId: string, token: string) {
      const form = new FormData();
      form.set('metadata', JSON.stringify({
        main_module: workerFile,
        compatibility_date: compatibilityDate,
        bindings: [
          { type: 'd1', name: workerDatabaseBinding, id: databaseId },
          { type: 'secret_text', name: workerTokenBinding, text: token }
        ]
      }));
      form.set(workerFile, new Blob([code], { type: 'application/javascript+module' }), workerFile);
      await request('PUT', workerPath, form);
    },
    async enableWorker() {
      await request('POST', workerPath + '/subdomain', { enabled: true });
    },
    async setSchedules() {
      await request('PUT', workerPath + '/schedules', crons.map((cron) => ({ cron })));
    },
    async deleteWorker() {
      await request('DELETE', workerPath, undefined, true);
    },
    async deleteDatabase(uuid: string) {
      await request('DELETE', `${databasePath}/${encodeURIComponent(uuid)}`, undefined, true);
    }
  };
}

export function createCloudflareApi(token: string, signal: AbortSignal, fetchImpl: FeedFetch = fetch) {
  const request = createCloudflareRequest(token, signal, fetchImpl);
  return {
    accounts: () => listAccounts(request),
    resources: (accountId: string, name = workerName) => accountResources(request, accountId, name)
  };
}

function requireText(value: unknown) {
  if (typeof value !== 'string' || !value) throw new CloudflareApiError('unexpected');
  return value;
}
