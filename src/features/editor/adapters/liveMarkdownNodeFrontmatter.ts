import type { EditorState, Range } from '@codemirror/state';
import { Decoration } from '@codemirror/view';

import { readDiscoursePublishedMeta } from '../../../../lib/core/discourse/discourseFrontmatter';
import type { FrontmatterDisplayMode } from '../model/frontmatterDisplayModeSetting';
import { getFrontmatterMetaFields } from '../model/frontmatterMetaFieldsSetting';
import { collectMarkdownLineClassRanges } from '../model/markdownBlockProjection';
import { projectMarkdownFrontmatter } from '../model/markdownFrontmatterProjection';

import { NodeFrontmatterWidget } from './liveMarkdownNodeFrontmatterWidget';
import { addLine } from './liveMarkdownPrimitives';
import {
  frontmatterMetaFieldsOverrideFacet,
  resolveEditorDisplayMode,
  type NodeFrontmatterSource
} from './liveMarkdownState';

/** The body's title H1 when it opens the document, plus how far edits can move the answer. */
function findTitleLine(state: EditorState) {
  for (let lineNumber = 1; lineNumber <= state.doc.lines; lineNumber += 1) {
    const line = state.doc.line(lineNumber);
    if (line.text.trim().length === 0) continue;
    const isTitle = collectMarkdownLineClassRanges(state.doc.toString())
      .some((range) => range.className === 'cm-line-h1' && range.from === line.from);
    // A setext title is decided by the line below it.
    return { line: isTitle ? line : null, inspectedUntilLine: lineNumber + 1 };
  }
  return { line: null, inspectedUntilLine: state.doc.lines };
}

export function buildNodeFrontmatterDecorationState(
  state: EditorState,
  source: NodeFrontmatterSource,
  mode: FrontmatterDisplayMode
) {
  const ranges: Range<Decoration>[] = [];
  const title = findTitleLine(state);
  if (source.value === null) {
    return { decorations: Decoration.set(ranges), inspectedUntilLine: title.inspectedUntilLine };
  }

  const sourceMode = resolveEditorDisplayMode(state) === 'source';
  const titleLine = sourceMode ? null : title.line;
  const view = sourceMode ? 'source' : mode;
  if (titleLine && view === 'compact') addLine(ranges, titleLine.from, 'cm-line-frontmatter-title');
  ranges.push(
    Decoration.widget({
      block: true,
      side: titleLine ? 1 : -1,
      widget: new NodeFrontmatterWidget({
        discourseMeta: readDiscoursePublishedMeta(source.value),
        entries: projectMarkdownFrontmatter(source.value).entries,
        metaFields: state.facet(frontmatterMetaFieldsOverrideFacet) ?? getFrontmatterMetaFields(),
        readOnly: state.readOnly,
        source,
        view
      })
    }).range(titleLine?.to ?? 0)
  );
  return { decorations: Decoration.set(ranges, true), inspectedUntilLine: title.inspectedUntilLine };
}
