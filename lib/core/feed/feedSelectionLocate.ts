/** Reader text without heading markers, plus where each kept character sits in the original. */
function withoutHeadingMarkers(source: string) {
  let text = '';
  const map: number[] = [];
  let lineStart = 0;
  while (lineStart <= source.length) {
    const newline = source.indexOf('\n', lineStart);
    const lineEnd = newline < 0 ? source.length : newline;
    const marker = /^ {0,3}#{1,6}[ \t]+/.exec(source.slice(lineStart, lineEnd));
    for (let index = lineStart + (marker?.[0].length ?? 0); index <= lineEnd && index < source.length; index += 1) {
      text += source[index];
      map.push(index);
    }
    if (newline < 0) break;
    lineStart = newline + 1;
  }
  map.push(source.length);
  return { map, text };
}

/** Where a Topic's own text starts: after the frontmatter block and the `# title` line. */
function topicBodyStart(topic: string) {
  let start = 0;
  const frontmatter = /^---\r?\n[\s\S]*?\r?\n---[ \t]*(?:\r?\n|$)/.exec(topic);
  if (frontmatter) start = frontmatter[0].length;
  const title = /^\s*# [^\n]*(?:\n|$)/.exec(topic.slice(start));
  return title ? start + title[0].length : start;
}

function countOccurrences(value: string, text: string) {
  let count = 0;
  for (let index = value.indexOf(text); index >= 0; index = value.indexOf(text, index + 1)) count += 1;
  return count;
}

/**
 * Maps a selection in a Feed reader onto the saved Topic. Only the post text is compared: the
 * reader's title and meta lines (everything before `readerBodyStart`) and the Topic's frontmatter
 * and title are skipped, heading markers are ignored because saving demotes headings, and the
 * occurrence index of the text picks between repeats. The range returned is in the Topic's own text.
 */
export function locateFeedSelectionInTopicText(
  readerSource: string,
  selection: { from: number; to: number },
  topicContent: string,
  readerBodyStart: number
) {
  const raw = readerSource.slice(selection.from, selection.to);
  const text = raw.trim();
  if (!text) return null;
  // A post in the library is already read from its Topic: the selection is a Topic range.
  if (readerSource === topicContent) return selection;
  const from = selection.from + (raw.length - raw.trimStart().length);
  if (from < readerBodyStart) return null;
  const reader = withoutHeadingMarkers(readerSource.slice(readerBodyStart));
  const needle = withoutHeadingMarkers(text).text;
  const readerFrom = reader.map.findIndex((position) => position >= from - readerBodyStart);
  const occurrence = countOccurrences(reader.text.slice(0, Math.max(0, readerFrom)), needle);
  const offset = topicBodyStart(topicContent);
  const topic = withoutHeadingMarkers(topicContent.slice(offset));
  const starts: number[] = [];
  for (let index = topic.text.indexOf(needle); index >= 0; index = topic.text.indexOf(needle, index + 1)) starts.push(index);
  const start = starts[occurrence];
  if (start === undefined || !needle) return null;
  return { from: offset + topic.map[start]!, to: offset + topic.map[start + needle.length - 1]! + 1 };
}
