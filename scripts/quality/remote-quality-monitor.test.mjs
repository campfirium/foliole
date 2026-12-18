import { expect, it, vi } from 'vitest';

import { requireSuccess } from './remote-quality-monitor.mjs';

const dropped = { code: 1, stderr: 'Get "https://api.github.com/x": EOF', stdout: '' };
const retryWait = () => Promise.resolve();

it('repeats a read after a dropped connection', async () => {
  const runner = vi.fn().mockResolvedValueOnce(dropped).mockResolvedValue({ code: 0, stderr: '', stdout: 'ok\n' });
  await expect(requireSuccess(runner, 'gh', ['api', 'repos/x'], { retryWait })).resolves.toBe('ok');
  expect(runner).toHaveBeenCalledTimes(2);
});

it('never repeats a write and gives up on a lasting failure', async () => {
  const write = vi.fn().mockResolvedValue(dropped);
  await expect(requireSuccess(write, 'gh', ['api', '--method', 'POST', 'x'], { retryWait })).rejects.toThrow('EOF');
  expect(write).toHaveBeenCalledTimes(1);
  const read = vi.fn().mockResolvedValue(dropped);
  await expect(requireSuccess(read, 'gh', ['api', 'x'], { retryWait })).rejects.toThrow('EOF');
  expect(read).toHaveBeenCalledTimes(4);
});
