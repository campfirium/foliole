import type { Range, Text } from '@codemirror/state';
import { Decoration, WidgetType } from '@codemirror/view';

import { getStoredAppLocale } from '../../../shared/localization/appLanguage';
import { translate } from '../../../shared/localization/translations';
import type { MarkdownTablePlan } from '../model/markdownTablePlans';
import { dispatchMarkdownTablePreviewRequest } from '../model/markdownTablePreview';

import { createMarkdownTableCellElement } from './liveMarkdownTableCell';

function createTableElement(tablePlan: MarkdownTablePlan) {
  const wrapper = document.createElement('div');
  wrapper.className = 'cm-md-table-widget';
  wrapper.dataset.mdTableFrom = String(tablePlan.from);
  wrapper.dataset.mdTableTo = String(tablePlan.to);
  // A selection in the table exists only in the DOM, and a focused CodeMirror replaces it on any
  // transaction. Letting the table take focus keeps that selection visible.
  wrapper.tabIndex = -1;

  wrapper.append(createTablePreviewButton(tablePlan));

  const table = document.createElement('table');
  table.className = 'cm-md-table';
  const body = document.createElement('tbody');

  for (const row of tablePlan.rows) {
    const rowElement = document.createElement('tr');
    rowElement.className = row.kind === 'header' ? 'cm-md-table-row cm-md-table-row-header' : 'cm-md-table-row';
    for (let index = 0; index < tablePlan.columnCount; index += 1) {
      const cell = row.cells[index] ?? { align: null, from: row.to, text: '', to: row.to };
      rowElement.append(createMarkdownTableCellElement(
        cell,
        row.kind === 'header' ? 'th' : 'td',
        tablePlan.anchorDecorations,
        tablePlan.linkReferences
      ));
    }
    body.append(rowElement);
  }

  table.append(body);
  wrapper.append(table);
  return wrapper;
}

function createTablePreviewButton(tablePlan: MarkdownTablePlan) {
  const label = translate(getStoredAppLocale(), 'desktop.editorPreview.openTable');
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'cm-md-table-preview-button';
  button.setAttribute('aria-label', label);
  button.title = label;
  button.innerHTML =
    '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="M15 3h6v6"/><path d="M14 10l7-7"/><path d="M9 21H3v-6"/><path d="M10 14l-7 7"/></svg>';
  button.addEventListener('mousedown', (event) => {
    event.preventDefault();
    event.stopPropagation();
  });
  button.addEventListener('click', (event) => {
    event.preventDefault();
    event.stopPropagation();
    dispatchMarkdownTablePreviewRequest(button, { table: tablePlan });
  });
  return button;
}

// Cells carry source offsets in the DOM, so any moved or edited text or anchor needs a redraw.
function getTableRenderKey(tablePlan: MarkdownTablePlan) {
  return JSON.stringify([
    tablePlan.from,
    tablePlan.to,
    tablePlan.rows.map((row) => row.cells.map((cell) => [cell.from, cell.text])),
    tablePlan.anchorDecorations.map((entry) => [entry.from, entry.to, entry.kind])
  ]);
}

class MarkdownTableWidget extends WidgetType {
  readonly tablePlan: MarkdownTablePlan;

  constructor(tablePlan: MarkdownTablePlan) {
    super();
    this.tablePlan = tablePlan;
  }

  override eq(other: MarkdownTableWidget) {
    return getTableRenderKey(this.tablePlan) === getTableRenderKey(other.tablePlan);
  }

  override toDOM() {
    return createTableElement(this.tablePlan);
  }
}

function addHiddenSourceLine(ranges: Range<Decoration>[], from: number, to: number) {
  ranges.push(Decoration.line({ attributes: { class: 'cm-md-table-source-hidden' } }).range(from));
  if (to > from) {
    ranges.push(Decoration.replace({ inclusive: false }).range(from, to));
  }
}

export function addTableDecorations(
  ranges: Range<Decoration>[],
  tables: readonly MarkdownTablePlan[],
  doc: Text
) {
  for (const table of tables) {
    if (table.active) continue;
    const renderFrom = table.renderFrom ?? table.from;
    const renderTo = table.renderTo ?? table.to;
    const firstLine = doc.lineAt(renderFrom);
    ranges.push(
      Decoration.replace({
        inclusive: false,
        widget: new MarkdownTableWidget(table)
      }).range(renderFrom, Math.min(firstLine.to, renderTo))
    );

    let lineNumber = firstLine.number + 1;
    while (lineNumber <= doc.lineAt(Math.max(renderTo - 1, renderFrom)).number) {
      const line = doc.line(lineNumber);
      addHiddenSourceLine(ranges, line.from, Math.min(line.to, renderTo));
      lineNumber += 1;
    }
  }
}
