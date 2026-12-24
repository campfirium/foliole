import { youtubeWatchUrl } from './youtubeLink.js';

/** One caption line and when it is spoken. */
export interface YoutubeCaption { seconds: number; text: string }

export interface YoutubeChapter {
  captions: YoutubeCaption[];
  /** Null for a video without chapters. */
  title: string | null;
}

export interface YoutubeVideo {
  channel: string;
  /** Empty without a transcript that could be read. */
  chapters: YoutubeChapter[];
  description: string;
  id: string;
  /** The day it was published, as YYYY-MM-DD. */
  published: string | null;
  /** The address of its cover picture. */
  thumbnail: string | null;
  title: string;
  /** How often it had been watched when it was saved. */
  views: number | null;
}

/** A paragraph ends at the first finished sentence past this many characters of Latin text, or at twice that without one. */
const PARAGRAPH_CHARS = 400;
/** Chinese and Japanese say as much in about half the characters. */
const DENSE_PARAGRAPH_CHARS = 200;
const DENSE_TEXT = /[\u3040-\u30ff\u3400-\u9fff\uf900-\ufaff]/;
/** Written without spaces between words, so lines join without one. Punctuation of these scripts counts too. */
const UNSPACED = '\\u3000-\\u30ff\\u3400-\\u9fff\\uf900-\\ufaff\\uff00-\\uffef';
const UNSPACED_END = new RegExp(`[${UNSPACED}]$`);
const UNSPACED_START = new RegExp(`^[${UNSPACED}]`);
const SENTENCE_END = /[.!?…。！？।](?:["'”’」』)\]]*)$/;
/** Captions mark a change of speaker this way. */
const SPEAKER_CHANGE = /^>>/;

function escapeHtml(value: string) {
  return value.replace(/[&<>"]/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[char]!);
}

function clock(seconds: number) {
  const total = Math.floor(seconds);
  const [hours, minutes, rest] = [Math.floor(total / 3600), Math.floor(total / 60) % 60, String(total % 60).padStart(2, '0')];
  return hours > 0 ? `${hours}:${String(minutes).padStart(2, '0')}:${rest}` : `${minutes}:${rest}`;
}

function joinLines(before: string, next: string) {
  if (!before) return next;
  return UNSPACED_END.test(before) && UNSPACED_START.test(next) ? `${before}${next}` : `${before} ${next}`;
}

/** Joins caption lines, which break in the middle of sentences, into paragraphs that keep the time of their first line. */
export function groupYoutubeCaptions(captions: YoutubeCaption[]): YoutubeCaption[] {
  const paragraphs: YoutubeCaption[] = [];
  let open: YoutubeCaption | null = null;
  for (const { seconds, text } of captions) {
    if (open && SPEAKER_CHANGE.test(text)) open = null;
    if (open) open.text = joinLines(open.text, text);
    else {
      open = { seconds, text };
      paragraphs.push(open);
    }
    const limit = DENSE_TEXT.test(open.text) ? DENSE_PARAGRAPH_CHARS : PARAGRAPH_CHARS;
    if (open.text.length >= limit * 2 || (open.text.length >= limit && SENTENCE_END.test(open.text))) open = null;
  }
  return paragraphs;
}

/** A line of plain text with the addresses in it as links, which end before the punctuation that follows them. */
function lineHtml(line: string) {
  return line.split(/(https?:\/\/[^\s<>"\u3000-\u30ff\u3400-\u9fff\uff00-\uffef]*[^\s<>"'.,;:!?)\]\u3000-\u30ff\u3400-\u9fff\uff00-\uffef])/)
    .map((part, index) => (index % 2 ? `<a href="${escapeHtml(part)}">${escapeHtml(part)}</a>` : escapeHtml(part))).join('');
}

function descriptionHtml(description: string) {
  return description.split(/\n\s*\n/).map((block) => block.trim()).filter(Boolean)
    .map((block) => `<p>${block.split('\n').map(lineHtml).join('<br>')}</p>`);
}

/**
 * The article a video is kept as: where it came from, its cover and what its author wrote about it, then its
 * transcript with a link to the moment each paragraph starts, under the video's own chapters.
 */
export function youtubeVideoHtml({ channel, chapters, description, id, published, thumbnail, views }: Omit<YoutubeVideo, 'title'>) {
  const watch = youtubeWatchUrl(id);
  const parts = [`<p>${channel ? `${escapeHtml(channel)} · ` : ''}<a href="${watch}">${watch}</a></p>`];
  const facts = [published, views === null ? null : `${views.toLocaleString('en-US')} views`].filter(Boolean).join(' · ');
  if (facts) parts.push(`<p>${facts}</p>`);
  if (thumbnail) parts.push(`<p><img src="${escapeHtml(thumbnail)}" alt=""></p>`);
  const about = descriptionHtml(description);
  parts.push(...about);
  if (about.length > 0 && chapters.length > 0) parts.push('<hr>');
  for (const { captions, title } of chapters) {
    if (title) parts.push(`<h2>${escapeHtml(title)}</h2>`);
    for (const { seconds, text } of groupYoutubeCaptions(captions)) {
      parts.push(`<p><a href="${escapeHtml(youtubeWatchUrl(id, seconds))}">${clock(seconds)}</a> ${escapeHtml(text)}</p>`);
    }
  }
  return parts.join('\n');
}
