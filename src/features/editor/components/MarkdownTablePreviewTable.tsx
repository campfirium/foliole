import { forwardRef, useImperativeHandle, useLayoutEffect, useRef } from 'react';

import type { EditorTextAnchorDecoration } from '../adapters/EditorAdapter';
import { createMarkdownTableCellElement } from '../adapters/liveMarkdownTableCell';
import type { MarkdownTablePlan } from '../model/markdownTablePlans';
import { resolveTablePreviewColumnPercents } from '../model/markdownTablePreviewLayout';
import './markdownTablePreview.css';

const tableClassName =
  'w-full table-fixed select-text border-separate border-spacing-0 border-y border-border-strong/70 text-left [font-size:var(--content-panel-font-size,1.0625rem)] [line-height:var(--content-panel-line-height,1.75)]';
const cellClassNames =
  'min-w-[2ch] whitespace-normal border-b border-border/45 px-3 py-2 text-left align-top break-words [overflow-wrap:anywhere]';
const headerCellClassNames = `${cellClassNames} sticky top-0 z-local-overlay border-b border-border-strong/70 bg-canvas font-semibold`;

function buildTable(table: MarkdownTablePlan, decorations: readonly EditorTextAnchorDecoration[]) {
  const element = document.createElement('table');
  element.className = tableClassName;
  const columns = element.appendChild(document.createElement('colgroup'));
  for (const width of resolveTablePreviewColumnPercents(table)) {
    columns.appendChild(document.createElement('col')).style.width = `${width.toFixed(2)}%`;
  }
  const body = element.appendChild(document.createElement('tbody'));
  for (const row of table.rows) {
    const line = body.appendChild(document.createElement('tr'));
    line.className = 'last:[&_td]:border-b-0';
    for (let index = 0; index < Math.max(table.columnCount, 1); index += 1) {
      const cell = row.cells[index] ?? { align: null, from: row.to, text: '', to: row.to };
      const header = row.kind === 'header';
      const node = createMarkdownTableCellElement(cell, header ? 'th' : 'td', decorations, table.linkReferences);
      node.className = `${node.className} ${header ? headerCellClassNames : cellClassNames}`;
      line.append(node);
    }
  }
  return element;
}

export const MarkdownTablePreviewTable = forwardRef<HTMLDivElement, {
  decorations: readonly EditorTextAnchorDecoration[];
  table: MarkdownTablePlan;
}>(function MarkdownTablePreviewTable({ decorations, table }, forwarded) {
  const root = useRef<HTMLDivElement>(null);
  useImperativeHandle(forwarded, () => root.current!, []);
  // Rebuilding drops the reader's selection, so only a visible change may do it.
  const signature = JSON.stringify(decorations
    .filter((entry) => entry.from < table.to && entry.to > table.from)
    .map((entry) => [entry.from, entry.to, entry.kind]));
  const latest = useRef(decorations);
  latest.current = decorations;
  useLayoutEffect(() => {
    const widget = root.current!.firstElementChild as HTMLElement;
    widget.dataset.mdTableFrom = String(table.from);
    widget.dataset.mdTableTo = String(table.to);
    widget.replaceChildren(buildTable(table, latest.current));
  }, [signature, table]);

  // The widget class is what rendered-table selection mapping looks for.
  return <div data-markdown-table-preview ref={root}><div className="cm-md-table-widget" /></div>;
});
