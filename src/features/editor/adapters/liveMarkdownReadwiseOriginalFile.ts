import type { Range } from '@codemirror/state';
import { Decoration, WidgetType } from '@codemirror/view';

import { getStoredAppLocale } from '../../../shared/localization/appLanguage';
import { translate } from '../../../shared/localization/translations';
import { openExternalUrl } from '../../../shared/platform/runtimeExternalNavigation';
import type { ReadwiseOriginalFilePlaceholderRange } from '../model/readwiseOriginalFilePlaceholder';

class ReadwiseOriginalFileWidget extends WidgetType {
  readonly placeholder: ReadwiseOriginalFilePlaceholderRange;

  constructor(placeholder: ReadwiseOriginalFilePlaceholderRange) {
    super();
    this.placeholder = placeholder;
  }

  override eq(other: ReadwiseOriginalFileWidget) {
    return (
      this.placeholder.downloadUrl === other.placeholder.downloadUrl &&
      this.placeholder.from === other.placeholder.from &&
      this.placeholder.to === other.placeholder.to &&
      this.placeholder.kind === other.placeholder.kind &&
      this.placeholder.sourceLabel === other.placeholder.sourceLabel
    );
  }

  override toDOM() {
    return createReadwiseOriginalFileElement(this.placeholder);
  }
}

export function addReadwiseOriginalFileDecorations(
  ranges: Range<Decoration>[],
  placeholders: readonly ReadwiseOriginalFilePlaceholderRange[]
) {
  for (const placeholder of placeholders) {
    ranges.push(
      Decoration.replace({
        inclusive: false,
        widget: new ReadwiseOriginalFileWidget(placeholder)
      }).range(placeholder.from, placeholder.to)
    );
    for (const hiddenRange of placeholder.hiddenRanges) {
      ranges.push(Decoration.replace({ inclusive: false }).range(hiddenRange.from, hiddenRange.to));
    }
  }
}

function createReadwiseOriginalFileElement(placeholder: ReadwiseOriginalFilePlaceholderRange) {
  const element = document.createElement('span');
  element.className = 'cm-md-image-status cm-md-image-status-block cm-md-readwise-original-file';
  element.dataset.readwiseOriginalFile = 'missing';
  element.append(createFrame(placeholder));
  return element;
}

function createFrame(placeholder: ReadwiseOriginalFilePlaceholderRange) {
  const locale = getStoredAppLocale();
  const frame = document.createElement('span');
  frame.className = 'cm-md-image-status-frame';
  const glyph = document.createElement('span');
  glyph.className = 'cm-md-image-status-frame-glyph';
  glyph.setAttribute('aria-hidden', 'true');
  glyph.innerHTML = BOOK_ICON_SVG;
  const copy = document.createElement('span');
  copy.className = 'cm-md-image-status-frame-copy';
  const caption = document.createElement('span');
  caption.className = 'cm-md-image-status-frame-caption';
  caption.textContent = translate(locale, 'desktop.readwise.original.missingCaption', { kind: placeholder.kind });
  const source = document.createElement('span');
  source.className = 'cm-md-image-status-frame-source';
  source.textContent = placeholder.sourceLabel;
  source.title = placeholder.sourceLabel;
  copy.append(caption, source);
  frame.append(glyph, copy);
  if (placeholder.downloadUrl) frame.append(createToolbar(placeholder.downloadUrl, locale));
  return frame;
}

function createToolbar(downloadUrl: string, locale: ReturnType<typeof getStoredAppLocale>) {
  const label = translate(locale, 'desktop.readwise.original.download');
  const toolbar = document.createElement('span');
  toolbar.className = 'cm-md-image-status-toolbar cm-md-readwise-original-file-toolbar';
  const button = document.createElement('button');
  button.className = 'cm-md-image-status-toolbar-button cm-md-readwise-original-file-action';
  button.type = 'button';
  button.title = label;
  button.setAttribute('aria-label', label);
  button.innerHTML = DOWNLOAD_ICON_SVG;
  button.addEventListener('click', (event) => {
    event.preventDefault();
    event.stopPropagation();
    void openExternalUrl(downloadUrl);
  });
  toolbar.append(button);
  return toolbar;
}

const BOOK_ICON_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round"><path d="M12 7v14"/><path d="M3 18a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h5a4 4 0 0 1 4 4 4 4 0 0 1 4-4h5a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-6a3 3 0 0 0-3 3 3 3 0 0 0-3-3z"/><path d="M6 8h2"/><path d="M6 12h2"/><path d="M16 8h2"/><path d="M16 12h2"/></svg>';
const DOWNLOAD_ICON_SVG = '<svg class="cm-md-image-status-toolbar-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v12"/><path d="m7 10 5 5 5-5"/><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/></svg>';
