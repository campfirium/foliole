import { installTopicImagePreparer } from '../../../shared/lib/documents/topicImagePreparation';
import { resolveRuntimeAttachmentResource } from '../../../shared/platform/attachmentResources';
import { collectImageMatches } from '../model/markdownImageMatches';

import { readRememberedImage, rememberImageSize } from './liveMarkdownImageMemory';
import type { LocalizedImageChange } from './localizeRemoteMarkdownImages';

const DECODE_TIMEOUT_MS = 2000;
const TOPIC_IMAGE_MAX_WAIT_MS = 150;
const TOPIC_IMAGE_KEEP_MS = 2000;
const TOPIC_IMAGE_LIMIT = 4;
const TOPIC_IMAGE_SCAN_LENGTH = 20_000;

interface PreparedLocalImage {
  image: HTMLImageElement;
  resourceUrl: string;
}

// Handed to the widget that replaces a visible remote image, so the swap never shows an unloaded element.
const preparedImages = new Map<string, PreparedLocalImage>();

async function loadLocalImage(source: string, onStarted?: (prepared: PreparedLocalImage) => void): Promise<PreparedLocalImage | null> {
  const resolution = await resolveRuntimeAttachmentResource(source, { refresh: true, imageDisplay: true });
  if (resolution?.status !== 'ready' || !resolution.resource_url) return null;
  const image = document.createElement('img');
  if (typeof image.decode !== 'function') return null;
  if (resolution.resource_url.startsWith('foliole-asset://')) image.crossOrigin = 'anonymous';
  image.referrerPolicy = 'no-referrer';
  image.decoding = 'async';
  image.src = resolution.resource_url;
  onStarted?.({ image, resourceUrl: resolution.resource_url });
  await image.decode();
  return { image, resourceUrl: resolution.resource_url };
}

/** Resolves once the local copies are decoded; a slow or failed one falls back to the normal loading flow. */
export async function prepareLocalImages(changes: LocalizedImageChange[]) {
  const sources = changes.flatMap(change => collectImageMatches(0, change.insert).map(match => match.source));
  await Promise.all(sources.map(async (source) => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<null>((resolve) => { timer = setTimeout(resolve, DECODE_TIMEOUT_MS, null); });
    const prepared = await Promise.race([loadLocalImage(source).catch(() => null), timeout]);
    clearTimeout(timer);
    if (prepared) preparedImages.set(source, prepared);
  }));
  return () => sources.forEach(source => preparedImages.delete(source));
}

export function takePreparedLocalImage(source: string) {
  const prepared = preparedImages.get(source) ?? null;
  preparedImages.delete(source);
  return prepared;
}

function keepForOpeningTopic(source: string, prepared: PreparedLocalImage) {
  preparedImages.set(source, prepared);
  setTimeout(() => {
    if (preparedImages.get(source) === prepared) preparedImages.delete(source);
  }, TOPIC_IMAGE_KEEP_MS);
}

async function prepareTopicImage(source: string) {
  let started: PreparedLocalImage | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<null>((resolve) => { timer = setTimeout(resolve, TOPIC_IMAGE_MAX_WAIT_MS, null); });
  const load = loadLocalImage(source, (value) => { started = value; }).catch(() => null);
  const prepared = await Promise.race([load, timeout]);
  clearTimeout(timer);
  // An image still decoding usually knows its size already, which is enough to keep the text below it in place.
  const known = prepared ?? started as PreparedLocalImage | null;
  if (known) rememberImageSize(source, known.image, known.resourceUrl);
  if (prepared) keepForOpeningTopic(source, prepared);
}

/** Readies the first local images of a topic about to open, so its text does not move when they appear. */
export async function prepareOpeningTopicImages(content: string) {
  const head = content.slice(0, TOPIC_IMAGE_SCAN_LENGTH);
  if (!head.includes('![')) return;
  const sources = new Set(collectImageMatches(0, head).filter(match => match.attachmentId).map(match => match.source));
  await Promise.all([...sources].slice(0, TOPIC_IMAGE_LIMIT)
    .filter(source => !readRememberedImage(source)).map(prepareTopicImage));
}

installTopicImagePreparer(prepareOpeningTopicImages);
