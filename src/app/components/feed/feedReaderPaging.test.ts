import { describe, expect, it, vi } from 'vitest';

import type { EditorAdapter } from '../../../features/editor/adapters/EditorAdapter';

import { pageFeedReader, turnFeedPage } from './feedReaderPaging';

function reader(scrollTop: number, scrollHeight = 2000) {
  const state = { clientHeight: 600, scrollHeight, scrollTop };
  return {
    adapter: { getScrollMetrics: () => state, setScrollTop: (next: number) => { state.scrollTop = next; } } as unknown as EditorAdapter,
    state
  };
}

describe('pageFeedReader', () => {
  it('turns one screen with some overlap', () => {
    const { adapter, state } = reader(0);
    expect(pageFeedReader(adapter, 'down')).toBe(true);
    expect(state.scrollTop).toBe(510);
  });

  it('only scrolls to the end while some of the post is still below, then reports the end', () => {
    const { adapter, state } = reader(1300);
    expect(pageFeedReader(adapter, 'down')).toBe(true);
    expect(state.scrollTop).toBe(1400);
    expect(pageFeedReader(adapter, 'down')).toBe(false);
    expect(state.scrollTop).toBe(1400);
  });

  it('counts a few remaining pixels and a short post as the end', () => {
    expect(pageFeedReader(reader(1397).adapter, 'down')).toBe(false);
    expect(pageFeedReader(reader(0, 400).adapter, 'down')).toBe(false);
  });

  it('stops at the top', () => {
    const { adapter, state } = reader(200);
    expect(pageFeedReader(adapter, 'up')).toBe(true);
    expect(state.scrollTop).toBe(0);
    expect(pageFeedReader(adapter, 'up')).toBe(false);
  });
});

describe('turnFeedPage', () => {
  const turn = (overrides: Partial<Parameters<typeof turnFeedPage>[0]>) => {
    const step = vi.fn();
    turnFeedPage({ currentId: 'a', direction: 'down', reader: reader(1400).adapter, repeat: false, shownId: 'a', step, ...overrides });
    return step;
  };

  it('opens the next post only on a new press at the end', () => {
    expect(turn({})).toHaveBeenCalledWith(1);
    expect(turn({ repeat: true })).not.toHaveBeenCalled();
    expect(turn({ reader: reader(0).adapter })).not.toHaveBeenCalled();
    expect(turn({ direction: 'up', reader: reader(0).adapter })).not.toHaveBeenCalled();
  });

  it('waits for the picked post and opens the first one when none is open', () => {
    expect(turn({ shownId: 'b' })).not.toHaveBeenCalled();
    expect(turn({ currentId: null, reader: null, shownId: null })).toHaveBeenCalledWith(1);
  });
});
