import { vi } from 'vitest';

vi.mock('./feed/feedRuntime.js', () => ({
  startFeedScheduler: vi.fn(),
  stopFeedScheduler: vi.fn()
}));
