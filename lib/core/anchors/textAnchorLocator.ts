import { toLineFeed, toLineFeedLocator } from './anchorLineEndings.js';
import {
  repairTextAnchorLocatorInContent,
  resolveBestOriginalTextCandidate
} from './textAnchorTextSearch.js';

export { repairTextAnchorLocatorInContent };

export interface TextAnchorLocator {
  from: number;
  originalText: string;
  to: number;
}

function clampTextAnchorSelection(_content: string, locator: TextAnchorLocator) {
  const from = Math.max(0, locator.from);
  const to = Math.max(from, locator.to);
  return { from, to };
}

function getSharedPrefixLength(previousContent: string, nextContent: string) {
  const maxLength = Math.min(previousContent.length, nextContent.length);
  let index = 0;
  while (index < maxLength && previousContent[index] === nextContent[index]) {
    index += 1;
  }
  return index;
}

function getSharedSuffixLength(previousContent: string, nextContent: string, sharedPrefixLength: number) {
  const previousRemaining = previousContent.length - sharedPrefixLength;
  const nextRemaining = nextContent.length - sharedPrefixLength;
  const maxLength = Math.min(previousRemaining, nextRemaining);
  let length = 0;
  while (
    length < maxLength &&
    previousContent[previousContent.length - 1 - length] === nextContent[nextContent.length - 1 - length]
  ) {
    length += 1;
  }
  return length;
}

function mapPositionThroughContentChange(args: {
  nextChangeFrom: number;
  nextChangeTo: number;
  position: number;
  previousChangeFrom: number;
  previousChangeTo: number;
  side: 'left' | 'right';
}) {
  const isPureInsertion = args.previousChangeFrom === args.previousChangeTo && args.nextChangeFrom !== args.nextChangeTo;
  if (args.position < args.previousChangeFrom) {
    return args.position;
  }
  if (args.position > args.previousChangeTo) {
    return args.position + (args.nextChangeTo - args.previousChangeTo) - (args.nextChangeFrom - args.previousChangeFrom);
  }
  if (args.position === args.previousChangeFrom) {
    if (isPureInsertion) {
      return args.side === 'right' ? args.nextChangeFrom : args.nextChangeTo;
    }
    return args.side === 'right' ? args.nextChangeTo : args.nextChangeFrom;
  }
  if (args.position === args.previousChangeTo) {
    if (isPureInsertion) {
      return args.side === 'left' ? args.nextChangeTo : args.nextChangeFrom;
    }
    return args.side === 'left' ? args.nextChangeFrom : args.nextChangeTo;
  }
  return args.side === 'left' ? args.nextChangeFrom : args.nextChangeTo;
}

function resolveMaximumRemappedSpan(args: {
  locator: TextAnchorLocator;
  nextChangeFrom: number;
  nextChangeTo: number;
  previousChangeFrom: number;
  previousChangeTo: number;
}) {
  const previousSpan = Math.max(0, args.locator.to - args.locator.from);
  const previousChangeLength = args.previousChangeTo - args.previousChangeFrom;
  const nextChangeLength = args.nextChangeTo - args.nextChangeFrom;
  const changeIsInsideAnchor = args.previousChangeFrom >= args.locator.from && args.previousChangeTo <= args.locator.to;
  return changeIsInsideAnchor ? Math.max(0, previousSpan + nextChangeLength - previousChangeLength) : previousSpan;
}

function resolveOriginalTextInChangedRange(args: {
  locator: TextAnchorLocator;
  nextChangeFrom: number;
  nextChangeTo: number;
  nextContent: string;
  previousChangeFrom: number;
  previousChangeTo: number;
}) {
  const originalText = args.locator.originalText;
  if (
    originalText.length === 0 ||
    args.locator.from < args.previousChangeFrom ||
    args.locator.to > args.previousChangeTo
  ) {
    return null;
  }
  const preferredIndex = args.nextChangeFrom + (args.locator.from - args.previousChangeFrom);
  return resolveBestOriginalTextCandidate({
    locator: args.locator,
    nextContent: args.nextContent,
    originalText,
    preferredIndex,
    previousContent: ''
  });
}


