import type { RawEpubBook } from './epubImportBook.js';
import {
  describeEpubOutline,
  EPUB_SPLIT_DEPTHS,
  epubTreeDepth,
  splitEpubBook,
  type EpubSplitDepth,
  type EpubSplitOutline
} from './epubSplitDepth.js';

type RenameImage = Parameters<typeof splitEpubBook>[0]['renameImage'];

export function splitRawEpubBook(book: RawEpubBook, depth: EpubSplitDepth, renameImage?: RenameImage) {
  return splitEpubBook({
    book: {
      content: book.rootContent, degradedReason: book.rootDegradedReason,
      embeddedImages: book.rootEmbeddedImages, title: book.title
    },
    depth,
    nodes: book.nodes,
    ...(renameImage ? { renameImage } : {})
  });
}

/** Books with their own contents show what each split choice produces before anything is written. */
export function describeEpubSplitOutlines(book: RawEpubBook, renameImage?: RenameImage): EpubSplitOutline[] | undefined {
  const levels = epubTreeDepth(book.nodes);
  if (!book.hasContents || levels === 0) return undefined;
  return [
    { depth: null, rows: describeEpubOutline(book.nodes) },
    ...EPUB_SPLIT_DEPTHS.filter((depth) => depth < levels).map((depth) => {
      const split = splitRawEpubBook(book, depth, renameImage);
      const rows = describeEpubOutline(split.nodes, split.autoSplit);
      if (depth !== 0) return { depth, rows };
      const [bookRow] = describeEpubOutline([split.root], split.autoSplit);
      return { depth, rows: [bookRow!, ...rows.map((row) => ({ ...row, level: row.level + 1 }))] };
    })
  ];
}
