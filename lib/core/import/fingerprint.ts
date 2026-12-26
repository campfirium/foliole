import { formatHighlightCardContent } from '../annotations/textAnnotationContent.js';
import { hashTextBody } from '../database/textBodyHash.js';


import {
  IMPORT_PROVIDER_DESKTOP_TEXT_FILE,
  type ImportHighlightPolicy,
  type ImportSourceTrackingMode,
  type ImportSourceKind,
  type PreparedImportRecord,
  type PreparedImportSourceProfile
} from './contract.js';
import {
  applyControlledImportContext,
  type ImportContextPolicy,
  type ImportSidecarHighlight,
  type ImportSourceProfile
} from './controlledContext.js';
import { degradeUnmanagedEpubImages } from './epubEmbeddedResources.js';
import { normalizeImportedFrontmatterTitle } from './frontmatterTitle.js';
import { applyImportHighlightPolicy } from './highlightPolicy.js';
import {
  resolveImportedNodeTitle,
  shouldHideImportedTitleHeading,
  type ImportNodeTitleStrategy
} from './importedNodeTitle.js';
import { normalizeImportedMarkdownHeadings } from './normalizeImportedHeadings.js';

interface CreatePreparedDesktopTextImportInput {
  content: string;
  contextPolicy?: ImportContextPolicy;
  degradedReason?: string | null;
  fileName: string;
  filePath: string;
  highlightSidecar?: ImportSidecarHighlight[];
  highlightPolicy?: ImportHighlightPolicy;
  hideTitleHeadingOverride?: boolean;
  importedAt: string;
  kind: ImportSourceKind;
  managedEpubImageDestinations?: string[];
  nodeTitleOverride?: string;
  sourceIdentity?: string;
  sourceLocator?: string;
  sourceProfile?: ImportSourceProfile;
  sourceTrackingMode?: ImportSourceTrackingMode;
  targetParentNodeId?: string | null;
  titleStrategy?: ImportNodeTitleStrategy;
}

function hashFingerprint(...parts: string[]) {
  return hashTextBody(parts.join('\u001F'));
}

export function createTrackedDesktopSourceFingerprint(sourceIdentity: string) {
  return hashFingerprint('source', IMPORT_PROVIDER_DESKTOP_TEXT_FILE, sourceIdentity);
}

function resolveSourceFingerprint(input: Pick<CreatePreparedDesktopTextImportInput, 'filePath' | 'importedAt' | 'sourceIdentity' | 'sourceTrackingMode'>) {
  if (input.sourceTrackingMode === 'untracked') {
    return hashFingerprint('source', IMPORT_PROVIDER_DESKTOP_TEXT_FILE, 'untracked', input.sourceIdentity ?? input.filePath, input.importedAt);
  }
  return createTrackedDesktopSourceFingerprint(input.sourceIdentity ?? input.filePath);
}

function normalizeImportedContent(content: string) {
  return content.replace(/\r\n?/g, '\n');
}

function appendDegradedReason(...reasons: Array<string | null | undefined>) {
  const collected = reasons
    .map((reason) => reason?.trim())
    .filter((reason): reason is string => Boolean(reason));
  return collected.length > 0 ? Array.from(new Set(collected)).join('; ') : null;
}

function serializeHighlightSidecar(highlightSidecar: ImportSidecarHighlight[] | undefined) {
  if (!highlightSidecar || highlightSidecar.length === 0) {
    return '';
  }
  return highlightSidecar
    .map((highlight) => {
      const text = normalizeImportedContent(highlight.text).trim();
      const label = normalizeImportedContent(highlight.label ?? '').trim();
      const note = normalizeImportedContent(highlight.note ?? '').trim();
      return `${label}\u001e${text}\u001e${note}`;
    })
    .join('\u001d');
}

function mergeNormalizedImportedBodyContent(input: {
  originalContent: string;
  normalizedBodyContent: string;
  finalContent: string;
}) {
  if (input.finalContent === input.originalContent) {
    return input.normalizedBodyContent;
  }

  const bodyPrefix = `${input.originalContent}\n\n`;
  if (input.finalContent.startsWith(bodyPrefix)) {
    return `${input.normalizedBodyContent}\n\n${input.finalContent.slice(bodyPrefix.length)}`;
  }

  return input.finalContent;
}

