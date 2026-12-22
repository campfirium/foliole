import { StateEffect } from '@codemirror/state';
import { EditorView, WidgetType } from '@codemirror/view';

import type { DiscoursePublishedMeta } from '../../../../lib/core/discourse/discourseFrontmatter';
import { getStoredAppLocale } from '../../../shared/localization/appLanguage';
import { parseFrontmatterMetaFieldGroups } from '../model/frontmatterMetaFieldsSetting';
import type { FrontmatterEntry } from '../model/markdownFrontmatterProjection';

import {
  createDiscoursePublishedMetaItem,
  type FrontmatterMetaItem
} from './liveMarkdownFrontmatterDiscourseMeta';
import { openExternalLinkFacet } from './liveMarkdownState';

export const setFrontmatterModeEffect = StateEffect.define<'compact' | 'full'>();

function isSourceLikeField(key: string) {
  return ['link', 'source', 'source_url', 'url'].includes(key.toLowerCase());
}

function resolveUrlCandidate(value: string) {
  const text = value.trim();
  if (!text) return null;
  try {
    return new URL(text);
  } catch {
    if (!/^[^\s:/?#]+\.[^\s:/?#]+(?:[/?#].*)?$/.test(text)) return null;
    try {
      return new URL(`https://${text}`);
    } catch {
      return null;
    }
  }
}

function displaySourceText(value: string) {
  const url = resolveUrlCandidate(value);
  return url ? url.hostname.replace(/^www\./i, '') : value;
}

/** Stored timestamps are machine strings; the meta line shows them as local date and time. */
function displayTimestampText(value: string) {
  const text = value.replace(/^(["'])(.*)\1$/, '$2');
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(text)) return value;
  const date = new Date(text);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat(getStoredAppLocale(), { dateStyle: 'medium', timeStyle: 'short' }).format(date);
}

function getEntryText(entry: FrontmatterEntry, key: string) {
  const isSource = isSourceLikeField(key);
  return entry.values
    .map((value) => isSource ? displaySourceText(value.href ?? value.text) : displayTimestampText(value.text))
    .filter(Boolean)
    .join(', ');
}

function getEntryTooltip(entry: FrontmatterEntry) {
  return entry.values.map((value) => value.href ?? value.text).filter(Boolean).join('\n') || entry.key;
}

function getEntryHref(entry: FrontmatterEntry, key: string) {
  const href = entry.values.find((value) => value.href)?.href;
  if (href) return href;
  if (!isSourceLikeField(key)) return null;
  const url = entry.values.map((value) => resolveUrlCandidate(value.text)).find(Boolean);
  return url?.href ?? null;
}

function openFrontmatterHref(view: EditorView, href: string, event: MouseEvent | KeyboardEvent) {
  const onOpenExternalLink = view.state.facet(openExternalLinkFacet) ?? null;
  if (!onOpenExternalLink) return;
  event.preventDefault();
  event.stopPropagation();
  onOpenExternalLink({
    ...('clientX' in event ? { anchorPoint: { x: event.clientX, y: event.clientY } } : {}),
    href
  });
}

function findEntry(entries: readonly FrontmatterEntry[], fieldName: string) {
  const normalized = fieldName.toLowerCase();
  return entries.find((entry) => entry.key.toLowerCase() === normalized && entry.values.length > 0) ?? null;
}

function resolveFrontmatterMetaItems(
  entries: readonly FrontmatterEntry[],
  fields: string
): FrontmatterMetaItem[] {
  return parseFrontmatterMetaFieldGroups(fields).flatMap((group) => {
    for (const fieldName of group) {
      const entry = findEntry(entries, fieldName);
      if (!entry) continue;
      const text = getEntryText(entry, fieldName);
      if (text) return [{ href: getEntryHref(entry, fieldName), text, tooltip: getEntryTooltip(entry) }];
    }
    return [];
  });
}

function createFrontmatterMetaNode(view: EditorView, item: FrontmatterMetaItem) {
  const element = document.createElement('span');
  const href = item.href;
  element.className = href ? 'cm-md-frontmatter-meta-item cm-md-frontmatter-meta-link' : 'cm-md-frontmatter-meta-item';
  element.textContent = item.text;
  element.title = item.tooltip;
  if (href) {
    element.dataset.mdLinkUrl = href;
    element.role = 'link';
    element.tabIndex = 0;
    element.addEventListener('click', (event) => openFrontmatterHref(view, href, event));
    element.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' || event.key === ' ') openFrontmatterHref(view, href, event);
    });
  }
  return element;
}

function createSeparator() {
  const separator = document.createElement('span');
  separator.className = 'cm-md-frontmatter-separator';
  separator.textContent = ' ';
  return separator;
}

export class FrontmatterCompactWidget extends WidgetType {
  constructor(
    private readonly entries: readonly FrontmatterEntry[],
    private readonly metaFields: string,
    private readonly discourseMeta: DiscoursePublishedMeta | null
  ) {
    super();
  }

  override eq(other: FrontmatterCompactWidget) {
    return other.metaFields === this.metaFields && other.entries === this.entries && other.discourseMeta === this.discourseMeta;
  }

  override toDOM(view: EditorView) {
    const element = document.createElement('div');
    element.className = 'cm-md-frontmatter-compact';

    const metaLine = createFrontmatterMetaLine(view, this.entries, this.metaFields, this.discourseMeta);
    const button = createFrontmatterToggle('meta', () => {
      view.dispatch({ effects: setFrontmatterModeEffect.of('full') });
    });

    element.append(metaLine, button);
    return element;
  }
}

function createFrontmatterToggle(label: string, onToggle: () => void) {
  const button = document.createElement('button');
  button.className = 'cm-md-frontmatter-toggle';
  button.type = 'button';
  button.textContent = label;
  button.addEventListener('click', (event) => {
    event.preventDefault();
    event.stopPropagation();
    onToggle();
  });
  return button;
}

function createFrontmatterMetaLine(
  view: EditorView,
  entries: readonly FrontmatterEntry[],
  metaFields: string,
  discourseMeta: DiscoursePublishedMeta | null
) {
  const metaLine = document.createElement('div');
  metaLine.className = 'cm-md-frontmatter-meta-line';
  const items = [
    ...resolveFrontmatterMetaItems(entries, metaFields),
    createDiscoursePublishedMetaItem(discourseMeta)
  ].filter((item): item is FrontmatterMetaItem => Boolean(item));
  items.forEach((item, index) => {
    if (index > 0) metaLine.append(createSeparator());
    metaLine.append(createFrontmatterMetaNode(view, item));
  });
  return metaLine;
}

export function createFrontmatterHeader(
  view: EditorView,
  entries: readonly FrontmatterEntry[],
  metaFields: string,
  discourseMeta: DiscoursePublishedMeta | null
) {
  const header = document.createElement('div');
  header.className = 'cm-md-frontmatter-header';
  header.append(
    createFrontmatterMetaLine(view, entries, metaFields, discourseMeta),
    createFrontmatterToggle('hide', () => {
      view.dispatch({ effects: setFrontmatterModeEffect.of('compact') });
    })
  );
  return header;
}

function syncFrontmatterTextareaHeight(input: HTMLTextAreaElement) {
  if (typeof CSS !== 'undefined' && CSS.supports?.('field-sizing', 'content')) return;
  input.style.height = 'auto';
  if (input.scrollHeight > 0) input.style.height = `${input.scrollHeight}px`;
}

export function createFrontmatterTextarea(text: string, onCommit: (next: string) => void) {
  const input = document.createElement('textarea');
  input.className = 'cm-md-frontmatter-yaml-input';
  input.defaultValue = text;
  input.spellcheck = false;
  input.rows = Math.max(3, text.split('\n').length);
  input.addEventListener('input', () => syncFrontmatterTextareaHeight(input));
  input.addEventListener('blur', () => {
    if (input.value !== text) onCommit(input.value);
  });
  if (typeof requestAnimationFrame === 'function') {
    requestAnimationFrame(() => syncFrontmatterTextareaHeight(input));
  }
  return input;
}

export class FrontmatterYamlWidget extends WidgetType {
  constructor(
    private readonly entries: readonly FrontmatterEntry[],
    private readonly metaFields: string,
    private readonly discourseMeta: DiscoursePublishedMeta | null,
    private readonly from: number,
    private readonly text: string,
    private readonly to: number
  ) {
    super();
  }

  override eq(other: FrontmatterYamlWidget) {
    return other.from === this.from
      && other.metaFields === this.metaFields
      && other.discourseMeta === this.discourseMeta
      && other.text === this.text
      && other.to === this.to
      && other.entries === this.entries;
  }

  override toDOM(view: EditorView) {
    const element = document.createElement('div');
    element.className = 'cm-md-frontmatter-yaml';

    const input = createFrontmatterTextarea(this.text, (next) => {
      view.dispatch({ changes: { from: this.from, insert: next, to: this.to } });
    });

    element.append(createFrontmatterHeader(view, this.entries, this.metaFields, this.discourseMeta), input);
    return element;
  }
}
