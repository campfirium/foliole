import { collectMarkdownImageReferences, parseMarkdownImageTarget } from '../../../../lib/core/import/markdownImageReferences';
import { findOpeningLineFrom } from '../../../shared/lib/nodeTitleSlot';

import {
  collectPreviewLineDecorationPlan,
  collectSourceLineDecorationPlan,
  type PreviewLineDecorationPlan,
  type SourceLineDecorationPlan
} from './liveMarkdownLinePlans';
import type { MarkdownImageMatch } from './markdownImageMatches';
import type { MarkdownLinkReferenceMap } from './markdownLinkReferences';

export interface ViewportLineInput {
  from: number;
  lineNumber: number;
  text: string;
}

export interface ViewportPreviewLinePlan {
  lineFrom: number;
  lineText: string;
  plan: PreviewLineDecorationPlan;
}

export interface ViewportSourceLinePlan {
  lineFrom: number;
  lineText: string;
  plan: SourceLineDecorationPlan;
}

export function collectPreviewViewportPlans(args: {
  codeFenceLineFroms?: ReadonlySet<number>;
  codeLineFroms?: ReadonlySet<number>;
  cursorLineNumber: number | null;
  hideTitleHeading: boolean;
  lineClassByFrom?: ReadonlyMap<number, string>;
  linkReferenceLineFroms?: ReadonlySet<number>;
  lines: ReadonlyArray<ViewportLineInput>;
  linkReferences?: MarkdownLinkReferenceMap;
  localDocumentPath?: string | null;
  markdownSyntaxVisible: boolean;
  documentImageMatches?: ReadonlyArray<MarkdownImageMatch>;
  source: string;
  startInCodeBlock: boolean;
  thematicBreakLineFroms?: ReadonlySet<number>;
}): ViewportPreviewLinePlan[] {
  const plans: ViewportPreviewLinePlan[] = [];
  let inCodeBlock = args.startInCodeBlock;
  const titleLineFrom = args.hideTitleHeading ? findOpeningLineFrom(args.source) : null;

  for (const line of args.lines) {
    const lineInCodeBlock = args.codeLineFroms?.has(line.from) ?? inCodeBlock;
    const plan = collectPreviewLineDecorationPlan({
      hideTitleHeading: line.from === titleLineFrom,
      ...(args.codeFenceLineFroms ? { codeFenceLineFroms: args.codeFenceLineFroms } : {}),
      inCodeBlock: lineInCodeBlock,
      isCursorLine: args.cursorLineNumber !== null && line.lineNumber === args.cursorLineNumber,
      lineFrom: line.from,
      ...optionalLineImageMatches(line, args.source, args.documentImageMatches),
      ...(args.lineClassByFrom ? { lineClassByFrom: args.lineClassByFrom } : {}),
      ...(args.linkReferenceLineFroms ? { linkReferenceLineFroms: args.linkReferenceLineFroms } : {}),
      lineText: line.text,
      ...(args.linkReferences ? { linkReferences: args.linkReferences } : {}),
      localDocumentPath: args.localDocumentPath ?? null,
      markdownSyntaxVisible: args.markdownSyntaxVisible,
      ...(args.thematicBreakLineFroms ? { thematicBreakLineFroms: args.thematicBreakLineFroms } : {})
    });
    plans.push({
      lineFrom: line.from,
      lineText: line.text,
      plan
    });
    inCodeBlock = args.codeLineFroms ? inCodeBlock : plan.nextInCodeBlock;
  }

  return plans;
}

function optionalLineImageMatches(
  line: ViewportLineInput,
  source: string,
  documentImageMatches: ReadonlyArray<MarkdownImageMatch> | undefined
) {
  if (!documentImageMatches) return {};
  const lineTo = line.from + line.text.length;
  const isOnLine = (image: MarkdownImageMatch) => image.from >= line.from && image.to <= lineTo;
  const ownImages = documentImageMatches.filter(isOnLine);
  // A repeated URL must not replace an image that has its own label and settings on this line.
  const isOwnReference = (start: number, end: number) =>
    ownImages.some((own) => own.from < line.from + end && own.to > line.from + start);
  return {
    imageMatches: documentImageMatches.flatMap((image) => {
      if (isOnLine(image)) return [image];
      const lineImage = collectMarkdownImageReferences(source.slice(line.from, lineTo))
        .find((reference) => parseMarkdownImageTarget(reference.rawTarget)?.destination === image.source
          && !isOwnReference(reference.start, reference.end));
      if (!lineImage) {
        return [];
      }
      const display: MarkdownImageMatch['display'] = line.text.trim() === lineImage.fullMatch ? 'block' : 'inline';
      return [{
        ...image,
        display,
        from: line.from + lineImage.start,
        to: line.from + lineImage.end
      }];
    })
  };
}

export function collectSourceViewportPlans(args: {
  codeFenceLineFroms?: ReadonlySet<number>;
  codeLineFroms?: ReadonlySet<number>;
  lines: ReadonlyArray<ViewportLineInput>;
  linkReferences?: MarkdownLinkReferenceMap;
  startInCodeBlock: boolean;
  thematicBreakLineFroms?: ReadonlySet<number>;
}): ViewportSourceLinePlan[] {
  const plans: ViewportSourceLinePlan[] = [];
  let inCodeBlock = args.startInCodeBlock;

  for (const line of args.lines) {
    const lineInCodeBlock = args.codeLineFroms?.has(line.from) ?? inCodeBlock;
    const plan = collectSourceLineDecorationPlan({
      ...(args.codeFenceLineFroms ? { codeFenceLineFroms: args.codeFenceLineFroms } : {}),
      inCodeBlock: lineInCodeBlock,
      lineFrom: line.from,
      lineText: line.text,
      ...(args.linkReferences ? { linkReferences: args.linkReferences } : {}),
      ...(args.thematicBreakLineFroms ? { thematicBreakLineFroms: args.thematicBreakLineFroms } : {})
    });
    plans.push({ lineFrom: line.from, lineText: line.text, plan });
    inCodeBlock = args.codeLineFroms ? inCodeBlock : plan.nextInCodeBlock;
  }

  return plans;
}
