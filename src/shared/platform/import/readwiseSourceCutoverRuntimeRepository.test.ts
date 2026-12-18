import { beforeEach, expect, it, vi } from 'vitest';

import { runReadwiseSourceCutoverInRuntime } from './readwiseSourceCutoverRuntimeRepository';

const mocks = vi.hoisted(() => ({ invoke: vi.fn(), refresh: vi.fn() }));

vi.mock('../runtimeInvoke', () => ({ getRuntimeInvoke: () => mocks.invoke }));
vi.mock('../externalSearchRuntimeRepository', () => ({ refreshRuntimeExternalSearchFolders: mocks.refresh }));

beforeEach(() => vi.resetAllMocks());

it.each(['completed', 'failed'])('reloads the External sources after a %s migration run', async status => {
  const result = { error_reason: null, migrated_count: 1, status, unmatched_count: 0 };
  mocks.invoke.mockResolvedValue(result);

  await expect(runReadwiseSourceCutoverInRuntime()).resolves.toBe(result);
  expect(mocks.refresh).toHaveBeenCalledOnce();
});