interface ContentChange {
  nextChangeFrom: number;
  nextChangeTo: number;
  previousChangeFrom: number;
  previousChangeTo: number;
}

function resolveContentChange(previousContent: string, nextContent: string): ContentChange {
  const sharedPrefixLength = getSharedPrefixLength(previousContent, nextContent);
  const sharedSuffixLength = getSharedSuffixLength(previousContent, nextContent, sharedPrefixLength);
  return {
    nextChangeFrom: sharedPrefixLength,
    nextChangeTo: nextContent.length - sharedSuffixLength,
    previousChangeFrom: sharedPrefixLength,
    previousChangeTo: previousContent.length - sharedSuffixLength
  };
}

function remapTextAnchorLocatorThroughContentChange(
  nextContent: string,
  locator: TextAnchorLocator,
  readChange: () => ContentChange
) {
  if (nextContent.slice(locator.from, locator.to) === locator.originalText) {
    return locator;
  }
  const { nextChangeFrom, nextChangeTo, previousChangeFrom, previousChangeTo } = readChange();
  const exactChangedRangeMatch = resolveOriginalTextInChangedRange({
    locator,
    nextChangeFrom,
    nextChangeTo,
    nextContent,
    previousChangeFrom,
    previousChangeTo
  });
  if (exactChangedRangeMatch) {
    return exactChangedRangeMatch;
  }
  const nextFrom = mapPositionThroughContentChange({
    nextChangeFrom,
    nextChangeTo,
    position: locator.from,
    previousChangeFrom,
    previousChangeTo,
    side: 'left'
  });
  const nextTo = mapPositionThroughContentChange({
    nextChangeFrom,
    nextChangeTo,
    position: locator.to,
    previousChangeFrom,
    previousChangeTo,
    side: 'right'
  });
  const normalizedFrom = Math.max(0, Math.min(nextFrom, nextTo, nextContent.length));
  const maximumSpan = resolveMaximumRemappedSpan({
    locator,
    nextChangeFrom,
    nextChangeTo,
    previousChangeFrom,
    previousChangeTo
  });
  const unclampedTo = Math.max(normalizedFrom, Math.min(Math.max(nextFrom, nextTo), nextContent.length));
  const normalizedTo = Math.min(unclampedTo, normalizedFrom + maximumSpan);
  return {
    from: normalizedFrom,
    originalText: normalizedFrom === normalizedTo ? locator.originalText : nextContent.slice(normalizedFrom, normalizedTo),
    to: normalizedTo
  };
}

export type TextAnchorLocatorRemapper = (locator: TextAnchorLocator) => TextAnchorLocator;

/** Finding what an edit changed compares both whole texts, so every anchor of that edit shares one comparison. */
export function createTextAnchorLocatorRemapper(content: string, previousContent?: string): TextAnchorLocatorRemapper {
  if (typeof previousContent !== 'string') {
    return (locator) => ({ ...clampTextAnchorSelection(content, locator), originalText: locator.originalText });
  }
  // An edit saves a CRLF parent with LF breaks; compare both sides in LF so only the edit itself counts.
  const convertsLineEndings = previousContent.includes('\r') && !content.includes('\r');
  let change: ContentChange | undefined;
  const readChange = () => change ??= resolveContentChange(
    convertsLineEndings ? toLineFeed(previousContent) : previousContent, content);
  return (locator) => remapTextAnchorLocatorThroughContentChange(content,
    convertsLineEndings ? toLineFeedLocator(previousContent, locator) ?? locator : locator, readChange);
}

export function remapTextAnchorLocator(
  content: string,
  locator: TextAnchorLocator,
  previousContent?: string
): TextAnchorLocator {
  return createTextAnchorLocatorRemapper(content, previousContent)(locator);
}
