import type { NodeResourceReference } from '../../lib/core/database/nodeResourceReferences.js';
import { collectMarkdownImageReferences, parseMarkdownImageTarget } from '../../lib/core/import/markdownImageReferences.js';
import { buildAssetMarkdownUrl } from '../../lib/platform/assetMarkdownUrl.js';
import { importImageAttachmentResource } from '../attachments/importImageAttachmentResource.js';
import { fetchRemoteImageResource } from '../attachments/remoteImagePipeline.js';
import { persistNodeResourceReference } from '../database/nodeResources.js';

import { readImageIntrinsicSize, type ImageIntrinsicSize } from './imageIntrinsicSize.js';
import { layoutLocalizedMarkdownImage } from './localizedMarkdownImageLayout.js';

interface MarkdownImageToken {
  alt: string;
  from: number;
  raw: string;
  sourceUrl: string;
  suffix: string;
  to: number;
}

interface LocalizedImage {
  resourceReference: NodeResourceReference;
  attachmentId: string;
  markdownUrl: string;
  size: ImageIntrinsicSize | null;
}

type RemoteImageResolution = LocalizedImage | 'omit' | null;

export interface ImageLocalizationResult {
  resourceReferences: NodeResourceReference[];
  attachmentIds: string[];
  imageSources: Record<string, string>;
  degradedMessages: string[];
  text: string;
}

interface ImageLocalizationOptions {
  layoutLargeImages?: boolean;
}

interface ImageLocalizationContextOptions {
  bypassFailureCache?: boolean;
  deadlineAt?: number;
  fetchAttempts?: number;
  /** The article page's origin; an image host that refuses a plain request is asked again with it as Referer. */
  sourceOrigin?: string | null;
}

function isRemoteImageUrl(value: string) {
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function collectRemoteMarkdownImages(markdown: string) {
  const matches: MarkdownImageToken[] = [];
  for (const reference of collectMarkdownImageReferences(markdown)) {
    const parsedTarget = parseMarkdownImageTarget(reference.rawTarget);
    if (parsedTarget && isRemoteImageUrl(parsedTarget.destination)) {
      matches.push({
        alt: reference.altText,
        from: reference.start,
        raw: reference.fullMatch,
        sourceUrl: parsedTarget.destination,
        suffix: parsedTarget.suffix,
        to: reference.end
      });
    }
  }
  return matches;
}

function buildLocalizedMarkdownImage(token: MarkdownImageToken, markdownUrl: string) {
  const suffix = token.suffix ? ` ${token.suffix}` : '';
  return `![${token.alt}](${markdownUrl}${suffix})`;
}

function isTrackingPixel(size: ImageIntrinsicSize | null) {
  return size?.width === 1 && size.height === 1;
}

export function linkLocalizedImagesToNode(nodeId: string, references: readonly NodeResourceReference[]) {
  for (const reference of references) persistNodeResourceReference(nodeId, reference);
}

export class ImageLocalizationContext {
  private readonly resultByUrl = new Map<string, Promise<RemoteImageResolution>>();
  private readonly degradedByUrl = new Map<string, string>();

  constructor(private readonly options: ImageLocalizationContextOptions = {}) {}

  async localizeMarkdown(markdown: string, options: ImageLocalizationOptions = {}): Promise<ImageLocalizationResult> {
    const matches = collectRemoteMarkdownImages(markdown);
    if (matches.length === 0) {
      return { resourceReferences: [], attachmentIds: [], imageSources: {}, degradedMessages: [], text: markdown };
    }
    const resourceReferences = new Map<string, NodeResourceReference>();
    const attachmentIds = new Set<string>();
    const imageSources: Record<string, string> = {};
    let localized = '';
    let cursor = 0;
    for (const match of matches) {
      const textBeforeImage = markdown.slice(cursor, match.from);
      const localization = await this.resolveRemoteImage(match.sourceUrl);
      if (localization === 'omit') {
        localized += textBeforeImage;
        cursor = match.to;
      } else if (localization) {
        attachmentIds.add(localization.attachmentId);
        resourceReferences.set(localization.resourceReference.storage_key, localization.resourceReference);
        imageSources[localization.markdownUrl.slice(8)] = match.sourceUrl;
        const imageMarkdown = buildLocalizedMarkdownImage(match, localization.markdownUrl);
        const layout = options.layoutLargeImages === false
          ? { before: textBeforeImage, cursor: match.to, image: imageMarkdown }
          : layoutLocalizedMarkdownImage({
              imageMarkdown,
              markdown,
              range: match,
              size: localization.size,
              textBeforeImage
            });
        localized += layout.before;
        localized += layout.image;
        cursor = layout.cursor;
      } else {
        localized += textBeforeImage;
        localized += match.raw;
        cursor = match.to;
      }
    }
    localized += markdown.slice(cursor);
    return {
      resourceReferences: [...resourceReferences.values()],
      attachmentIds: [...attachmentIds],
      imageSources,
      degradedMessages: [...new Set(this.degradedByUrl.values())],
      text: localized
    };
  }

  private async resolveRemoteImage(sourceUrl: string) {
    if (!this.resultByUrl.has(sourceUrl)) {
      this.resultByUrl.set(sourceUrl, this.importRemoteImage(sourceUrl));
    }
    return this.resultByUrl.get(sourceUrl)!;
  }

  private async importRemoteImage(sourceUrl: string): Promise<RemoteImageResolution> {
    const fetched = await this.fetchRemoteImage(sourceUrl);
    if (fetched.status === 'error') {
      this.degradedByUrl.set(sourceUrl, fetched.error.status === 'error' ? fetched.error.message : 'The remote image could not be imported.');
      return null;
    }
    const size = fetched.resource.intrinsicSize ?? readImageIntrinsicSize(fetched.resource.bytes);
    if (isTrackingPixel(size)) return 'omit';
    const imported = await importImageAttachmentResource({
      bytes: fetched.resource.bytes,
      errorSource: fetched.resource.sourceUrl,
      mimeType: fetched.resource.mimeType,
      originalName: fetched.resource.originalName
    });
    if (imported.status === 'error') {
      this.degradedByUrl.set(sourceUrl, imported.message);
      return null;
    }
    return {
      resourceReference: { storage_key: imported.storage_key, original_name: imported.original_name, role: 'image' },
      attachmentId: imported.attachment_id,
      markdownUrl: buildAssetMarkdownUrl(imported.storage_key),
      size
    };
  }

  private async fetchRemoteImage(sourceUrl: string) {
    if (this.deadlineExpired()) return imageLocalizationBudgetError(sourceUrl);
    const attempts = Math.max(1, Math.floor(this.options.fetchAttempts ?? 1));
    const sourceOrigin = this.options.sourceOrigin ?? null;
    let result = await fetchRemoteImageResource(sourceUrl, {
      bypassFailureCache: Boolean(this.options.bypassFailureCache), sourceOrigin
    });
    for (let attempt = 1; attempt < attempts && result.status === 'error'; attempt += 1) {
      if (this.deadlineExpired()) break;
      result = await fetchRemoteImageResource(sourceUrl, { bypassFailureCache: true, sourceOrigin });
    }
    return result;
  }

  private deadlineExpired() {
    return this.options.deadlineAt !== undefined && Date.now() >= this.options.deadlineAt;
  }
}

function imageLocalizationBudgetError(sourceUrl: string) {
  return {
    error: {
      error_code: 'download_failed' as const,
      message: 'The image localization budget was exhausted.',
      source_path: sourceUrl,
      status: 'error' as const
    },
    status: 'error' as const
  };
}
