const TURN_MS = 12;

/** Maps a book's chapters without holding the main process for the whole book: the window gets a turn in between. */
export async function mapInTurns<T, R>(items: readonly T[], map: (item: T, index: number) => R): Promise<R[]> {
  const results: R[] = [];
  let startedAt = performance.now();
  for (const [index, item] of items.entries()) {
    results.push(map(item, index));
    if (performance.now() - startedAt < TURN_MS) continue;
    await new Promise<void>((resolve) => setImmediate(resolve));
    startedAt = performance.now();
  }
  return results;
}
