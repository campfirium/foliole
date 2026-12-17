import type { DefaultTreeAdapterTypes } from 'parse5';

import { isMathElement, readMathTex } from './htmlToMarkdownCompatibleMath.js';
import { getAttribute } from './htmlToMarkdownCompatibleUtils.js';
import type { PresentationMathConverter } from './presentationMathConverter.js';

type HtmlNode = DefaultTreeAdapterTypes.Node;
type HtmlElement = DefaultTreeAdapterTypes.Element;

const EQUATION_TABLE_CLASS = /(?:^|\s)ltx_eqn_table(?:\s|$)/;
const EQUATION_TAG_CLASS = /(?:^|\s)ltx_tag(?:_equation)?(?:\s|$)/;
const EQUATION_NUMBER_TEXT = /^\(\s*([^()\s][^()]*?)\s*\)$/;

interface EquationRow {
  tag: string | null;
  tex: string[];
}

function isElement(node: HtmlNode): node is HtmlElement {
  return 'tagName' in node;
}

function descendants(node: HtmlNode, tagName: string, found: HtmlElement[] = []) {
  if (!('childNodes' in node)) return found;
  for (const child of node.childNodes) {
    if (!isElement(child)) continue;
    if (tagName === 'math' ? isMathElement(child) : child.tagName === tagName) found.push(child);
    // Rows of a nested table belong to that table.
    if (child.tagName !== 'table' && !isMathElement(child)) descendants(child, tagName, found);
  }
  return found;
}

function hasTagClass(node: HtmlNode): boolean {
  if (!isElement(node)) return false;
  if (EQUATION_TAG_CLASS.test(getAttribute(node, 'class') ?? '')) return true;
  return node.childNodes.some(hasTagClass);
}

/** Text outside formulas; a layout cell holds none, or only an equation number. */
function textOutsideMath(node: HtmlNode): string {
  if (isMathElement(node)) return '';
  if (node.nodeName === '#text') return (node as DefaultTreeAdapterTypes.TextNode).value;
  return 'childNodes' in node ? node.childNodes.map(textOutsideMath).join('') : '';
}

function hasNonMathContent(node: HtmlNode): boolean {
  if (!isElement(node)) return false;
  if (isMathElement(node)) return false;
  if (node.tagName === 'img' || node.tagName === 'table') return true;
  return node.childNodes.some(hasNonMathContent);
}

/** Reads one row; null when a cell holds anything besides formulas and an equation number. */
function readEquationRow(row: HtmlElement, convert?: PresentationMathConverter): EquationRow | null {
  const equation: EquationRow = { tag: null, tex: [] };
  for (const cell of row.childNodes.filter(isElement)) {
    if (cell.tagName !== 'td' && cell.tagName !== 'th') continue;
    const formulas = descendants(cell, 'math');
    const outside = textOutsideMath(cell).replace(/\s+/g, ' ').trim();
    if (formulas.length === 0 && outside) {
      const number = EQUATION_NUMBER_TEXT.exec(outside);
      if (!number || (!hasTagClass(cell) && !/^[\w.\-']+$/.test(number[1] ?? ''))) return null;
      equation.tag = number[1] ?? null;
      continue;
    }
    if (outside || hasNonMathContent(cell)) return null;
    for (const formula of formulas) {
      const tex = readMathTex(formula, convert);
      if (tex === null) return null;
      equation.tex.push(tex);
    }
  }
  return equation;
}

function renderEquationBlock(row: EquationRow) {
  const tag = row.tag ? ` \\tag{${row.tag}}` : '';
  return `$$\n${row.tex.join(' ')}${tag}\n$$`;
}

/**
 * Formula layout tables (LaTeXML numbered equations and aligned groups) become block formulas,
 * one per row, each carrying its number as `\tag{n}`. Returns null for any other table.
 */
export function renderEquationLayoutTable(table: HtmlElement, convert?: PresentationMathConverter) {
  const rows = descendants(table, 'tr');
  if (rows.length === 0) return null;
  const equations: EquationRow[] = [];
  for (const row of rows) {
    const equation = readEquationRow(row, convert);
    if (!equation) return null;
    if (equation.tex.length > 0) {
      equations.push(equation);
    } else if (equation.tag && equations.length > 0) {
      // A number on its own row labels the formula above it.
      equations[equations.length - 1]!.tag ??= equation.tag;
    }
  }
  if (equations.length === 0) return null;
  const marked = EQUATION_TABLE_CLASS.test(getAttribute(table, 'class') ?? '');
  // Without the LaTeXML marker, only a numbered formula proves the table is layout rather than a grid of formulas.
  if (!marked && !equations.some((equation) => equation.tag)) return null;
  return equations.map(renderEquationBlock);
}
