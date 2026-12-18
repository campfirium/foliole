export const FOLDER_LIST_CARD_GAP_PX = 40;
export const DEFAULT_FOLDER_LIST_CARDS_PER_ROW = 4;
const MIN_CARD_WIDTH_PX = 200;
const MIN_WIDTH_RATIO = 0.75;

function cardWidth(columnWidth: number, perRow: number) {
  return (columnWidth + FOLDER_LIST_CARD_GAP_PX) / perRow - FOLDER_LIST_CARD_GAP_PX;
}

/**
 * Keeps the chosen count while the column has its full reading width. A squeezed column drops to fewer cards only
 * when each one would be both under 200 px and well below its usual width.
 */
export function resolveCardsPerRow(columnWidth: number, fullWidth: number, chosen: number) {
  if (columnWidth <= 0) return chosen;
  const smallest = Math.min(MIN_CARD_WIDTH_PX, cardWidth(fullWidth, chosen) * MIN_WIDTH_RATIO);
  let perRow = chosen;
  while (perRow > 1 && cardWidth(columnWidth, perRow) < smallest) perRow -= 1;
  return perRow;
}

export function groupIntoRows<T>(items: readonly T[], perRow: number) {
  const rows: T[][] = [];
  for (let start = 0; start < items.length; start += perRow) rows.push(items.slice(start, start + perRow));
  return rows;
}
