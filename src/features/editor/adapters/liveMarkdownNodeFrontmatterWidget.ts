import { WidgetType, type EditorView } from '@codemirror/view';

import type { DiscoursePublishedMeta } from '../../../../lib/core/discourse/discourseFrontmatter';
import type { FrontmatterEntry } from '../model/markdownFrontmatterProjection';
import { editNodeFrontmatterText, readNodeFrontmatterText } from '../model/nodeFrontmatterText';

import {
  FrontmatterCompactWidget,
  createFrontmatterHeader,
  createFrontmatterTextarea
} from './liveMarkdownFrontmatterWidget';
import type { NodeFrontmatterSource } from './liveMarkdownState';

interface NodeFrontmatterWidgetArgs {
  discourseMeta: DiscoursePublishedMeta | null;
  entries: FrontmatterEntry[];
  metaFields: string;
  readOnly: boolean;
  source: NodeFrontmatterSource;
  view: 'compact' | 'full' | 'source';
}

/** Properties area of a node: shows and edits the stored field, never the document. */
export class NodeFrontmatterWidget extends WidgetType {
  constructor(private readonly args: NodeFrontmatterWidgetArgs) {
    super();
  }

  override eq(other: NodeFrontmatterWidget) {
    return other.args.source.value === this.args.source.value
      && other.args.source.onChange === this.args.source.onChange
      && other.args.metaFields === this.args.metaFields
      && other.args.readOnly === this.args.readOnly
      && other.args.view === this.args.view;
  }

  override toDOM(view: EditorView) {
    const { discourseMeta, entries, metaFields, readOnly, source } = this.args;
    if (this.args.view === 'compact') {
      return new FrontmatterCompactWidget(entries, metaFields, discourseMeta).toDOM(view);
    }

    const element = document.createElement('div');
    element.className = 'cm-md-frontmatter-yaml';
    const field = source.value ?? '';
    const text = readNodeFrontmatterText(field);
    const input = createFrontmatterTextarea(text, (next) => {
      source.onChange?.(editNodeFrontmatterText(field, next));
    });
    input.readOnly = readOnly || !source.onChange;
    if (this.args.view === 'full') element.append(createFrontmatterHeader(view, entries, metaFields, discourseMeta));
    element.append(input);
    return element;
  }
}
