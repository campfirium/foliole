import type { MarkdownTablePlan } from './markdownTablePlans';

const COLUMN_SPLIT_PATTERN = /[\s,，、/|;；:：()[\]{}]+/;

function measureVisualTextLength(text: string) {
  return Array.from(text.trim()).reduce((sum, character) => {
    if (/\s/.test(character)) return sum + 0.35;
    if (/[A-Za-z0-9]/.test(character)) return sum + 1;
    return sum + (character.charCodeAt(0) > 255 ? 2 : 0.7);
  }, 0);
}

function measureCellWidthScore(text: string) {
  const segments = text.split(COLUMN_SPLIT_PATTERN).filter(Boolean);
  const longestSegment = Math.max(0, ...segments.map(measureVisualTextLength));
  const total = measureVisualTextLength(text);
  return Math.max(3, Math.min(72, longestSegment * 1.25 + Math.sqrt(total) * 2.6));
}

function resolveColumnScores(table: MarkdownTablePlan) {
  return Array.from({ length: Math.max(table.columnCount, 1) }, (_, columnIndex) =>
    Math.max(...table.rows.map((row) => measureCellWidthScore(row.cells[columnIndex]?.text ?? ''))));
}

function resolveColumnBounds(columnCount: number) {
  return {
    max: Math.max(100 / columnCount, Math.min(50, Math.max(18, 180 / columnCount))),
    min: Math.min(12, Math.max(5, 48 / columnCount))
  };
}

export function resolveTablePreviewColumnPercents(table: MarkdownTablePlan) {
  const scores = resolveColumnScores(table);
  const columnCount = scores.length;
  const totalScore = scores.reduce((sum, item) => sum + item, 0);
  const preferred = scores.map((score) => (score / totalScore) * 100);
  const { max, min } = resolveColumnBounds(columnCount);
  const locked = new Set<number>();
  const widths = [...preferred];

  for (let pass = 0; pass < columnCount; pass += 1) {
    widths.forEach((width, index) => {
      if (locked.has(index)) return;
      if (width < min || width > max) {
        widths[index] = width < min ? min : max;
        locked.add(index);
      }
    });

    const remaining = 100 - widths.reduce((sum, width, index) => sum + (locked.has(index) ? width : 0), 0);
    const unlocked = widths.map((_, index) => index).filter((index) => !locked.has(index));
    const unlockedScore = unlocked.reduce((sum, index) => sum + (preferred[index] ?? 0), 0);
    if (!unlocked.length || unlockedScore <= 0) break;
    unlocked.forEach((index) => {
      widths[index] = ((preferred[index] ?? 0) / unlockedScore) * remaining;
    });
  }

  const total = widths.reduce((sum, width) => sum + width, 0);
  return widths.map((width) => (width / total) * 100);
}

export function resolveTablePreviewPanelWidth(table: MarkdownTablePlan) {
  const columnCount = Math.max(table.columnCount, 1);
  const totalScore = resolveColumnScores(table).reduce((sum, score) => sum + score, 0);
  const minWidth = Math.min(760, Math.max(420, columnCount * 132));
  const idealWidth = Math.min(1500, Math.max(minWidth, totalScore * 9 + 160));
  return `clamp(${minWidth}px, ${idealWidth}px, calc(100vw - 7rem))`;
}

/** Narrowest width a full-screen table starts at; wider than the screen means it pans sideways. */
export function resolveTablePreviewFullscreenMinWidth(table: MarkdownTablePlan) {
  return Math.min(760, Math.max(table.columnCount, 1) * 120);
}