function resolvePreparedImportContent(input: CreatePreparedDesktopTextImportInput) {
  const normalizedInputContent = normalizeImportedContent(input.content);
  const frontmatterTitleResult = normalizeImportedFrontmatterTitle(normalizedInputContent);
  const epubDegradedContent =
    input.kind === 'epub' || input.sourceProfile === 'epub'
      ? degradeUnmanagedEpubImages(frontmatterTitleResult.content, new Set(input.managedEpubImageDestinations ?? []))
      : { content: frontmatterTitleResult.content, degradedReason: null };
  const highlightPolicyResult = applyImportHighlightPolicy(
    epubDegradedContent.content,
    input.highlightPolicy ?? 'reference_only'
  );
  const highlightedContent = highlightPolicyResult.content;
  const normalizedBodyContent = normalizeImportedMarkdownHeadings(highlightedContent);
  const contextResult = applyControlledImportContext({
    content: highlightedContent,
    degradedReason: appendDegradedReason(input.degradedReason, epubDegradedContent.degradedReason),
    ...(input.highlightSidecar === undefined ? {} : { highlightSidecar: input.highlightSidecar }),
    ...(input.contextPolicy === undefined ? {} : { policy: input.contextPolicy }),
    sourceKind: input.kind,
    sourceName: input.fileName,
    ...(input.sourceProfile === undefined ? {} : { sourceProfile: input.sourceProfile })
  });
  return {
    contextResult,
    frontmatterTitle: frontmatterTitleResult.title,
    highlightedContent,
    highlightPolicyResult,
    normalizedContent: normalizeImportedContent(
      mergeNormalizedImportedBodyContent({
        finalContent: contextResult.content,
        normalizedBodyContent,
        originalContent: highlightedContent
      })
    )
  };
}

function collectPreparedMatchedHighlights(input: {
  contextResult: ReturnType<typeof applyControlledImportContext>;
  highlightPolicyResult: ReturnType<typeof applyImportHighlightPolicy>;
}) {
  return [
    ...input.highlightPolicyResult.highlights,
    ...input.contextResult.matchedHighlights.map(({ excerpt, highlight }) => ({
      content: formatHighlightCardContent({
        ...(highlight.note === undefined ? {} : { note: highlight.note }),
        text: normalizeImportedContent(highlight.text).trim()
      }),
      label: highlight.label?.trim() || null,
      locatorText: excerpt
    }))
  ];
}

function collectPreparedUnmatchedHighlights(input: {
  contextResult: ReturnType<typeof applyControlledImportContext>;
}) {
  return input.contextResult.unmatchedHighlights
    .map((highlight) => ({
      content: formatHighlightCardContent({
        ...(highlight.note === undefined ? {} : { note: highlight.note }),
        text: normalizeImportedContent(highlight.text).trim()
      }),
      label: highlight.label?.trim() || null,
      locatorText: null
    }))
    .filter((highlight) => highlight.content.length > 0);
}

export function createPreparedDesktopTextImport(
  input: CreatePreparedDesktopTextImportInput
): PreparedImportRecord {
  const preparedContent = resolvePreparedImportContent(input);
  return {
    content: preparedContent.normalizedContent,
    contentFingerprint: hashFingerprint(
      'content',
      IMPORT_PROVIDER_DESKTOP_TEXT_FILE,
      input.kind,
      preparedContent.normalizedContent,
      serializeHighlightSidecar(input.highlightSidecar)
    ),
    degradedReason: preparedContent.contextResult.degradedReason,
    importedAt: input.importedAt,
    matchedHighlights: collectPreparedMatchedHighlights(preparedContent),
    unmatchedHighlights: collectPreparedUnmatchedHighlights(preparedContent),
    hideTitleHeading: input.hideTitleHeadingOverride ?? shouldHideImportedTitleHeading(preparedContent.highlightedContent),
    nodeTitle:
      input.nodeTitleOverride?.trim() ||
      preparedContent.frontmatterTitle ||
      resolveImportedNodeTitle({
        content: preparedContent.highlightedContent,
        sourceName: input.fileName,
        sourceNameIsFileName: !/^(clipboard|capture):\/\//.test(input.filePath),
        titleStrategy: input.titleStrategy ?? 'file_name'
      }),
    provider: IMPORT_PROVIDER_DESKTOP_TEXT_FILE,
    sourceProfile: (input.sourceProfile ?? 'default') as PreparedImportSourceProfile,
    sourceFingerprint: resolveSourceFingerprint(input),
    sourceKind: input.kind,
    sourceLocator: input.sourceLocator ?? input.filePath,
    sourceName: input.fileName,
    ...(input.targetParentNodeId === undefined ? {} : { targetParentNodeId: input.targetParentNodeId })
  };
}
